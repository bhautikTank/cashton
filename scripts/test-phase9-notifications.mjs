/**
 * Phase 9 Notification, Retry, Welcome & Hold-Release Verification Suite
 *
 * Modes:
 * - Default (offline): spins up an ephemeral PGlite PostgreSQL server (`memory://`) and applies all migrations.
 * - Production verification (`TEST_USE_PRODUCTION_DB=1`): executes directly against `.env.local` DATABASE_URL
 *   using strictly tagged (`p9r-<ts>-*`) records, an HTTP Resend stub & Auth stub, FK-safety pre-checks,
 *   single-transaction child-before-parent cleanup, and verified zero-residue assertions.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const { createJiti } = require("jiti");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const USE_PROD_DB = process.env.TEST_USE_PRODUCTION_DB === "1";
if (USE_PROD_DB) {
  dotenv.config({ path: path.join(rootDir, ".env.local") });
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL must be configured for TEST_USE_PRODUCTION_DB=1");
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

// ---------------------------------------------------------------------------
// 0. Capture console output to verify zero PII / secret leakage
// ---------------------------------------------------------------------------
const capturedConsoleLines = [];
const origLog = console.log;
const origWarn = console.warn;
const origError = console.error;
for (const [fnName, origFn] of [
  ["log", origLog],
  ["warn", origWarn],
  ["error", origError],
]) {
  console[fnName] = (...args) => {
    capturedConsoleLines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    origFn(...args);
  };
}

let pgliteProc = null;
let dbUrl = process.env.DATABASE_URL;
let resendServer;
let supabaseStubServer;
let nextProc;
let pgClient;
let prisma;

const RUN_TAG = `p9r-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
const createdUserIds = [];
const createdMerchantIds = [];
const createdDealIds = [];
const createdClickIds = [];
const createdConversionIds = [];
const createdCashbackIds = [];
const createdReferenceIds = [];

try {
  if (!USE_PROD_DB) {
    const pgPort = await getFreePort();
    dbUrl = `postgresql://postgres:postgres@127.0.0.1:${pgPort}/postgres?sslmode=disable`;
    pgliteProc = spawn(
      path.join(rootDir, "node_modules/.bin/pglite-server"),
      ["--db=memory://", "-p", String(pgPort), "-h", "127.0.0.1", "-m", "15"],
      { cwd: rootDir, stdio: ["ignore", "pipe", "pipe"] }
    );

    for (let i = 0; i < 40; i++) {
      try {
        const probe = new Client({ connectionString: dbUrl });
        await probe.connect();
        await probe.query("SELECT 1");
        await probe.end();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    const migRes = spawnSync(
      "npx",
      ["prisma", "migrate", "deploy", "--config=prisma7.config.ts"],
      {
        cwd: rootDir,
        env: { ...process.env, DATABASE_URL: dbUrl },
        encoding: "utf8",
      }
    );
    if (migRes.status !== 0) {
      throw new Error(`Migration failed:\n${migRes.stdout}\n${migRes.stderr}`);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Start local Resend API stub + Supabase GoTrue Auth stub
  // -------------------------------------------------------------------------
  const resendRequests = [];
  let resendMode = "ok"; // ok | http_500 | http_429 | http_422 | http_403 | http_401 | http_400 | network_drop | slow_ok

  resendServer = http.createServer((req, res) => {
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
          res.end(JSON.stringify({ message: "Simulated Resend outage for " + parsed.to.join(",") }));
          return;
        }
        if (resendMode === "http_429") {
          res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "120" });
          res.end(JSON.stringify({ message: "Rate limit exceeded" }));
          return;
        }
        if (resendMode === "http_422") {
          res.writeHead(422, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ name: "invalid_to_address", message: "Invalid recipient email" }));
          return;
        }
        if (resendMode === "http_403") {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "Domain not verified" }));
          return;
        }
        if (resendMode === "http_401") {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "Invalid API key" }));
          return;
        }
        if (resendMode === "http_400") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "Missing required fields" }));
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

  let authUserSeq = 1;
  supabaseStubServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.method === "POST" && req.url?.startsWith("/auth/v1/signup")) {
        const body = raw ? JSON.parse(raw) : {};
        const uid = crypto.randomUUID();
        authUserSeq++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            user: {
              id: uid,
              email: body.email,
              identities: [{ id: `ident-${authUserSeq}` }],
            },
            session: null,
          })
        );
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });
  });
  await new Promise((resolve) => supabaseStubServer.listen(0, "127.0.0.1", resolve));
  const supaPort = supabaseStubServer.address().port;

  const TEST_RESEND_KEY = "re_secret_test_key_never_log_12345";
  const TEST_CRON_SECRET = "cron_secret_test_token_never_log_67890";

  process.env.DATABASE_URL = dbUrl;
  process.env.NEXT_PUBLIC_APP_URL = "https://cashton.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${supaPort}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_stub";
  process.env.RESEND_API_KEY = TEST_RESEND_KEY;
  process.env.RESEND_API_BASE_URL = `http://127.0.0.1:${resendPort}`;
  process.env.ADMIN_ALERT_EMAILS = `${RUN_TAG}-ops-pii@example.com, ${RUN_TAG}-fin-pii@example.com`;
  process.env.ADMIN_LARGE_WITHDRAWAL_THRESHOLD = "5000.00";
  process.env.CRON_SECRET = TEST_CRON_SECRET;
  delete process.env.EMAIL_FROM;
  delete process.env.RESEND_FROM_EMAIL;

  const jiti = createJiti(import.meta.url, { alias: { "@": rootDir } });
  ({ prisma } = await jiti.import("@/src/lib/prisma.ts"));
  const { send, DEFAULT_EMAIL_FROM } = await jiti.import("@/src/lib/notifications/email.service.ts");
  const {
    calculateNextRetryAt,
    getAdminAlertEmails,
    MAX_NOTIFICATION_ATTEMPTS,
    notifyCashbackConfirmed,
    notifyCashbackHoldReleased,
    notifyWelcome,
    retryFailedNotifications,
    STALE_CLAIM_TIMEOUT_MS,
  } = await jiti.import("@/src/lib/notifications/notification.service.ts");
  const { updateCashbackStatus } = await jiti.import("@/src/modules/cashback/cashback.service.ts");
  const { ingestNormalizedConversion } = await jiti.import(
    "@/src/modules/conversions/conversion.service.ts"
  );
  const { processEligibleHoldReleases } = await jiti.import(
    "@/src/modules/wallet/hold-back.service.ts"
  );
  const { POST: retryCronHandler } = await jiti.import(
    "@/app/api/cron/retry-notifications/route.ts"
  );

  pgClient = new Client({ connectionString: dbUrl });
  await pgClient.connect();

  async function seedUser(suffix, availableBalance = "0.00") {
    const userId = crypto.randomUUID();
    const authUserId = crypto.randomUUID();
    const walletId = crypto.randomUUID();
    const email = `${RUN_TAG}-${suffix}-pii@example.com`;
    await pgClient.query(
      `INSERT INTO "User" (id, "authUserId", email, name, role, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'USER', NOW(), NOW())`,
      [userId, authUserId, email, `Test <${suffix}>`]
    );
    await pgClient.query(
      `INSERT INTO "Wallet" (id, "userId", balance, "availableBalance", "heldBalance", "debtBalance", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $3, 0, 0, NOW(), NOW())`,
      [walletId, userId, availableBalance]
    );
    createdUserIds.push(userId);
    createdReferenceIds.push(userId);
    return { userId, walletId, email };
  }

  let passed = 0;
  async function test(name, fn) {
    await fn();
    origLog(`PASS: ${name}`);
    passed++;
  }

  const member = await seedUser("member", "10000.00");

  // -------------------------------------------------------------------------
  // TEST 1: Resend wrapper, HTML escaping, sender default, & backoff curve
  // -------------------------------------------------------------------------
  await test("1. email.service send() formats sender/CTA, escapes HTML, and computes Retry-After/exponential backoff", async () => {
    assert.equal(DEFAULT_EMAIL_FROM, "CashTon <onboarding@resend.dev>");
    assert.deepEqual(getAdminAlertEmails(), [
      `${RUN_TAG}-ops-pii@example.com`,
      `${RUN_TAG}-fin-pii@example.com`,
    ]);

    resendRequests.length = 0;
    const res = await send(member.email, "Welcome", "WELCOME", {
      name: '<script>alert("xss")</script>',
    });
    assert.equal(res.delivered, true);
    assert.ok(!resendRequests[0].body.html.includes("<script>"));
    assert.ok(resendRequests[0].body.html.includes("&lt;script&gt;"));
    assert.ok(resendRequests[0].body.html.includes("https://cashton.example.test/dashboard"));

    const now = new Date("2026-11-30T10:00:00.000Z");
    assert.equal(calculateNextRetryAt(1, undefined, now).getTime() - now.getTime(), 60_000);
    assert.equal(calculateNextRetryAt(2, undefined, now).getTime() - now.getTime(), 120_000);
    assert.equal(calculateNextRetryAt(3, undefined, now).getTime() - now.getTime(), 240_000);
    assert.equal(calculateNextRetryAt(1, 300, now).getTime() - now.getTime(), 300_000);
  });

  // -------------------------------------------------------------------------
  // TEST 2: Real-race concurrency idempotency + nested conversion notifications
  // -------------------------------------------------------------------------
  await test("2. Real Postgres Promise.allSettled race & nested conversion path each send 1 email cleanly", async () => {
    resendRequests.length = 0;
    resendMode = "slow_ok";

    const raceCbId = crypto.randomUUID();
    createdCashbackIds.push(raceCbId);
    createdReferenceIds.push(raceCbId);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '350.00', 'CONFIRMED', $3, NOW(), NOW())`,
      [raceCbId, member.userId, `${RUN_TAG} race cb`]
    );

    await Promise.allSettled([
      notifyCashbackConfirmed({ userId: member.userId, cashbackId: raceCbId, amount: "350.00" }),
      notifyCashbackConfirmed({ userId: member.userId, cashbackId: raceCbId, amount: "350.00" }),
    ]);

    const raceLogs = await pgClient.query(
      `SELECT id, status FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, raceCbId]
    );
    assert.equal(raceLogs.rows.filter((r) => r.status === "SENT").length, 1);

    resendMode = "ok";

    const merchId = crypto.randomUUID();
    const dealId = crypto.randomUUID();
    const clickRowId = crypto.randomUUID();
    const clickToken = `${RUN_TAG}-clk-nested-1`;
    createdMerchantIds.push(merchId);
    createdDealIds.push(dealId);
    createdClickIds.push(clickRowId);

    await pgClient.query(
      `INSERT INTO "Merchant" (id, name, slug, "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, NOW(), NOW())`,
      [merchId, `${RUN_TAG} Merch`, `${RUN_TAG}-merch`]
    );
    await pgClient.query(
      `INSERT INTO "Deal" (id, "merchantId", title, slug, "affiliateUrl", "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'https://example.com', true, NOW(), NOW())`,
      [dealId, merchId, `${RUN_TAG} Deal`, `${RUN_TAG}-deal`]
    );
    await pgClient.query(
      `INSERT INTO "AffiliateClick" (id, "clickId", "userId", "dealId", "merchantId", "landingDestination", status, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, 'https://example.com', 'REDIRECTED', NOW(), NOW())`,
      [clickRowId, clickToken, member.userId, dealId, merchId]
    );

    const pend = await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: `${RUN_TAG}-ext-nested-1`,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "PENDING",
    });
    createdConversionIds.push(pend.conversionId);
    createdCashbackIds.push(pend.cashbackId);
    createdReferenceIds.push(pend.cashbackId);

    await ingestNormalizedConversion({
      provider: "GENERIC",
      externalTransactionId: `${RUN_TAG}-ext-nested-1`,
      clickId: clickToken,
      orderAmount: "1000.00",
      commissionAmount: "100.00",
      currency: "INR",
      status: "CONFIRMED",
    });
    const nestedConfirm = await pgClient.query(
      `SELECT id, status, "attemptCount" FROM "NotificationLog"
       WHERE "userId" = $1 AND type = 'CASHBACK_CONFIRMED' AND "referenceId" = $2`,
      [member.userId, pend.cashbackId]
    );
    assert.equal(nestedConfirm.rows.length, 1);
    assert.equal(nestedConfirm.rows[0].status, "SENT");
    assert.equal(nestedConfirm.rows[0].attemptCount, 1);
  });

  // -------------------------------------------------------------------------
  // TEST 3: Retries — transient failure recovery, 429 Retry-After, max attempts, permanent errors (400/401/403/422)
  // -------------------------------------------------------------------------
  await test("3. Retry worker handles transient recovery, 429 Retry-After, timeout, max attempts (5), and permanent 400/401/403/422", async () => {
    resendMode = "http_500";
    resendRequests.length = 0;

    const cbRetryId = crypto.randomUUID();
    createdCashbackIds.push(cbRetryId);
    createdReferenceIds.push(cbRetryId);

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '140.00', 'APPROVED', $3, NOW(), NOW())`,
      [cbRetryId, member.userId, `${RUN_TAG} retry cb`]
    );
    await updateCashbackStatus(cbRetryId, "CONFIRMED", undefined, { provider: "GENERIC" });

    let row = (
      await pgClient.query(
        `SELECT id, status, "attemptCount", "nextRetryAt", "errorCode"
         FROM "NotificationLog" WHERE "referenceId" = $1`,
        [cbRetryId]
      )
    ).rows[0];
    assert.equal(row.status, "FAILED");
    assert.equal(row.attemptCount, 1);
    assert.equal(row.errorCode, "PROVIDER_SERVER_ERROR");
    assert.ok(row.nextRetryAt);

    await pgClient.query(
      `UPDATE "NotificationLog" SET "nextRetryAt" = $1::timestamp WHERE id = $2`,
      [new Date(Date.now() - 60_000).toISOString(), row.id]
    );

    resendMode = "ok";
    const batchRes = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(batchRes.sent, 1);

    row = (
      await pgClient.query(
        `SELECT status, "attemptCount", "nextRetryAt", "providerMessageId", "errorMessage"
         FROM "NotificationLog" WHERE id = $1`,
        [row.id]
      )
    ).rows[0];
    assert.equal(row.status, "SENT");
    assert.equal(row.attemptCount, 2);
    assert.equal(row.nextRetryAt, null);
    assert.ok(row.providerMessageId);
    assert.equal(row.errorMessage, null);

    // Re-running retry worker must NEVER re-send this SENT notification
    const beforeCount = resendRequests.length;
    const secondRun = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(secondRun.processed, 0);
    assert.equal(resendRequests.length, beforeCount);

    // HTTP 429 rate limiting honors Retry-After: 120 header
    resendMode = "http_429";
    const cb429Id = crypto.randomUUID();
    createdCashbackIds.push(cb429Id);
    createdReferenceIds.push(cb429Id);
    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, description, "createdAt", "updatedAt")
       VALUES ($1, $2, '75.00', 'APPROVED', $3, NOW(), NOW())`,
      [cb429Id, member.userId, `${RUN_TAG} 429 cb`]
    );
    await updateCashbackStatus(cb429Id, "CONFIRMED", undefined, { provider: "GENERIC" });
    const row429 = (
      await pgClient.query(
        `SELECT id, status, "errorCode", EXTRACT(EPOCH FROM ("nextRetryAt" - "lastAttemptAt")) AS delay_sec
         FROM "NotificationLog" WHERE "referenceId" = $1`,
        [cb429Id]
      )
    ).rows[0];
    assert.equal(row429.status, "FAILED");
    assert.equal(row429.errorCode, "RATE_LIMITED");
    assert.ok(Number(row429.delay_sec) >= 119);
    await pgClient.query(`DELETE FROM "NotificationLog" WHERE id = $1`, [row429.id]);

    // Network drop -> retryable FAILED
    resendMode = "network_drop";
    const netDropRef = crypto.randomUUID();
    createdReferenceIds.push(netDropRef);
    await notifyCashbackConfirmed({ userId: member.userId, cashbackId: netDropRef, amount: "20.00" });
    const netDropRow = (
      await pgClient.query(`SELECT id, status, "errorCode" FROM "NotificationLog" WHERE "referenceId" = $1`, [netDropRef])
    ).rows[0];
    assert.equal(netDropRow.status, "FAILED");
    assert.equal(netDropRow.errorCode, "NETWORK_ERROR");
    await pgClient.query(`DELETE FROM "NotificationLog" WHERE id = $1`, [netDropRow.id]);

    // Max attempts reached (attemptCount reaches 5 -> PERMANENT_FAILURE)
    resendMode = "http_500";
    const cbMaxId = crypto.randomUUID();
    createdReferenceIds.push(cbMaxId);
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await pgClient.query(
      `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "nextRetryAt", "createdAt", "sentAt")
       VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Max retry', '{"amount":"50.00","cashbackId":"x"}'::jsonb, 'FAILED', 4, $5::timestamp, NOW(), NOW())`,
      [crypto.randomUUID(), member.userId, cbMaxId, member.email, pastIso]
    );
    const maxRes = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(maxRes.permanentFailures, 1);
    const maxRow = (
      await pgClient.query(
        `SELECT status, "attemptCount", "nextRetryAt" FROM "NotificationLog" WHERE "referenceId" = $1`,
        [cbMaxId]
      )
    ).rows[0];
    assert.equal(maxRow.status, "PERMANENT_FAILURE");
    assert.equal(maxRow.attemptCount, MAX_NOTIFICATION_ATTEMPTS);
    assert.equal(maxRow.nextRetryAt, null);

    // Permanent provider errors (400, 401, 403, 422) transition directly to PERMANENT_FAILURE without retrying
    for (const [mode, expectedCode] of [
      ["http_400", "VALIDATION_ERROR"],
      ["http_401", "AUTH_OR_CONFIG_ERROR"],
      ["http_403", "AUTH_OR_CONFIG_ERROR"],
      ["http_422", "INVALID_RECIPIENT"],
    ]) {
      resendMode = mode;
      const permRef = crypto.randomUUID();
      createdReferenceIds.push(permRef);
      await notifyCashbackConfirmed({ userId: member.userId, cashbackId: permRef, amount: "25.00" });
      const permRow = (
        await pgClient.query(
          `SELECT status, "attemptCount", "errorCode", "nextRetryAt" FROM "NotificationLog" WHERE "referenceId" = $1`,
          [permRef]
        )
      ).rows[0];
      assert.equal(permRow.status, "PERMANENT_FAILURE", `${mode} should yield PERMANENT_FAILURE`);
      assert.equal(permRow.attemptCount, 1);
      assert.equal(permRow.errorCode, expectedCode);
      assert.equal(permRow.nextRetryAt, null);
    }

    const badSend = await send("not-an-email", "Bad", "WELCOME", { name: "x" });
    assert.equal(badSend.retryable, false);
    assert.equal(badSend.errorCode, "INVALID_RECIPIENT");

    resendMode = "ok";
  });

  // -------------------------------------------------------------------------
  // TEST 4: Multi-worker SKIP LOCKED pool claim race, stale PROCESSING recovery, duplicate SENT guard
  // -------------------------------------------------------------------------
  await test("4. Multi-worker FOR UPDATE SKIP LOCKED race claims pool cleanly without double-send, recovers stale claims, and skips duplicate SENT", async () => {
    resendMode = "slow_ok";
    resendRequests.length = 0;

    // A) Seed a pool of 3 eligible FAILED rows & launch 3 concurrent workers
    const poolRefs = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    createdReferenceIds.push(...poolRefs);
    const pastIso = new Date(Date.now() - 60_000).toISOString();

    for (const ref of poolRefs) {
      await pgClient.query(
        `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "nextRetryAt", "createdAt", "sentAt")
         VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Concurrent pool retry', '{"amount":"99.00","cashbackId":"pool"}'::jsonb, 'FAILED', 1, $5::timestamp, NOW(), NOW())`,
        [crypto.randomUUID(), member.userId, ref, member.email, pastIso]
      );
    }

    const workers = await Promise.allSettled([
      retryFailedNotifications({ batchSize: 10 }),
      retryFailedNotifications({ batchSize: 10 }),
      retryFailedNotifications({ batchSize: 10 }),
    ]);
    assert.ok(workers.every((w) => w.status === "fulfilled"));
    const totalSent = workers.reduce((acc, w) => acc + w.value.sent, 0);
    const totalProcessed = workers.reduce((acc, w) => acc + w.value.processed, 0);
    assert.equal(totalSent, 3);
    assert.equal(totalProcessed, 3);
    assert.equal(resendRequests.length, 3);

    // Verify directly via SQL in NotificationLog
    const poolRows = (
      await pgClient.query(
        `SELECT "referenceId", status, "attemptCount", "providerMessageId"
         FROM "NotificationLog" WHERE "referenceId" = ANY($1::text[])`,
        [poolRefs]
      )
    ).rows;
    assert.equal(poolRows.length, 3);
    assert.ok(poolRows.every((r) => r.status === "SENT" && r.attemptCount === 2 && Boolean(r.providerMessageId)));

    // B) Stale PROCESSING claim (> 5 min old) is recovered cleanly
    const staleRef = crypto.randomUUID();
    createdReferenceIds.push(staleRef);
    const staleIso = new Date(Date.now() - STALE_CLAIM_TIMEOUT_MS - 60_000).toISOString();
    await pgClient.query(
      `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "claimedAt", "claimedBy", "nextRetryAt", "createdAt", "sentAt")
       VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Stale claim', '{"amount":"88.00","cashbackId":"s"}'::jsonb, 'PROCESSING', 1, $5::timestamp, 'dead-worker', $5::timestamp, NOW(), NOW())`,
      [crypto.randomUUID(), member.userId, staleRef, member.email, staleIso]
    );
    const staleRes = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(staleRes.sent, 1);

    const staleDbRow = (
      await pgClient.query(
        `SELECT status, "attemptCount", "claimedAt", "claimedBy" FROM "NotificationLog" WHERE "referenceId" = $1`,
        [staleRef]
      )
    ).rows[0];
    assert.equal(staleDbRow.status, "SENT");
    assert.equal(staleDbRow.attemptCount, 2);
    assert.equal(staleDbRow.claimedAt, null);
    assert.equal(staleDbRow.claimedBy, null);

    // C) Duplicate SENT protection: if SENT already exists, stale FAILED row is skipped without sending
    const dupRef = crypto.randomUUID();
    createdReferenceIds.push(dupRef);
    await pgClient.query(
      `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "createdAt", "sentAt")
       VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Already sent', '{"amount":"44.00","cashbackId":"d"}'::jsonb, 'SENT', 1, NOW(), NOW())`,
      [crypto.randomUUID(), member.userId, dupRef, member.email]
    );
    await pgClient.query(
      `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "nextRetryAt", "createdAt", "sentAt")
       VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Stray failed', '{"amount":"44.00","cashbackId":"d"}'::jsonb, 'FAILED', 1, $5::timestamp, NOW(), NOW())`,
      [crypto.randomUUID(), member.userId, dupRef, member.email, pastIso]
    );
    const beforeDupCalls = resendRequests.length;
    const dupWorkerRes = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(dupWorkerRes.processed, 0);
    assert.equal(resendRequests.length, beforeDupCalls);

    resendMode = "ok";
  });

  // -------------------------------------------------------------------------
  // TEST 5: Welcome email concurrency idempotency & retry recovery
  // -------------------------------------------------------------------------
  await test("5. Welcome email logs SENT once under concurrent dispatch, survives Resend failure, and recovers on retry", async () => {
    resendRequests.length = 0;

    // Concurrent welcome dispatches -> exactly 1 SENT row in NotificationLog
    const uConcurrent = await seedUser("welcome-conc");
    await Promise.allSettled([
      notifyWelcome({ userId: uConcurrent.userId, email: uConcurrent.email, name: "Concurrent" }),
      notifyWelcome({ userId: uConcurrent.userId, email: uConcurrent.email, name: "Concurrent" }),
    ]);
    const wConcRows = (
      await pgClient.query(
        `SELECT id, status FROM "NotificationLog" WHERE "userId" = $1 AND type = 'WELCOME'`,
        [uConcurrent.userId]
      )
    ).rows;
    assert.equal(wConcRows.filter((r) => r.status === "SENT").length, 1);

    // Failed welcome notification -> FAILED -> recovered to SENT via retry worker
    resendMode = "http_500";
    const uFail = await seedUser("welcome-fail");
    const wFailRes = await notifyWelcome({
      userId: uFail.userId,
      email: uFail.email,
      name: "Welcome Fail",
    });
    assert.equal(wFailRes.delivered, false);

    const wLogFail = (
      await pgClient.query(
        `SELECT id, status, "attemptCount" FROM "NotificationLog"
         WHERE "userId" = $1 AND type = 'WELCOME'`,
        [uFail.userId]
      )
    ).rows[0];
    assert.equal(wLogFail.status, "FAILED");
    assert.equal(wLogFail.attemptCount, 1);

    await pgClient.query(
      `UPDATE "NotificationLog" SET "nextRetryAt" = $1::timestamp WHERE id = $2`,
      [new Date(Date.now() - 60_000).toISOString(), wLogFail.id]
    );
    resendMode = "ok";
    const recRes = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(recRes.sent, 1);

    const wLogRecovered = (
      await pgClient.query(
        `SELECT status, "attemptCount" FROM "NotificationLog" WHERE id = $1`,
        [wLogFail.id]
      )
    ).rows[0];
    assert.equal(wLogRecovered.status, "SENT");
    assert.equal(wLogRecovered.attemptCount, 2);

    const callsBeforeDup = resendRequests.length;
    const dupW = await notifyWelcome({ userId: uFail.userId, email: uFail.email, name: "Welcome Fail" });
    assert.equal(dupW.skippedDuplicate, true);
    assert.equal(resendRequests.length, callsBeforeDup);
  });

  // -------------------------------------------------------------------------
  // TEST 6: Cashback Hold-Release notifications (positive, zero/ineligible, commit isolation, dedupe, retry)
  // -------------------------------------------------------------------------
  await test("6. processEligibleHoldReleases sends CASHBACK_HOLD_RELEASED post-commit, ignores 0/ineligible, isolates failure, and deduplicates", async () => {
    const uHold = await seedUser("hold-user", "0.00");
    await pgClient.query(
      `UPDATE "Wallet" SET "heldBalance" = '400.00', balance = '400.00' WHERE "userId" = $1`,
      [uHold.userId]
    );

    const maturedCbId = crypto.randomUUID();
    const zeroHeldCbId = crypto.randomUUID();
    const futureCbId = crypto.randomUUID();
    createdCashbackIds.push(maturedCbId, zeroHeldCbId, futureCbId);
    createdReferenceIds.push(maturedCbId, zeroHeldCbId, futureCbId);

    const pastHoldIso = new Date(Date.now() - 3_600_000).toISOString();
    const futureHoldIso = new Date(Date.now() + 5 * 86_400_000).toISOString();

    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, "heldAmount", "heldUntil", "holdReleased", "createdAt", "updatedAt")
       VALUES ($1, $2, '250.00', 'CONFIRMED', '250.00', $3::timestamp, false, NOW(), NOW())`,
      [maturedCbId, uHold.userId, pastHoldIso]
    );
    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, "heldAmount", "heldUntil", "holdReleased", "createdAt", "updatedAt")
       VALUES ($1, $2, '50.00', 'CONFIRMED', '0.00', $3::timestamp, true, NOW(), NOW())`,
      [zeroHeldCbId, uHold.userId, pastHoldIso]
    );
    await pgClient.query(
      `INSERT INTO "Cashback" (id, "userId", amount, status, "heldAmount", "heldUntil", "holdReleased", "createdAt", "updatedAt")
       VALUES ($1, $2, '150.00', 'CONFIRMED', '150.00', $3::timestamp, false, NOW(), NOW())`,
      [futureCbId, uHold.userId, futureHoldIso]
    );

    resendMode = "http_500";
    resendRequests.length = 0;

    const hrResult = await processEligibleHoldReleases(50);
    assert.equal(hrResult.processedCount, 1);
    assert.equal(hrResult.totalReleasedAmount, "250.00");
    assert.deepEqual(hrResult.releasedCashbackIds, [maturedCbId]);

    const walletAfter = (
      await pgClient.query(
        `SELECT "availableBalance", "heldBalance" FROM "Wallet" WHERE "userId" = $1`,
        [uHold.userId]
      )
    ).rows[0];
    assert.equal(Number(walletAfter.availableBalance), 250);
    assert.equal(Number(walletAfter.heldBalance), 150);

    const holdLogs = (
      await pgClient.query(
        `SELECT id, type, "referenceId", status FROM "NotificationLog"
         WHERE "userId" = $1 AND type = 'CASHBACK_HOLD_RELEASED'`,
        [uHold.userId]
      )
    ).rows;
    assert.equal(holdLogs.length, 1);
    assert.equal(holdLogs[0].referenceId, maturedCbId);
    assert.equal(holdLogs[0].status, "FAILED");

    await pgClient.query(
      `UPDATE "NotificationLog" SET "nextRetryAt" = $1::timestamp WHERE id = $2`,
      [new Date(Date.now() - 60_000).toISOString(), holdLogs[0].id]
    );
    resendMode = "ok";
    const hrRetry = await retryFailedNotifications({ batchSize: 10 });
    assert.equal(hrRetry.sent, 1);
    assert.ok(resendRequests.at(-1).body.html.includes("INR 250.00"));
    assert.ok(resendRequests.at(-1).body.html.includes("https://cashton.example.test/wallet"));

    const callsBefore = resendRequests.length;
    await processEligibleHoldReleases(50);
    await notifyCashbackHoldReleased({
      userId: uHold.userId,
      cashbackId: maturedCbId,
      amount: "250.00",
    });
    assert.equal(resendRequests.length, callsBefore);
  });

  // -------------------------------------------------------------------------
  // TEST 7: HTTP CRON_SECRET, bounded batch processing & Live Registration Welcome E2E
  // -------------------------------------------------------------------------
  await test("7. POST /api/cron/retry-notifications enforces CRON_SECRET & batchSize, and POST /api/auth/register dispatches awaited WELCOME", async () => {
    const savedCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "";
    const res500 = await retryCronHandler(
      new Request("http://127.0.0.1/api/cron/retry-notifications", { method: "POST" })
    );
    assert.equal(res500.status, 500);
    process.env.CRON_SECRET = savedCronSecret;

    const batchPastIso = new Date(Date.now() - 120_000).toISOString();
    for (let i = 0; i < 3; i++) {
      const ref = crypto.randomUUID();
      createdReferenceIds.push(ref);
      await pgClient.query(
        `INSERT INTO "NotificationLog" (id, "userId", type, "referenceId", recipient, subject, payload, status, "attemptCount", "nextRetryAt", "createdAt", "sentAt")
         VALUES ($1, $2, 'CASHBACK_CONFIRMED', $3, $4, 'Batch item', '{"amount":"10.00","cashbackId":"b"}'::jsonb, 'FAILED', 1, $5::timestamp, NOW(), NOW())`,
        [crypto.randomUUID(), member.userId, ref, member.email, batchPastIso]
      );
    }

    const nextPort = await getFreePort();
    nextProc = spawn("npx", ["next", "start", "-p", String(nextPort), "-H", "127.0.0.1"], {
      cwd: rootDir,
      env: {
        ...process.env,
        PORT: String(nextPort),
        DATABASE_URL: dbUrl,
        NEXT_PUBLIC_APP_URL: "https://cashton.example.test",
        NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${supaPort}`,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_stub",
        RESEND_API_KEY: TEST_RESEND_KEY,
        RESEND_API_BASE_URL: `http://127.0.0.1:${resendPort}`,
        CRON_SECRET: TEST_CRON_SECRET,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${nextPort}/api/cron/retry-notifications`, {
          method: "POST",
        });
        if (r.status === 401) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(ready, true, "Next.js server did not start");

    assert.equal(
      (await fetch(`http://127.0.0.1:${nextPort}/api/cron/retry-notifications`, { method: "POST" })).status,
      401
    );
    assert.equal(
      (
        await fetch(`http://127.0.0.1:${nextPort}/api/cron/retry-notifications`, {
          method: "POST",
          headers: { Authorization: "Bearer wrong" },
        })
      ).status,
      401
    );
    assert.equal(
      (
        await fetch(
          `http://127.0.0.1:${nextPort}/api/cron/retry-notifications?secret=${encodeURIComponent(TEST_CRON_SECRET)}`,
          { method: "POST" }
        )
      ).status,
      401
    );

    const batch2Res = await fetch(
      `http://127.0.0.1:${nextPort}/api/cron/retry-notifications?batchSize=2`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${TEST_CRON_SECRET}` },
      }
    );
    assert.equal(batch2Res.status, 200);
    const batch2Text = await batch2Res.text();
    assert.ok(!batch2Text.includes(member.email), "Cron response leaked recipient email");
    const batch2Json = JSON.parse(batch2Text);
    assert.equal(batch2Json.data.processed, 2);
    assert.equal(batch2Json.data.sent, 2);

    const batch1Res = await fetch(
      `http://127.0.0.1:${nextPort}/api/cron/retry-notifications?batchSize=5`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${TEST_CRON_SECRET}` },
      }
    );
    const batch1Json = await batch1Res.json();
    assert.equal(batch1Json.data.processed, 1);
    assert.equal(batch1Json.data.sent, 1);

    const regEmail = `${RUN_TAG}-new-reg-pii@example.com`;
    const regMobile = `98${String(Date.now()).slice(-8)}`;
    const regRes = await fetch(`http://127.0.0.1:${nextPort}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: regEmail,
        password: "StrongPassword123!",
        name: "New Member",
        mobileNumber: regMobile,
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    createdUserIds.push(regJson.user.id);
    createdReferenceIds.push(regJson.user.id);

    const welcomeRow = (
      await pgClient.query(
        `SELECT status, "attemptCount", "providerMessageId" FROM "NotificationLog"
         WHERE "userId" = $1 AND type = 'WELCOME'`,
        [regJson.user.id]
      )
    ).rows[0];
    assert.ok(welcomeRow);
    assert.equal(welcomeRow.status, "SENT");
    assert.equal(welcomeRow.attemptCount, 1);
  });

  // -------------------------------------------------------------------------
  // TEST 8: Console log & error sanitization audit
  // -------------------------------------------------------------------------
  await test("8. Logs contain zero plaintext recipient emails, API keys, or CRON_SECRET", async () => {
    const joined = capturedConsoleLines.join("\n");
    assert.ok(!joined.includes(member.email), "Plaintext member email leaked in console logs");
    assert.ok(!joined.includes(`${RUN_TAG}-new-reg-pii@example.com`), "Plaintext registered email leaked in console logs");
    assert.ok(!joined.includes(`${RUN_TAG}-ops-pii@example.com`), "Plaintext admin email leaked in console logs");
    assert.ok(!joined.includes(TEST_RESEND_KEY), "RESEND_API_KEY leaked in console logs");
    assert.ok(!joined.includes(TEST_CRON_SECRET), "CRON_SECRET leaked in console logs");
  });

  origLog(`\nALL PHASE 9 COMPLETION TESTS PASSED (${passed}/${passed}) [mode=${USE_PROD_DB ? "PRODUCTION_SUPABASE" : "LOCAL_PGLITE"}]`);
} finally {
  console.log = origLog;
  console.warn = origWarn;
  console.error = origError;
  if (nextProc) nextProc.kill("SIGTERM");
  if (resendServer) resendServer.close();
  if (supabaseStubServer) supabaseStubServer.close();

  if (USE_PROD_DB && pgClient) {
    // Verify no non-tagged real rows reference our tagged rows before deleting
    const fkCheck = await pgClient.query(
      `SELECT
         (SELECT count(*)::int FROM "Conversion" WHERE ("userId" IS NOT NULL AND "userId" != ALL($1::text[])) AND ("cashbackId" = ANY($2::text[]) OR "affiliateClickId" = ANY($3::text[]))) AS real_conv_refs,
         (SELECT count(*)::int FROM "AffiliateClick" WHERE ("userId" IS NOT NULL AND "userId" != ALL($1::text[])) AND ("dealId" = ANY($4::text[]) OR "merchantId" = ANY($5::text[]))) AS real_click_refs`,
      [createdUserIds, createdCashbackIds, createdClickIds, createdDealIds, createdMerchantIds]
    );
    assert.deepEqual(fkCheck.rows[0], { real_conv_refs: 0, real_click_refs: 0 });

    await pgClient.query("BEGIN");
    try {
      await pgClient.query(
        `DELETE FROM "NotificationLog"
         WHERE "userId" = ANY($1::text[])
            OR "referenceId" = ANY($2::text[])
            OR recipient LIKE $3`,
        [createdUserIds, createdReferenceIds, `%${RUN_TAG}%`]
      );
      await pgClient.query(
        `DELETE FROM "WalletTransaction"
         WHERE "walletId" IN (SELECT id FROM "Wallet" WHERE "userId" = ANY($1::text[]))`,
        [createdUserIds]
      );
      await pgClient.query(`DELETE FROM "CashbackDebt" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "Payout" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "PayoutDetails" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(
        `DELETE FROM "Conversion" WHERE id = ANY($1::text[]) OR "externalTransactionId" LIKE $2`,
        [createdConversionIds, `${RUN_TAG}%`]
      );
      await pgClient.query(
        `DELETE FROM "Cashback" WHERE "userId" = ANY($1::text[]) OR id = ANY($2::text[])`,
        [createdUserIds, createdCashbackIds]
      );
      await pgClient.query(`DELETE FROM "AffiliateClick" WHERE id = ANY($1::text[])`, [createdClickIds]);
      await pgClient.query(`DELETE FROM "Deal" WHERE id = ANY($1::text[])`, [createdDealIds]);
      await pgClient.query(`DELETE FROM "Merchant" WHERE id = ANY($1::text[])`, [createdMerchantIds]);
      await pgClient.query(`DELETE FROM "Wallet" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "User" WHERE id = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query("COMMIT");
    } catch (cleanupErr) {
      await pgClient.query("ROLLBACK");
      throw cleanupErr;
    }

    const zeroVerify = await pgClient.query(
      `SELECT
         (SELECT count(*)::int FROM "NotificationLog" WHERE "userId" = ANY($1::text[]) OR "referenceId" = ANY($2::text[]) OR recipient LIKE $3) AS nlogs,
         (SELECT count(*)::int FROM "User" WHERE id = ANY($1::text[])) AS users,
         (SELECT count(*)::int FROM "Cashback" WHERE id = ANY($4::text[])) AS cashbacks,
         (SELECT count(*)::int FROM "Conversion" WHERE id = ANY($5::text[])) AS conversions,
         (SELECT count(*)::int FROM "Deal" WHERE id = ANY($6::text[])) AS deals,
         (SELECT count(*)::int FROM "Merchant" WHERE id = ANY($7::text[])) AS merchants`,
      [createdUserIds, createdReferenceIds, `%${RUN_TAG}%`, createdCashbackIds, createdConversionIds, createdDealIds, createdMerchantIds]
    );
    origLog("Post-test tagged cleanup zero verification:", zeroVerify.rows[0]);
    assert.deepEqual(zeroVerify.rows[0], {
      nlogs: 0,
      users: 0,
      cashbacks: 0,
      conversions: 0,
      deals: 0,
      merchants: 0,
    });
  }

  if (prisma) await prisma.$disconnect().catch(() => {});
  if (pgClient) await pgClient.end().catch(() => {});
  if (pgliteProc) pgliteProc.kill("SIGTERM");
}
