/**
 * Phase 9 Notification, Concurrency & Cron Verification Suite (Real PostgreSQL)
 *
 * Uses strictly tagged test records (`p9-<runId>-*`) against the real configured DATABASE_URL,
 * local HTTP Resend API stub (so real Resend sandbox limits/quotas are never hit and failure modes
 * like HTTP 500 & network drop can be deterministically tested), and a live `next start` HTTP server.
 *
 * Cleans up all tagged test rows in FK-safe order in a single transaction and asserts zero residue.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const { createJiti } = require("jiti");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(rootDir, ".env.local") });

assert.ok(process.env.DATABASE_URL, "DATABASE_URL must be configured");

process.env.NEXT_PUBLIC_APP_URL = "https://cashton.example.test";
process.env.RESEND_API_KEY = "re_test_dummy_key";
process.env.ADMIN_ALERT_EMAILS = "ops@example.com, finance@example.com";
process.env.ADMIN_LARGE_WITHDRAWAL_THRESHOLD = "5000.00";
delete process.env.EMAIL_FROM;
delete process.env.RESEND_FROM_EMAIL;

const jiti = createJiti(import.meta.url, {
  alias: {
    "@": rootDir,
  },
});

const { prisma } = await jiti.import("@/src/lib/prisma.ts");
const { send, DEFAULT_EMAIL_FROM, sendWelcomeEmail } = await jiti.import(
  "@/src/lib/notifications/email.service.ts"
);
const {
  getAdminAlertEmails,
  notifyCashbackConfirmed,
} = await jiti.import("@/src/lib/notifications/notification.service.ts");
const { updateCashbackStatus } = await jiti.import("@/src/modules/cashback/cashback.service.ts");
const { ingestNormalizedConversion } = await jiti.import(
  "@/src/modules/conversions/conversion.service.ts"
);
const { resolveDebt } = await jiti.import("@/src/modules/wallet/debt.service.ts");
const {
  approvePayout,
  completePayout,
  createWithdrawalRequest,
  handlePayoutCallback,
  rejectPayout,
} = await jiti.import("@/src/modules/payout/payout.service.ts");

// ---------------------------------------------------------------------------
// 1. Local HTTP stub simulating Resend /emails API
// ---------------------------------------------------------------------------
const resendRequests = [];
let resendMode = "ok"; // "ok" | "http_500" | "network_drop" | "slow_ok"

const resendServer = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/emails") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", async () => {
      if (resendMode === "network_drop") {
        req.socket.destroy();
        return;
      }
      if (resendMode === "slow_ok") {
        await new Promise((r) => setTimeout(r, 80));
      }
      const parsed = JSON.parse(raw);
      resendRequests.push({
        authorization: req.headers.authorization,
        body: parsed,
      });
      if (resendMode === "http_500") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "Simulated Resend outage" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: `re_msg_${resendRequests.length}` }));
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

await new Promise((resolve) => resendServer.listen(0, "127.0.0.1", resolve));
const resendPort = resendServer.address().port;
process.env.RESEND_API_BASE_URL = `http://127.0.0.1:${resendPort}`;

const RUN_TAG = `p9-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
const pgClient = new Client({ connectionString: process.env.DATABASE_URL });
await pgClient.connect();

const createdUserIds = [];
const createdMerchantIds = [];
const createdDealIds = [];
const createdClickIds = [];
const createdConversionIds = [];
const createdCashbackIds = [];
const createdDebtIds = [];
const createdPayoutIds = [];
const createdReferenceIds = [];

async function cleanupTaggedData() {
  await pgClient.query("BEGIN");
  try {
    await pgClient.query(
      `DELETE FROM "NotificationLog"
       WHERE "userId" = ANY($1::text[])
          OR "referenceId" = ANY($2::text[])
          OR recipient LIKE '%@example.com%'`,
      [createdUserIds, createdReferenceIds]
    );
    await pgClient.query(
      `DELETE FROM "WalletTransaction"
       WHERE "walletId" IN (SELECT id FROM "Wallet" WHERE "userId" = ANY($1::text[]))`,
      [createdUserIds]
    );
    await pgClient.query(
      `DELETE FROM "CashbackDebt"
       WHERE "userId" = ANY($1::text[]) OR id = ANY($2::text[])`,
      [createdUserIds, createdDebtIds]
    );
    await pgClient.query(
      `DELETE FROM "Payout"
       WHERE "userId" = ANY($1::text[]) OR id = ANY($2::text[])`,
      [createdUserIds, createdPayoutIds]
    );
    await pgClient.query(
      `DELETE FROM "PayoutDetails" WHERE "userId" = ANY($1::text[])`,
      [createdUserIds]
    );
    await pgClient.query(
      `DELETE FROM "Conversion"
       WHERE id = ANY($1::text[]) OR "externalTransactionId" LIKE $2`,
      [createdConversionIds, `${RUN_TAG}%`]
    );
    await pgClient.query(
      `DELETE FROM "Cashback"
       WHERE "userId" = ANY($1::text[]) OR id = ANY($2::text[])`,
      [createdUserIds, createdCashbackIds]
    );
    await pgClient.query(
      `DELETE FROM "AffiliateClick" WHERE id = ANY($1::text[])`,
      [createdClickIds]
    );
    await pgClient.query(
      `DELETE FROM "Deal" WHERE id = ANY($1::text[])`,
      [createdDealIds]
    );
    await pgClient.query(
      `DELETE FROM "Merchant" WHERE id = ANY($1::text[])`,
      [createdMerchantIds]
    );
    await pgClient.query(
      `DELETE FROM "Wallet" WHERE "userId" = ANY($1::text[])`,
      [createdUserIds]
    );
    await pgClient.query(
      `DELETE FROM "User" WHERE id = ANY($1::text[])`,
      [createdUserIds]
    );
    await pgClient.query("COMMIT");
  } catch (err) {
    await pgClient.query("ROLLBACK");
    throw err;
  }
}

async function createTaggedUser({ suffix, role = "USER", availableBalance = "0.00" }) {
  const userId = crypto.randomUUID();
  const authUserId = crypto.randomUUID();
  const walletId = crypto.randomUUID();
  const email = `${RUN_TAG}-${suffix}@example.com`;
  await pgClient.query(
    `INSERT INTO "User" (id, "authUserId", email, name, role, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5::"UserRole", NOW(), NOW())`,
    [userId, authUserId, email, `Test <${suffix}>`, role]
  );
  await pgClient.query(
    `INSERT INTO "Wallet" (id, "userId", balance, "availableBalance", "heldBalance", "debtBalance", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $3, 0, 0, NOW(), NOW())`,
    [walletId, userId, availableBalance]
  );
  createdUserIds.push(userId);
  return { userId, walletId, email };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed++;
}

try {
  const member = await createTaggedUser({ suffix: "member", availableBalance: "10000.00" });
  const admin = await createTaggedUser({ suffix: "admin", role: "ADMIN" });

  await pgClient.query(
    `INSERT INTO "PayoutDetails" (id, "userId", "payoutMethod", "upiId", status, "createdAt", "updatedAt")
     VALUES ($1, $2, 'UPI', 'taggedtest@upi', 'VERIFIED', NOW(), NOW())`,
    [crypto.randomUUID(), member.userId]
  );

  // -------------------------------------------------------------------------
  // TEST 1: Resend wrapper `send()` + templates + XSS escaping + sender default
  // -------------------------------------------------------------------------
  await test("1. email.service send() uses onboarding@resend.dev, escapes HTML, and builds CTA link", async () => {
    assert.equal(DEFAULT_EMAIL_FROM, "CashTon <onboarding@resend.dev>");
    assert.deepEqual(getAdminAlertEmails(), ["ops@example.com", "finance@example.com"]);

    resendRequests.length = 0;
    const res = await send(member.email, "Welcome to CashTon", "WELCOME", {
      name: '<script>alert("xss")</script>',
    });
    assert.equal(res.success, true);
    assert.equal(res.delivered, true);
    assert.equal(resendRequests.length, 1);
    assert.equal(resendRequests[0].authorization, "Bearer re_test_dummy_key");
    assert.equal(resendRequests[0].body.from, "CashTon <onboarding@resend.dev>");
    assert.deepEqual(resendRequests[0].body.to, [member.email]);
    assert.ok(!resendRequests[0].body.html.includes("<script>"));
    assert.ok(resendRequests[0].body.html.includes("&lt;script&gt;"));
    assert.ok(resendRequests[0].body.html.includes("https://cashton.example.test/dashboard"));

    const welcomeRes = await sendWelcomeEmail({ email: member.email, name: "Member" });
    assert.equal(welcomeRes.delivered, true);
    assert.equal(resendRequests.length, 2);
  });

  // -------------------------------------------------------------------------
  // TEST 2: Real-Race Idempotency against PostgreSQL NotificationLog partial unique index
  // -------------------------------------------------------------------------
  await test("2. Real Postgres concurrent race (Promise.allSettled) produces exactly 1 SENT NotificationLog row", async () => {
    resendRequests.length = 0;
    resendMode = "slow_ok";

    const raceCbId = crypto.randomUUID();
    createdCashbackIds.push(raceCbId);
    createdReferenceIds.push(raceCbId);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '350.00', 'CONFIRMED', $3, NOW(), NOW())`,
      [raceCbId, member.userId, `${RUN_TAG} concurrent notification race`]
    );

    // Fire two identical cashback confirmation notifications simultaneously
    const raceOutcomes = await Promise.allSettled([
      notifyCashbackConfirmed({
        userId: member.userId,
        cashbackId: raceCbId,
        amount: "350.00",
      }),
      notifyCashbackConfirmed({
        userId: member.userId,
        cashbackId: raceCbId,
        amount: "350.00",
      }),
    ]);

    assert.ok(raceOutcomes.every((o) => o.status === "fulfilled"));

    // Query real PostgreSQL NotificationLog table directly
    const logQuery = await pgClient.query(
      `SELECT id, status, "providerMessageId"
       FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, raceCbId]
    );
    const sentRows = logQuery.rows.filter((r) => r.status === "SENT");
    assert.equal(sentRows.length, 1, `Expected exact 1 SENT NotificationLog row, got ${sentRows.length}`);

    // Now test concurrent Promise.allSettled on full updateCashbackStatus(cb2.id, "CONFIRMED")
    const raceCb2Id = crypto.randomUUID();
    createdCashbackIds.push(raceCb2Id);
    createdReferenceIds.push(raceCb2Id);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '175.00', 'APPROVED', $3, NOW(), NOW())`,
      [raceCb2Id, member.userId, `${RUN_TAG} concurrent cashback confirm`]
    );

    const statusRace = await Promise.allSettled([
      updateCashbackStatus(raceCb2Id, "CONFIRMED", undefined, { provider: "GENERIC" }),
      updateCashbackStatus(raceCb2Id, "CONFIRMED", undefined, { provider: "GENERIC" }),
    ]);
    assert.ok(statusRace.every((o) => o.status === "fulfilled"));

    const logQuery2 = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, raceCb2Id]
    );
    assert.equal(logQuery2.rows.filter((r) => r.status === "SENT").length, 1);

    resendMode = "ok";
  });

  // -------------------------------------------------------------------------
  // TEST 3: Standalone vs Nested-Transaction Coverage (conversion.service -> cashback.service)
  // -------------------------------------------------------------------------
  await test("3. Both standalone updateCashbackStatus and nested conversion.service.ts fire 1 notification post-commit", async () => {
    resendRequests.length = 0;

    // Path A: Standalone updateCashbackStatus
    const standaloneCbId = crypto.randomUUID();
    createdCashbackIds.push(standaloneCbId);
    createdReferenceIds.push(standaloneCbId);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '200.00', 'APPROVED', $3, NOW(), NOW())`,
      [standaloneCbId, member.userId, `${RUN_TAG} standalone confirm`]
    );
    await updateCashbackStatus(standaloneCbId, "CONFIRMED", undefined, { provider: "GENERIC" });

    const standaloneLogs = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, standaloneCbId]
    );
    assert.equal(standaloneLogs.rows.filter((r) => r.status === "SENT").length, 1);

    // Path B: Nested transaction through conversion.service.ts (Click -> PENDING -> CONFIRMED -> REVERSED)
    const merchantId = crypto.randomUUID();
    const dealId = crypto.randomUUID();
    const clickRowId = crypto.randomUUID();
    const clickToken = `${RUN_TAG}-clk-1`;
    createdMerchantIds.push(merchantId);
    createdDealIds.push(dealId);
    createdClickIds.push(clickRowId);

    await pgClient.query(
      `INSERT INTO "Merchant" (id, name, slug, "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, NOW(), NOW())`,
      [merchantId, `${RUN_TAG} Merchant`, `${RUN_TAG}-merchant`]
    );
    await pgClient.query(
      `INSERT INTO "Deal" (id, "merchantId", title, slug, "affiliateUrl", "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'https://example.com/offer', true, NOW(), NOW())`,
      [dealId, merchantId, `${RUN_TAG} Deal`, `${RUN_TAG}-deal`]
    );
    await pgClient.query(
      `INSERT INTO "AffiliateClick" (id, "clickId", "userId", "dealId", "merchantId", "landingDestination", status, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, 'https://example.com/offer', 'REDIRECTED', NOW(), NOW())`,
      [clickRowId, clickToken, member.userId, dealId, merchantId]
    );

    const extTxId = `${RUN_TAG}-nested-tx-1`;
    // Step B1: Ingest PENDING -> creates Cashback in PENDING, 0 confirmation notifications
    const pendingRes = await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: extTxId,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "PENDING",
    });
    createdConversionIds.push(pendingRes.conversionId);
    assert.ok(pendingRes.cashbackId);
    createdCashbackIds.push(pendingRes.cashbackId);
    createdReferenceIds.push(pendingRes.cashbackId);

    const preConfirmLogs = await pgClient.query(
      `SELECT id FROM "NotificationLog" WHERE "referenceId" = $1`,
      [pendingRes.cashbackId]
    );
    assert.equal(preConfirmLogs.rows.length, 0);

    // Step B2: Ingest CONFIRMED -> nested updateCashbackStatus(..., { tx }) -> conversion.service captures event -> dispatches 1 email post-commit
    await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: extTxId,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "CONFIRMED",
    });

    const nestedConfirmLogs = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, pendingRes.cashbackId]
    );
    assert.equal(
      nestedConfirmLogs.rows.filter((r) => r.status === "SENT").length,
      1,
      "Nested conversion -> cashback confirmation must log exactly 1 SENT notification"
    );

    // Replay CONFIRMED -> idempotent no-op, 0 additional emails
    await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: extTxId,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "CONFIRMED",
    });
    const afterReplayLogs = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, pendingRes.cashbackId]
    );
    assert.equal(afterReplayLogs.rows.filter((r) => r.status === "SENT").length, 1);

    // Step B3: Nested transition CONFIRMED -> REVERSED via conversion.service
    await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: extTxId,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "REVERSED",
      notes: "Order cancelled",
    });
    const nestedReverseLogs = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_REVERSED' AND "referenceId" = $2`,
      [member.userId, pendingRes.cashbackId]
    );
    assert.equal(nestedReverseLogs.rows.filter((r) => r.status === "SENT").length, 1);

    // Step B4: Failed nested transaction rolls back cleanly with ZERO NotificationLog rows written
    const badTxId = `${RUN_TAG}-nested-rollback`;
    const seedPending = await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: badTxId,
      clickId: clickToken,
      orderAmount: "500.00",
      commissionAmount: "50.00",
      currency: "INR",
      status: "PENDING",
    });
    createdConversionIds.push(seedPending.conversionId);
    createdCashbackIds.push(seedPending.cashbackId);
    createdReferenceIds.push(seedPending.cashbackId);

    // Invalid transition PENDING -> REVERSED throws 400 and triggers rollback
    await assert.rejects(() =>
      ingestNormalizedConversion({
        provider: "GENERIC",
        externalTransactionId: badTxId,
        clickId: clickToken,
        orderAmount: "500.00",
        commissionAmount: "50.00",
        currency: "INR",
        status: "REVERSED",
      })
    );
    const rollbackLogs = await pgClient.query(
      `SELECT id FROM "NotificationLog" WHERE "referenceId" = $1`,
      [seedPending.cashbackId]
    );
    assert.equal(rollbackLogs.rows.length, 0);
  });

  // -------------------------------------------------------------------------
  // TEST 4: Failed Resend call never throws or rolls back committed DB changes
  // -------------------------------------------------------------------------
  await test("4. Failed Resend call logs FAILED to real NotificationLog without throwing or rolling back", async () => {
    resendMode = "http_500";
    const failCbId = crypto.randomUUID();
    createdCashbackIds.push(failCbId);
    createdReferenceIds.push(failCbId);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '120.00', 'APPROVED', $3, NOW(), NOW())`,
      [failCbId, member.userId, `${RUN_TAG} resend outage test`]
    );

    const creditRes = await updateCashbackStatus(failCbId, "CONFIRMED", undefined, {
      provider: "GENERIC",
    });
    assert.equal(creditRes.totalCredit, "120.00");

    const dbCb = await pgClient.query(`SELECT status FROM "Cashback" WHERE id = $1`, [failCbId]);
    assert.equal(dbCb.rows[0].status, "CONFIRMED");

    const failedLogs = await pgClient.query(
      `SELECT status, "errorMessage" FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, failCbId]
    );
    assert.equal(failedLogs.rows.length, 1);
    assert.equal(failedLogs.rows[0].status, "FAILED");
    assert.ok(failedLogs.rows[0].errorMessage.includes("Simulated Resend outage"));

    // Subsequent retry when Resend recovers inserts SENT without unique violation against FAILED
    resendMode = "ok";
    const retryRes = await notifyCashbackConfirmed({
      userId: member.userId,
      cashbackId: failCbId,
      amount: "120.00",
    });
    assert.equal(retryRes.delivered, true);

    const retryLogs = await pgClient.query(
      `SELECT status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, failCbId]
    );
    assert.equal(retryLogs.rows.filter((r) => r.status === "FAILED").length, 1);
    assert.equal(retryLogs.rows.filter((r) => r.status === "SENT").length, 1);
  });

  // -------------------------------------------------------------------------
  // TEST 5: Manufactured UNMATCHED conversion -> Admin alert + Payout/Debt notifications
  // -------------------------------------------------------------------------
  await test("5. UNMATCHED conversion, large withdrawal, payout states, and debt resolution write real NotificationLog rows", async () => {
    resendRequests.length = 0;

    const unmatchedRes = await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: `${RUN_TAG}-unmatched-1`,
      clickId: `${RUN_TAG}-missing-click`,
      orderAmount: "2000.00",
      commissionAmount: "150.00",
      currency: "INR",
      status: "CONFIRMED",
    });
    createdConversionIds.push(unmatchedRes.conversionId);
    createdReferenceIds.push(unmatchedRes.conversionId);

    assert.equal(unmatchedRes.status, "UNMATCHED");
    const adminUnmatched = await pgClient.query(
      `SELECT "userId", recipient, status FROM "NotificationLog"
       WHERE type = 'ADMIN_ALERT_UNMATCHED_CONVERSION' AND "referenceId" = $1`,
      [unmatchedRes.conversionId]
    );
    assert.equal(adminUnmatched.rows.length, 1);
    assert.equal(adminUnmatched.rows[0].userId, null);
    assert.equal(adminUnmatched.rows[0].status, "SENT");
    assert.equal(adminUnmatched.rows[0].recipient, "ops@example.com, finance@example.com");

    // Large withdrawal request >= 5000 triggers user + admin alert
    const wReq = await createWithdrawalRequest({
      userId: member.userId,
      input: {
        amount: "6000.00",
        payoutMethod: "UPI",
        idempotencyKey: `${RUN_TAG}-withdraw-1`,
      },
    });
    createdPayoutIds.push(wReq.payout.id);
    createdReferenceIds.push(wReq.payout.id);

    await approvePayout(wReq.payout.id, admin.userId);
    await completePayout(wReq.payout.id, admin.userId, `${RUN_TAG}-UTR-1`);

    const payoutLogs = await pgClient.query(
      `SELECT type, status FROM "NotificationLog"
       WHERE "referenceId" = $1 ORDER BY "createdAt" ASC`,
      [wReq.payout.id]
    );
    assert.deepEqual(
      payoutLogs.rows.map((r) => `${r.type}:${r.status}`),
      [
        "WITHDRAWAL_REQUESTED:SENT",
        "ADMIN_ALERT_LARGE_WITHDRAWAL:SENT",
        "WITHDRAWAL_APPROVED:SENT",
        "WITHDRAWAL_COMPLETED:SENT",
      ]
    );

    // Rejected withdrawal
    const wReq2 = await createWithdrawalRequest({
      userId: member.userId,
      input: {
        amount: "500.00",
        payoutMethod: "UPI",
        idempotencyKey: `${RUN_TAG}-withdraw-2`,
      },
    });
    createdPayoutIds.push(wReq2.payout.id);
    createdReferenceIds.push(wReq2.payout.id);
    await rejectPayout(wReq2.payout.id, admin.userId, "Invalid VPA");

    // Provider callback failed withdrawal
    const extPayoutId = crypto.randomUUID();
    createdPayoutIds.push(extPayoutId);
    createdReferenceIds.push(extPayoutId);
    await pgClient.query(
      `INSERT INTO "Payout" (id, "userId", "walletId", amount, status, "payoutMethod", provider, "idempotencyKey", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, '300.00', 'PROCESSING', 'UPI', 'RAZORPAY', $4, NOW(), NOW())`,
      [extPayoutId, member.userId, member.walletId, `${RUN_TAG}-ext-payout`]
    );
    await handlePayoutCallback("RAZORPAY", {
      payoutId: extPayoutId,
      providerReferenceId: `${RUN_TAG}-rzp-1`,
      status: "FAILED",
      failureReason: "Bank timeout",
    });

    // Debt creation from reversal when wallet available & held are drained -> debt alert + resolution
    const debtSourceUser = await createTaggedUser({ suffix: "debtor", availableBalance: "0.00" });
    const debtCbId = crypto.randomUUID();
    createdCashbackIds.push(debtCbId);
    createdReferenceIds.push(debtCbId);
    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, "heldAmount", description, "createdAt", "updatedAt")
       VALUES ($1, $2, '400.00', 'CONFIRMED', '0.00', $3, NOW(), NOW())`,
      [debtCbId, debtSourceUser.userId, `${RUN_TAG} debtor cb`]
    );
    await updateCashbackStatus(debtCbId, "REVERSED", "Chargeback", {
      eventKey: `${RUN_TAG}-rev-debt`,
    });

    const debtRow = await pgClient.query(
      `SELECT id FROM "CashbackDebt" WHERE "userId" = $1`,
      [debtSourceUser.userId]
    );
    assert.equal(debtRow.rows.length, 1);
    const createdDebtId = debtRow.rows[0].id;
    createdDebtIds.push(createdDebtId);
    createdReferenceIds.push(createdDebtId);

    await resolveDebt(createdDebtId, admin.userId, { action: "WRITE_OFF", notes: "Test write-off" });

    const debtLogs = await pgClient.query(
      `SELECT type, "userId", status FROM "NotificationLog"
       WHERE "referenceId" = $1 ORDER BY "createdAt" ASC`,
      [createdDebtId]
    );
    assert.deepEqual(
      debtLogs.rows.map((r) => r.type),
      ["DEBT_CREATED", "ADMIN_ALERT_DEBT_CREATED", "DEBT_RESOLVED"]
    );
  });

  // -------------------------------------------------------------------------
  // TEST 6: Live Next.js HTTP checks for Cron CRON_SECRET, Flipkart gate, Admin test route
  // -------------------------------------------------------------------------
  await test("6. HTTP routes enforce CRON_SECRET, keep Flipkart polling disabled, and gate /api/admin/notifications/test", async () => {
    const port = 3099;
    const serverEnv = {
      ...process.env,
      PORT: String(port),
      CRON_SECRET: "test-cron-secret-phase9-check",
      CONVERSION_INGESTION_ENABLED_PROVIDERS: "",
      FLIPKART_POLLING_ENABLED: "",
    };
    const nextProc = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: rootDir,
      env: serverEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      let ready = false;
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/cron/hold-release`);
          if (r.status === 401) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 250));
      }
      assert.equal(ready, true, "Next.js server did not become ready");

      const hrNoAuth = await fetch(`http://127.0.0.1:${port}/api/cron/hold-release`);
      assert.equal(hrNoAuth.status, 401);

      const hrWrongAuth = await fetch(`http://127.0.0.1:${port}/api/cron/hold-release`, {
        headers: { Authorization: "Bearer wrong-secret" },
      });
      assert.equal(hrWrongAuth.status, 401);

      const fkNoAuth = await fetch(`http://127.0.0.1:${port}/api/cron/flipkart-reports`);
      assert.equal(fkNoAuth.status, 401);

      const fkQueryAuth = await fetch(
        `http://127.0.0.1:${port}/api/cron/flipkart-reports?secret=test-cron-secret-phase9-check`
      );
      assert.equal(fkQueryAuth.status, 401);

      const fkValid = await fetch(`http://127.0.0.1:${port}/api/cron/flipkart-reports`, {
        headers: { Authorization: "Bearer test-cron-secret-phase9-check" },
      });
      assert.equal(fkValid.status, 200);
      const fkJson = await fkValid.json();
      assert.equal(fkJson.success, true);
      assert.equal(fkJson.enabled, false);
      assert.equal(fkJson.skippedReason, "FLIPKART_POLLING_ENABLED is not true");

      const adminUnauth = await fetch(`http://127.0.0.1:${port}/api/admin/notifications/test`, {
        method: "POST",
      });
      assert.equal(adminUnauth.status, 401);
    } finally {
      nextProc.kill("SIGTERM");
    }
  });

  console.log(`\nALL PHASE 9 REAL-DB TESTS PASSED (${passed}/${passed})`);
} finally {
  resendServer.close();
  await cleanupTaggedData();
  const verifyZero = await pgClient.query(
    `SELECT
       (SELECT count(*)::int FROM "NotificationLog" WHERE recipient LIKE '%@example.com%' OR "referenceId" = ANY($2::text[])) AS nlogs,
       (SELECT count(*)::int FROM "User" WHERE id = ANY($1::text[])) AS users,
       (SELECT count(*)::int FROM "Cashback" WHERE id = ANY($3::text[])) AS cashbacks,
       (SELECT count(*)::int FROM "Conversion" WHERE id = ANY($4::text[])) AS conversions,
       (SELECT count(*)::int FROM "Payout" WHERE id = ANY($5::text[])) AS payouts`,
    [createdUserIds, createdReferenceIds, createdCashbackIds, createdConversionIds, createdPayoutIds]
  );
  console.log("Post-test tagged cleanup verification:", verifyZero.rows[0]);
  assert.deepEqual(verifyZero.rows[0], {
    nlogs: 0,
    users: 0,
    cashbacks: 0,
    conversions: 0,
    payouts: 0,
  });
  await prisma.$disconnect();
  await pgClient.end();
}
