/**
 * CashTon Bank-Transfer-Only Payout Redesign Verification Suite
 *
 * Modes:
 * - Default (local ephemeral): starts PGlite (`memory://`), applies all migrations,
 *   starts Next.js server against local GoTrue + Resend stubs, runs HTTP + SQL checks.
 * - Production verification (`TEST_USE_PRODUCTION_DB=1`): runs directly against `.env.local`
 *   DATABASE_URL with strictly tagged (`prd-<ts>-*`) rows, stubbed HTTP auth/Resend,
 *   FK-safe child-before-parent cleanup, and verified zero-residue assertions.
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
  dotenv.config({ path: path.join(rootDir, ".env") });
  dotenv.config({ path: path.join(rootDir, ".env.local"), override: true });
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL required for TEST_USE_PRODUCTION_DB=1");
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

function makeStubJwt(authUserId, email) {
  const b64 = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  const nowSec = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: authUserId,
    email,
    role: "authenticated",
    aud: "authenticated",
    iat: nowSec,
    exp: nowSec + 3600,
  })}.stubsig`;
}

const capturedLogs = [];
const origLog = console.log;
const origWarn = console.warn;
const origError = console.error;
for (const [name, fn] of [
  ["log", origLog],
  ["warn", origWarn],
  ["error", origError],
]) {
  console[name] = (...args) => {
    capturedLogs.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    fn(...args);
  };
}

let pgliteProc = null;
let dbUrl = process.env.DATABASE_URL;
let resendServer;
let supabaseStubServer;
let nextProc;
let pgClient;
let prisma;

const RUN_TAG = `prd-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
const createdUserIds = [];
const createdPayoutIds = [];
const createdExportLogIds = [];
const createdReferenceIds = [];

// Sensitive test fixtures to assert zero leak outside CSV export
const SAMPLE_LEAD_ZERO_ACCOUNT = "0012345678901234";
const SAMPLE_IFSC = "HDFC0001234";
const SAMPLE_PAN = "ABCPE1234F";
const SAMPLE_ACCOUNT_2 = "98765432109876";
const SAMPLE_PAN_2 = "XYZPA9876K";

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
      { cwd: rootDir, env: { ...process.env, DATABASE_URL: dbUrl }, encoding: "utf8" }
    );
    if (migRes.status !== 0) {
      throw new Error(`Migration failed:\n${migRes.stdout}\n${migRes.stderr}`);
    }
  }

  // HTTP Resend stub
  const resendRequests = [];
  resendServer = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/emails") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        resendRequests.push(JSON.parse(raw));
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: `re_prd_${resendRequests.length}` }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => resendServer.listen(0, "127.0.0.1", resolve));
  const resendPort = resendServer.address().port;

  // HTTP Supabase GoTrue stub supporting real cookie sessions by email -> authUserId mapping
  const stubUsersByEmail = new Map();
  const stubUsersByToken = new Map();

  supabaseStubServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = req.url || "/";
      if (req.method === "POST" && url.startsWith("/auth/v1/token")) {
        const body = raw ? JSON.parse(raw) : {};
        const rec = stubUsersByEmail.get(String(body.email || "").toLowerCase());
        if (!rec || body.password !== rec.password) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "invalid_grant", error_description: "Invalid login credentials" }));
          return;
        }
        const token = makeStubJwt(rec.authUserId, rec.email);
        stubUsersByToken.set(token, rec);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            access_token: token,
            token_type: "bearer",
            expires_in: 3600,
            refresh_token: `rt_${rec.authUserId}`,
            user: {
              id: rec.authUserId,
              email: rec.email,
              email_confirmed_at: new Date().toISOString(),
              user_metadata: { name: rec.name },
            },
          })
        );
        return;
      }

      if (req.method === "GET" && url.startsWith("/auth/v1/user")) {
        const auth = req.headers.authorization || "";
        const bearer = auth.replace(/^Bearer\s+/i, "").trim();
        let rec = stubUsersByToken.get(bearer);
        if (!rec && bearer.split(".").length === 3) {
          try {
            const payloadJson = JSON.parse(Buffer.from(bearer.split(".")[1], "base64url").toString("utf8"));
            if (payloadJson?.email) {
              rec = stubUsersByEmail.get(String(payloadJson.email).toLowerCase());
            }
          } catch {
            // ignore
          }
        }
        if (!rec) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "Invalid JWT" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: rec.authUserId,
            email: rec.email,
            email_confirmed_at: new Date().toISOString(),
            user_metadata: { name: rec.name },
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

  const TEST_ENC_KEY =
    process.env.PAYOUT_ENCRYPTION_KEY ||
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const TEST_INDEX_KEY =
    process.env.PAYOUT_INDEX_HMAC_KEY ||
    "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
  const TEST_CRON_SECRET = "cron_secret_payout_redesign_test_999";

  process.env.DATABASE_URL = dbUrl;
  process.env.NEXT_PUBLIC_APP_URL = "https://cashton.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${supaPort}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_stub";
  process.env.PAYOUT_ENCRYPTION_KEY = TEST_ENC_KEY;
  process.env.PAYOUT_INDEX_HMAC_KEY = TEST_INDEX_KEY;
  process.env.RESEND_API_KEY = "re_test_stub_payout_key";
  process.env.RESEND_API_BASE_URL = `http://127.0.0.1:${resendPort}`;
  process.env.ADMIN_ALERT_EMAILS = `${RUN_TAG}-ops@example.com`;
  process.env.CRON_SECRET = TEST_CRON_SECRET;
  process.env.ENABLE_LEGACY_UPI_PAYOUTS = "false";
  process.env.PAYOUT_DETAILS_COOLDOWN_HOURS = "24";
  process.env.PAYOUT_SLA_HOURS = "48";

  // Boot Next.js dev server so process.env.NEXT_PUBLIC_SUPABASE_URL routes to stub at runtime
  const nextPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${nextPort}`;
  origLog(`[harness] Booting Next dev server on ${baseUrl} (stub Auth port=${supaPort}, Resend port=${resendPort})...`);
  const bootStart = Date.now();
  nextProc = spawn(
    path.join(rootDir, "node_modules/.bin/next"),
    ["dev", "--webpack", "-p", String(nextPort), "-H", "127.0.0.1"],
    {
      cwd: rootDir,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  nextProc.stdout.on("data", (d) => capturedLogs.push(d.toString()));
  nextProc.stderr.on("data", (d) => capturedLogs.push(d.toString()));

  let serverReady = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health/db`);
      if (r.ok || r.status === 500) {
        serverReady = true;
        break;
      }
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  assert.ok(serverReady, "Next.js dev server did not become ready within 15s");
  origLog(`[harness] Next.js ready in ${Date.now() - bootStart}ms`);

  pgClient = new Client({
    connectionString: dbUrl,
    ...(USE_PROD_DB ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  await pgClient.connect();

  const jiti = createJiti(import.meta.url, { alias: { "@": rootDir } });
  ({ prisma } = await jiti.import("@/src/lib/prisma.ts"));
  const { encryptSensitive } = await jiti.import("@/src/lib/security/encryption.ts");
  void encryptSensitive;

  async function seedActor(suffix, role = "USER", availableBalance = "0.00") {
    const id = crypto.randomUUID();
    const authUserId = crypto.randomUUID();
    const walletId = crypto.randomUUID();
    const email = `${RUN_TAG}-${suffix}@example.com`;
    const password = `Pass!${crypto.randomBytes(6).toString("hex")}`;
    const mobileNumber = `+9198${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    const name = `Test ${suffix}`;

    await pgClient.query(
      `INSERT INTO "User" (id, "authUserId", email, name, "mobileNumber", role, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6::"UserRole", NOW(), NOW())`,
      [id, authUserId, email, name, mobileNumber, role]
    );
    await pgClient.query(
      `INSERT INTO "Wallet" (id, "userId", balance, "availableBalance", "heldBalance", "debtBalance", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $3, 0, 0, NOW(), NOW())`,
      [walletId, id, availableBalance]
    );
    createdUserIds.push(id);
    createdReferenceIds.push(id);
    stubUsersByEmail.set(email.toLowerCase(), { id, authUserId, email, password, name });

    // Login via HTTP to acquire real Supabase SSR session cookies
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200, `Login failed for ${suffix}`);
    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [];
    const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");

    return { id, authUserId, walletId, email, mobileNumber, name, cookieHeader };
  }

  async function apiCall(routePath, { method = "GET", cookie = "", body = undefined, headers = {} } = {}) {
    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const rawBytes = Buffer.from(await res.arrayBuffer());
    const text = rawBytes.toString("utf8");
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, rawBytes, text, json };
  }

  const user1 = await seedActor("user1", "USER", "2000.00");
  const user2 = await seedActor("user2", "USER", "1500.00");
  const adminVerifier = await seedActor("admin-verifier", "ADMIN", "1000.00");
  const adminMaker = await seedActor("admin-maker", "ADMIN", "1000.00");
  const financeChecker = await seedActor("finance-checker", "FINANCE", "1000.00");

  let passed = 0;
  async function test(name, fn) {
    const t0 = Date.now();
    await fn();
    passed += 1;
    origLog(`PASS: ${name} (${Date.now() - t0}ms)`);
  }

  // -------------------------------------------------------------------------
  // 1. PAN Validation (4th char 'P'), UPI Deprecation Flag & AES-256-GCM Encryption
  // -------------------------------------------------------------------------
  await test("1. PAN 4th-char 'P' rule, UPI deprecation flag, and AES-256-GCM bank/PAN encryption & masking", async () => {
    // Reject non-individual PAN (4th char 'C' = company)
    const badPan = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Rohan Sharma",
        accountNumber: SAMPLE_LEAD_ZERO_ACCOUNT,
        ifscCode: SAMPLE_IFSC,
        bankName: "=HYPERLINK(\"http://evil.test\",\"Bank\")",
        pan: "ABCCE1234F",
      },
    });
    assert.equal(badPan.status, 400);
    assert.ok(badPan.json?.errors?.pan?.[0]?.includes("'P'"), "Expected explicit 4th-char 'P' PAN error");

    // Reject UPI while ENABLE_LEGACY_UPI_PAYOUTS is false
    const badUpi = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { payoutMethod: "UPI", upiId: "rohan@okaxis" },
    });
    assert.equal(badUpi.status, 400);
    assert.equal(badUpi.json?.code, "LEGACY_UPI_DISABLED");

    // Save valid BANK + individual PAN
    const saveRes = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Rohan Sharma",
        accountNumber: SAMPLE_LEAD_ZERO_ACCOUNT,
        ifscCode: SAMPLE_IFSC,
        bankName: "=HYPERLINK(\"http://evil.test\",\"Bank\")",
        pan: SAMPLE_PAN,
      },
    });
    assert.equal(saveRes.status, 200);
    const pd = saveRes.json.payoutDetails;
    assert.equal(pd.payoutMethod, "BANK");
    assert.equal(pd.status, "PENDING");
    assert.equal(pd.accountNumberLast4, "1234");
    assert.equal(pd.panLast4, "234F");
    assert.ok(pd.accountNumberMasked.includes("••••") && pd.accountNumberMasked.endsWith("1234"));
    assert.ok(pd.panMasked.includes("••••") && pd.panMasked.endsWith("234F"));
    assert.ok(!saveRes.text.includes(SAMPLE_LEAD_ZERO_ACCOUNT), "Plaintext bank account leaked in API response");
    assert.ok(!saveRes.text.includes(SAMPLE_PAN), "Plaintext PAN leaked in API response");
    assert.ok(pd.bankDetailsUpdatedAt, "bankDetailsUpdatedAt must be set");

    // Verify encrypted columns directly in DB (versioned v1:iv:tag:cipher + Option A blind indexes)
    const dbRow = (
      await pgClient.query(
        `SELECT "encryptedAccountNumber", "bankAccountHash", "encryptedPan", "panHash", "encryptionKeyVersion", "panLast4", "bankDetailsUpdatedAt" FROM "PayoutDetails" WHERE "userId" = $1`,
        [user1.id]
      )
    ).rows[0];
    assert.equal(dbRow.encryptedAccountNumber.split(":").length, 4);
    assert.ok(dbRow.encryptedAccountNumber.startsWith("v1:"));
    assert.equal(dbRow.encryptedPan.split(":").length, 4);
    assert.ok(dbRow.encryptedPan.startsWith("v1:"));
    assert.equal(dbRow.encryptionKeyVersion, "v1");
    assert.match(dbRow.bankAccountHash, /^[0-9a-f]{64}$/);
    assert.match(dbRow.panHash, /^[0-9a-f]{64}$/);
    assert.notEqual(dbRow.encryptedPan, SAMPLE_PAN);
    assert.equal(dbRow.panLast4, "234F");

    // AUD-08: Duplicate PAN or same-bank Option-A account (even different branch IFSC) rejected across users
    const dupUser = await seedActor("dup-user", "USER", "500.00");
    const dupPan = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: dupUser.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Duplicate Pan",
        accountNumber: "5555666677778888",
        ifscCode: "ICIC0009999",
        bankName: "ICICI",
        pan: SAMPLE_PAN,
      },
    });
    assert.equal(dupPan.status, 409);
    assert.equal(dupPan.json.code, "DUPLICATE_ACCOUNT");

    const dupBankSamePrefix = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: dupUser.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Duplicate Bank Branch",
        accountNumber: SAMPLE_LEAD_ZERO_ACCOUNT,
        ifscCode: "HDFC0009999", // same HDFC prefix4, different branch
        bankName: "HDFC",
        pan: "MNOPB6789Z",
      },
    });
    assert.equal(dupBankSamePrefix.status, 409);
    assert.equal(dupBankSamePrefix.json.code, "DUPLICATE_ACCOUNT");

    // Different bank IFSC prefix4 with unique PAN is allowed (Option A avoids cross-bank collision)
    const diffBankOk = await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: dupUser.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Different Bank User",
        accountNumber: SAMPLE_LEAD_ZERO_ACCOUNT,
        ifscCode: "ICIC0001234",
        bankName: "ICICI",
        pan: "MNOPB6789Z",
      },
    });
    assert.equal(diffBankOk.status, 200);
  });

  // -------------------------------------------------------------------------
  // 2. Structured Rejection Reasons, Self-Verify Guard & Cooldown Timestamp Preservation
  // -------------------------------------------------------------------------
  let user1PdId;
  await test("2. PayoutDetails structured rejection reasons, self-verify block, and KYC verify preserves bankDetailsUpdatedAt", async () => {
    const listRes = await apiCall("/api/admin/payout-details?status=PENDING", {
      cookie: adminMaker.cookieHeader,
    });
    assert.equal(listRes.status, 200);
    const found = listRes.json.data.payoutDetails.find((r) => r.userId === user1.id);
    assert.ok(found, "User1 PayoutDetails should appear in admin pending queue");
    assert.ok(!listRes.text.includes(SAMPLE_LEAD_ZERO_ACCOUNT));
    assert.ok(!listRes.text.includes(SAMPLE_PAN));
    user1PdId = found.id;

    // FINANCE checker cannot verify/reject KYC details (ADMIN/SUPER_ADMIN only)
    const finVerify = await apiCall(`/api/admin/payout-details/${user1PdId}/verify`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
    });
    assert.equal(finVerify.status, 403);

    // Reject with INVALID_IFSC then PAN_INVALID, then re-save and verify
    const rejIfsc = await apiCall(`/api/admin/payout-details/${user1PdId}/reject`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: { reasonCode: "INVALID_IFSC", reasonDetails: "IFSC branch closed" },
    });
    assert.equal(rejIfsc.status, 200);
    assert.equal(rejIfsc.json.data.status, "REJECTED");
    assert.equal(rejIfsc.json.data.rejectionReasonCode, "INVALID_IFSC");

    // Save user2 details and test NAME_MISMATCH + ACCOUNT_NOT_FOUND
    await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: user2.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Priya Nair",
        accountNumber: SAMPLE_ACCOUNT_2,
        ifscCode: "SBIN0004321",
        bankName: "State Bank",
        pan: SAMPLE_PAN_2,
      },
    });
    const pd2Row = (
      await pgClient.query(`SELECT id FROM "PayoutDetails" WHERE "userId" = $1`, [user2.id])
    ).rows[0];
    for (const code of ["NAME_MISMATCH", "ACCOUNT_NOT_FOUND", "PAN_INVALID"]) {
      const r = await apiCall(`/api/admin/payout-details/${pd2Row.id}/reject`, {
        method: "POST",
        cookie: adminMaker.cookieHeader,
        body: { reasonCode: code },
      });
      assert.equal(r.status, 200);
      assert.equal(r.json.data.rejectionReasonCode, code);
    }
    const ver2 = await apiCall(`/api/admin/payout-details/${pd2Row.id}/verify`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
    });
    assert.equal(ver2.status, 200);

    // User1 re-submits valid details and Admin verifies
    await apiCall("/api/users/payout-details", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: {
        payoutMethod: "BANK",
        accountHolderName: "Rohan Sharma",
        accountNumber: SAMPLE_LEAD_ZERO_ACCOUNT,
        ifscCode: SAMPLE_IFSC,
        bankName: "=HYPERLINK(\"http://evil.test\",\"Bank\")",
        pan: SAMPLE_PAN,
      },
    });
    const beforeVer = (
      await pgClient.query(`SELECT "bankDetailsUpdatedAt" FROM "PayoutDetails" WHERE id = $1`, [user1PdId])
    ).rows[0];

    await new Promise((r) => setTimeout(r, 30));
    const ver1 = await apiCall(`/api/admin/payout-details/${user1PdId}/verify`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
    });
    assert.equal(ver1.status, 200);
    assert.equal(ver1.json.data.status, "VERIFIED");

    const afterVer = (
      await pgClient.query(`SELECT status::text, "verifiedByAdminId", "bankDetailsUpdatedAt" FROM "PayoutDetails" WHERE id = $1`, [user1PdId])
    ).rows[0];
    assert.equal(afterVer.status, "VERIFIED");
    assert.equal(afterVer.verifiedByAdminId, adminMaker.id);
    assert.equal(
      new Date(afterVer.bankDetailsUpdatedAt).getTime(),
      new Date(beforeVer.bankDetailsUpdatedAt).getTime(),
      "KYC verification must NOT overwrite bankDetailsUpdatedAt"
    );
  });

  // -------------------------------------------------------------------------
  // 3. Withdrawal Creation (AUD-10b Cooldown Fast-Fail + Immediate Wallet Debit)
  // -------------------------------------------------------------------------
  let payout1Id;
  let payout2Id;
  await test("3. AUD-10b blocks cooldown withdrawal, UPI withdrawal rejected (400 LEGACY_UPI_DISABLED), and valid bank withdrawal debits atomically", async () => {
    // Attempt withdrawal immediately after saving PayoutDetails -> must fail fast 409 COOLDOWN_ACTIVE without debit
    const coolWd = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { amount: 750, idempotencyKey: `wd_cool_${RUN_TAG}_0` },
    });
    assert.equal(coolWd.status, 409);
    assert.equal(coolWd.json.code, "COOLDOWN_ACTIVE");

    // Advance bankDetailsUpdatedAt past cooldown (> 24h ago) via Prisma UTC serializer
    const expiredTs = new Date(Date.now() - 25 * 3600 * 1000);
    await prisma.payoutDetails.updateMany({
      where: { userId: { in: [user1.id, user2.id] } },
      data: { bankDetailsUpdatedAt: expiredTs },
    });

    // Explicit bank-transfer-only check: submitting withdrawal with payoutMethod: "UPI" must reject 400 LEGACY_UPI_DISABLED
    const upiWd = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { amount: 750, payoutMethod: "UPI", idempotencyKey: `wd_upi_${RUN_TAG}_0` },
    });
    assert.equal(upiWd.status, 400);
    assert.equal(upiWd.json.code, "LEGACY_UPI_DISABLED");

    const wUnchanged = (
      await pgClient.query(`SELECT "availableBalance"::text FROM "Wallet" WHERE "userId" = $1`, [user1.id])
    ).rows[0];
    assert.equal(wUnchanged.availableBalance, "2000.00", "Wallet must remain untouched after cooldown & UPI rejections");

    const key1 = `wd_${RUN_TAG}_1`;
    const wd1 = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { amount: 750, idempotencyKey: key1 },
    });
    assert.equal(wd1.status, 201);
    assert.equal(wd1.json.data.status, "PENDING_VERIFICATION");
    assert.equal(wd1.json.data.payoutMethod, "BANK");
    payout1Id = wd1.json.data.id;
    createdPayoutIds.push(payout1Id);

    // Replaying same key returns 200 without second debit
    const wd1Replay = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { amount: 750, idempotencyKey: key1 },
    });
    assert.equal(wd1Replay.status, 200);

    // Direct SQL check of wallet balance & ledger
    const wRow = (
      await pgClient.query(`SELECT "availableBalance"::text, balance::text FROM "Wallet" WHERE "userId" = $1`, [user1.id])
    ).rows[0];
    assert.equal(wRow.availableBalance, "1250.00");
    assert.equal(wRow.balance, "1250.00");

    const txRows = (
      await pgClient.query(
        `SELECT type::text, category::text, amount::text FROM "WalletTransaction" WHERE "payoutId" = $1`,
        [payout1Id]
      )
    ).rows;
    assert.equal(txRows.length, 1);
    assert.deepEqual(txRows[0], { type: "DEBIT", category: "PAYOUT", amount: "750.00" });

    // Create second payout on user2 for failure reversal test later
    const wd2 = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user2.cookieHeader,
      body: { amount: 500, idempotencyKey: `wd_${RUN_TAG}_2` },
    });
    assert.equal(wd2.status, 201);
    payout2Id = wd2.json.data.id;
    createdPayoutIds.push(payout2Id);
  });

  // -------------------------------------------------------------------------
  // 4. 2-Actor Maker-Checker (Same Admin Can Verify+Approve; Approver != Confirmer) & FINANCE Scope
  // -------------------------------------------------------------------------
  await test("4. Same admin can verify and approve payout (2-actor design) & FINANCE reject blocked", async () => {
    // FINANCE cannot reject a pre-approval payout (AUD-07 scope lock)
    const finReject = await apiCall(`/api/admin/payouts/${payout1Id}/reject`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { reason: "Unauthorized finance reject" },
    });
    assert.equal(finReject.status, 403);

    // Same adminMaker claims verification, verifies, and approves payout1 (intentional 2-actor flow)
    const startRes = await apiCall(`/api/admin/payouts/${payout1Id}/start-verification`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.data.status, "UNDER_VERIFICATION");

    const verRes = await apiCall(`/api/admin/payouts/${payout1Id}/verify`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
    });
    assert.equal(verRes.status, 200);
    assert.equal(verRes.json.data.status, "VERIFIED");

    const app1 = await apiCall(`/api/admin/payouts/${payout1Id}/approve`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: {},
    });
    assert.equal(app1.status, 200, `app1 failed: ${app1.status} ${app1.text}`);
    assert.equal(app1.json.data.status, "APPROVED");
    assert.equal(app1.json.data.verifiedByAdminId, adminMaker.id);
    assert.equal(app1.json.data.approvedByAdminId, adminMaker.id);

    // FINANCE also cannot reject APPROVED payout (confirm/fail only)
    const finRejectApproved = await apiCall(`/api/admin/payouts/${payout1Id}/reject`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { reason: "Finance must use fail, not reject" },
    });
    assert.equal(finRejectApproved.status, 403);

    // adminVerifier verifies payout2 while adminMaker approves payout2 (multi-admin path also works)
    await apiCall(`/api/admin/payouts/${payout2Id}/verify`, {
      method: "POST",
      cookie: adminVerifier.cookieHeader,
    });
    const app2 = await apiCall(`/api/admin/payouts/${payout2Id}/approve`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: {},
    });
    assert.equal(app2.status, 200);
  });

  // -------------------------------------------------------------------------
  // 5. Secure CSV Export, Explicit force:true Re-Export Gate & Locking
  // -------------------------------------------------------------------------
  await test("5. CSV export preserves leading zeros, blocks silent re-export without force:true, and logs audited force re-export", async () => {
    const expA = await apiCall("/api/admin/payouts/export", {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: { payoutIds: [payout1Id, payout2Id], notes: "Batch 1" },
    });
    assert.equal(expA.status, 200);
    assert.equal(expA.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(expA.headers.get("x-export-forced-reexport"), "false");
    createdExportLogIds.push(expA.headers.get("x-export-log-id"));

    // AUD-06: Silent re-export without force:true MUST return 409 REEXPORT_CONFIRMATION_REQUIRED
    const blockedReexp = await apiCall("/api/admin/payouts/export", {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { payoutIds: [payout1Id, payout2Id], notes: "Silent duplicate export" },
    });
    assert.equal(blockedReexp.status, 409);
    assert.equal(blockedReexp.json.code, "REEXPORT_CONFIRMATION_REQUIRED");

    // Re-export WITH force:true succeeds cleanly and logs audited marker
    const expB = await apiCall("/api/admin/payouts/export", {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { payoutIds: [payout1Id, payout2Id], force: true, notes: "Batch 2 forced re-export" },
    });
    assert.equal(expB.status, 200);
    assert.equal(expB.headers.get("x-export-forced-reexport"), "true");
    assert.equal(expB.headers.get("x-export-reexported-count"), "2");
    createdExportLogIds.push(expB.headers.get("x-export-log-id"));

    // Check raw UTF-8 BOM wire bytes (0xEF 0xBB 0xBF) for Excel & exact Excel text formatting assertions
    assert.deepEqual([...expA.rawBytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "Expected UTF-8 BOM bytes for Excel");
    assert.ok(
      expA.text.includes(`"=""${SAMPLE_LEAD_ZERO_ACCOUNT}"""`),
      "Expected 16-digit leading-zero account encoded as Excel text literal"
    );
    assert.ok(expA.text.includes(`"=""${SAMPLE_IFSC}"""`), "Expected IFSC encoded as Excel text literal");
    assert.ok(expA.text.includes(`"=""${SAMPLE_PAN}"""`), "Expected PAN encoded as Excel text literal");
    assert.ok(expA.text.includes(`"'=HYPERLINK`), "Expected formula prefix neutralized in Bank Name");

    // Direct SQL check on Payout & PayoutExportLog
    const p1Sql = (
      await pgClient.query(
        `SELECT status::text, "exportCount"::int, "exportedAt" IS NOT NULL AS has_exp, "exportBatchId" FROM "Payout" WHERE id = $1`,
        [payout1Id]
      )
    ).rows[0];
    assert.equal(p1Sql.status, "APPROVED", "Export must not move payout out of APPROVED");
    assert.equal(p1Sql.exportCount, 2, "Initial + forced re-export must increment exportCount cleanly to 2");
    assert.equal(p1Sql.has_exp, true);

    const logSql = (
      await pgClient.query(
        `SELECT id, "batchCode", "exportedByAdminId", "payoutIds", "rowCount", "totalAmount"::text, "fileChecksum", notes FROM "PayoutExportLog" WHERE id = ANY($1::text[]) ORDER BY "createdAt" ASC`,
        [createdExportLogIds]
      )
    ).rows;
    assert.equal(logSql.length, 2);
    assert.ok(logSql[1].notes.includes("[FORCED_REEXPORT count=2"), "Forced re-export must leave explicit audit note");
    for (const row of logSql) {
      assert.equal(row.rowCount, 2);
      assert.equal(row.totalAmount, "1250.00");
      assert.equal(row.payoutIds.length, 2);
      assert.equal(row.fileChecksum.length, 64);
    }
  });

  // -------------------------------------------------------------------------
  // 6. Maker-Checker API & DB Constraint Enforcement + Mandatory Unique UTR Confirmation
  // -------------------------------------------------------------------------
  await test("6. Maker-checker enforced at API + DB levels and mandatory unique UTR required for CONFIRMED", async () => {
    // Same admin who approved cannot confirm even if role is escalated temporarily to SUPER_ADMIN
    await pgClient.query(`UPDATE "User" SET role = 'SUPER_ADMIN' WHERE id = $1`, [adminMaker.id]);
    const sameAdminConfirm = await apiCall(`/api/admin/payouts/${payout1Id}/confirm`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: { utr: `UTR_${RUN_TAG}_1` },
    });
    assert.equal(sameAdminConfirm.status, 403);
    assert.equal(sameAdminConfirm.json.code, "MAKER_CHECKER_VIOLATION");
    await pgClient.query(`UPDATE "User" SET role = 'ADMIN' WHERE id = $1`, [adminMaker.id]);

    // Different ADMIN without FINANCE role also rejected 403
    const otherAdmin = await seedActor("other-admin", "ADMIN", "0.00");
    const nonFinanceConfirm = await apiCall(`/api/admin/payouts/${payout1Id}/confirm`, {
      method: "POST",
      cookie: otherAdmin.cookieHeader,
      body: { utr: `UTR_${RUN_TAG}_1` },
    });
    assert.equal(nonFinanceConfirm.status, 403);

    // Missing/empty UTR rejected 400
    const emptyUtr = await apiCall(`/api/admin/payouts/${payout1Id}/confirm`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { utr: "   " },
    });
    assert.equal(emptyUtr.status, 400);

    // Verify DB-level CHECK constraints directly via isolated SQL client (keeps main wire connection clean on error)
    async function runRawConstraintProbe(sql, params) {
      const c = new Client({
        connectionString: dbUrl,
        ...(USE_PROD_DB ? { ssl: { rejectUnauthorized: false } } : {}),
      });
      await c.connect();
      try {
        await c.query(sql, params);
      } finally {
        await c.end().catch(() => {});
      }
    }

    await assert.rejects(
      () =>
        runRawConstraintProbe(
          `UPDATE "Payout" SET "confirmedByAdminId" = "approvedByAdminId" WHERE id = $1`,
          [payout1Id]
        ),
      /Payout_maker_checker_distinct/
    );
    await assert.rejects(
      () =>
        runRawConstraintProbe(
          `UPDATE "Payout" SET status = 'CONFIRMED', utr = NULL WHERE id = $1`,
          [payout1Id]
        ),
      /Payout_confirmed_requires_utr/
    );

    // Finance Checker confirms payout1 cleanly
    const confRes = await apiCall(`/api/admin/payouts/${payout1Id}/confirm`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { utr: `UTR_${RUN_TAG}_1` },
    });
    assert.equal(confRes.status, 200);
    assert.equal(confRes.json.data.status, "CONFIRMED");
    assert.equal(confRes.json.data.utr, `UTR_${RUN_TAG}_1`);
    assert.equal(confRes.json.data.confirmedByAdminId, financeChecker.id);

    // Approver escalated to SUPER_ADMIN also cannot fail payout2 (2-actor segregation applies to fail too)
    await pgClient.query(`UPDATE "User" SET role = 'SUPER_ADMIN' WHERE id = $1`, [adminMaker.id]);
    const approverFail = await apiCall(`/api/admin/payouts/${payout2Id}/fail`, {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: { reason: "Maker self-fail forbidden" },
    });
    assert.equal(approverFail.status, 403);
    assert.equal(approverFail.json.code, "MAKER_CHECKER_VIOLATION");
    await pgClient.query(`UPDATE "User" SET role = 'ADMIN' WHERE id = $1`, [adminMaker.id]);

    // AUD-01: getWalletSummary must include CONFIRMED payout in totalPaidOut
    const sumRes = await apiCall("/api/wallet/summary", { cookie: user1.cookieHeader });
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.json.summary.totalPaidOut, "750.00");

    // AUD-02: /complete validates utrSchema (rejects short ref) and maps duplicate UTR P2002 -> 409 DUPLICATE_UTR (no 500)
    const badComplete = await apiCall(`/api/admin/payouts/${payout2Id}/complete`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { providerReference: "N/A" },
    });
    assert.equal(badComplete.status, 400);

    const dupComplete = await apiCall(`/api/admin/payouts/${payout2Id}/complete`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { providerReference: `UTR_${RUN_TAG}_1` },
    });
    assert.equal(dupComplete.status, 409);
    assert.equal(dupComplete.json.code, "DUPLICATE_UTR");
  });

  // -------------------------------------------------------------------------
  // 7. Reversal-on-Failure (APPROVED -> FAILED) & Idempotent Concurrent Retries
  // -------------------------------------------------------------------------
  await test("7. Settlement failure after APPROVED restores wallet exactly once and is idempotent under concurrent retry", async () => {
    const beforeW = (
      await pgClient.query(`SELECT "availableBalance"::text, balance::text FROM "Wallet" WHERE "userId" = $1`, [user2.id])
    ).rows[0];
    assert.equal(beforeW.availableBalance, "1000.00"); // started 1500 - 500 debit

    const [f1, f2] = await Promise.all([
      apiCall(`/api/admin/payouts/${payout2Id}/fail`, {
        method: "POST",
        cookie: financeChecker.cookieHeader,
        body: { reason: "NEFT return R04", reasonCode: "BANK_TRANSFER_REJECTED" },
      }),
      apiCall(`/api/admin/payouts/${payout2Id}/fail`, {
        method: "POST",
        cookie: financeChecker.cookieHeader,
        body: { reason: "NEFT return R04", reasonCode: "BANK_TRANSFER_REJECTED" },
      }),
    ]);
    assert.equal(f1.status, 200);
    assert.equal(f2.status, 200);
    assert.equal(f1.json.data.status, "FAILED");
    assert.ok(f1.json.isDuplicate !== f2.json.isDuplicate, "One concurrent fail must process, one must be idempotent duplicate");

    // Sequential retry also idempotent
    const f3 = await apiCall(`/api/admin/payouts/${payout2Id}/fail`, {
      method: "POST",
      cookie: financeChecker.cookieHeader,
      body: { reason: "NEFT return R04" },
    });
    assert.equal(f3.status, 200);
    assert.equal(f3.json.isDuplicate, true);

    const afterW = (
      await pgClient.query(`SELECT "availableBalance"::text, balance::text FROM "Wallet" WHERE "userId" = $1`, [user2.id])
    ).rows[0];
    assert.equal(afterW.availableBalance, "1500.00", "Wallet must be restored to exact pre-withdrawal 1500.00");
    assert.equal(afterW.balance, "1500.00");

    const refundRows = (
      await pgClient.query(
        `SELECT type::text, category::text, amount::text FROM "WalletTransaction" WHERE "payoutId" = $1 ORDER BY "createdAt" ASC`,
        [payout2Id]
      )
    ).rows;
    assert.deepEqual(refundRows, [
      { type: "DEBIT", category: "PAYOUT", amount: "500.00" },
      { type: "CREDIT", category: "PAYOUT_REFUND", amount: "500.00" },
    ]);
  });

  // -------------------------------------------------------------------------
  // 8. AUD-03/04 Payout SLA Breach Cron (Stage Entry, IST Business Days, Pagination, Export Immunity)
  // -------------------------------------------------------------------------
  await test("8. /api/cron/payout-sla uses stage entry (immune to CSV re-export), IST business days, and paginates past 100", async () => {
    const slaMod = await jiti.import("@/src/modules/payout/payout-sla.service.ts");
    // Pure IST business hours unit proof: Fri 18:00 IST -> Mon 10:00 IST = 16h (excludes Sat + Sun); holiday excluded
    const friEveningIst = new Date("2026-12-04T12:30:00.000Z"); // 2026-12-04 18:00 IST (Friday)
    const monMorningIst = new Date("2026-12-07T04:30:00.000Z"); // 2026-12-07 10:00 IST (Monday)
    assert.equal(slaMod.calculateIstBusinessHoursElapsed(friEveningIst, monMorningIst), 16);
    assert.equal(
      slaMod.calculateIstBusinessHoursElapsed(
        friEveningIst,
        monMorningIst,
        new Set(["2026-12-07"])
      ),
      6
    );

    // Create fresh withdrawal stuck in APPROVED past SLA, then export it (bumping updatedAt) -> SLA STILL breaches!
    const wd3 = await apiCall("/api/wallet/withdrawals", {
      method: "POST",
      cookie: user1.cookieHeader,
      body: { amount: 300, idempotencyKey: `wd_${RUN_TAG}_3` },
    });
    assert.equal(wd3.status, 201);
    const stuckPayoutId = wd3.json.data.id;
    createdPayoutIds.push(stuckPayoutId);

    await apiCall(`/api/admin/payouts/${stuckPayoutId}/verify`, { method: "POST", cookie: adminVerifier.cookieHeader });
    await apiCall(`/api/admin/payouts/${stuckPayoutId}/approve`, { method: "POST", cookie: adminMaker.cookieHeader, body: {} });

    // Backdate createdAt & approvedAt 120h (5 calendar days -> >= 72 IST business hours on any weekday/weekend)
    const slaExpiredIso = new Date(Date.now() - 120 * 3600 * 1000).toISOString();
    await pgClient.query(
      `UPDATE "Payout"
       SET "createdAt" = ($1::timestamptz AT TIME ZONE 'UTC'),
           "approvedAt" = ($1::timestamptz AT TIME ZONE 'UTC')
       WHERE id = $2`,
      [slaExpiredIso, stuckPayoutId]
    );

    // Export CSV -> sets updatedAt = NOW(), must NOT clear SLA breach!
    const expStuck = await apiCall("/api/admin/payouts/export", {
      method: "POST",
      cookie: adminMaker.cookieHeader,
      body: { payoutIds: [stuckPayoutId], notes: "SLA immunity probe" },
    });
    assert.equal(expStuck.status, 200);
    createdExportLogIds.push(expStuck.headers.get("x-export-log-id"));

    const unauth = await apiCall("/api/cron/payout-sla", { method: "POST" });
    assert.equal(unauth.status, 401);

    const sla1 = await apiCall("/api/cron/payout-sla", {
      method: "POST",
      headers: { Authorization: `Bearer ${TEST_CRON_SECRET}` },
    });
    assert.equal(sla1.status, 200);
    assert.ok(sla1.json.data.breachedPayoutIds.includes(stuckPayoutId));
    assert.equal(sla1.json.data.alertedCount, 1);

    // Second run deduplicates via NotificationLog partial unique index
    const sla2 = await apiCall("/api/cron/payout-sla", {
      method: "POST",
      headers: { Authorization: `Bearer ${TEST_CRON_SECRET}` },
    });
    assert.equal(sla2.status, 200);
    assert.equal(sla2.json.data.alertedCount, 0);
    assert.ok(sla2.json.data.alreadyAlertedCount >= 1);

    const slaLogs = (
      await pgClient.query(
        `SELECT status::text FROM "NotificationLog" WHERE type = 'ADMIN_ALERT_PAYOUT_SLA_BREACH' AND "referenceId" = $1`,
        [`payout-sla:${stuckPayoutId}:APPROVED`]
      )
    ).rows;
    assert.equal(slaLogs.length, 1);
    assert.equal(slaLogs[0].status, "SENT");
  });

  // -------------------------------------------------------------------------
  // 9. Strict PII Leakage Audit Outside Authorized CSV Export
  // -------------------------------------------------------------------------
  await test("9. Unmasked PAN and bank account numbers never appear in non-export endpoints or server logs", async () => {
    const adminList = await apiCall("/api/admin/payouts", { cookie: adminMaker.cookieHeader });
    assert.equal(adminList.status, 200);
    assert.ok(!adminList.text.includes(SAMPLE_LEAD_ZERO_ACCOUNT));
    assert.ok(!adminList.text.includes(SAMPLE_PAN));

    const adminDetail = await apiCall(`/api/admin/payouts/${payout1Id}`, { cookie: adminMaker.cookieHeader });
    assert.equal(adminDetail.status, 200);
    assert.ok(!adminDetail.text.includes(SAMPLE_LEAD_ZERO_ACCOUNT));
    assert.ok(!adminDetail.text.includes(SAMPLE_PAN));

    const userList = await apiCall("/api/wallet/withdrawals", { cookie: user1.cookieHeader });
    assert.equal(userList.status, 200);
    assert.ok(!userList.text.includes(SAMPLE_LEAD_ZERO_ACCOUNT));
    assert.ok(!userList.text.includes(SAMPLE_PAN));

    const allLogs = capturedLogs.join("\n");
    assert.ok(!allLogs.includes(SAMPLE_LEAD_ZERO_ACCOUNT), "Bank account leaked in logs");
    assert.ok(!allLogs.includes(SAMPLE_PAN), "PAN leaked in logs");
    assert.ok(!allLogs.includes(TEST_ENC_KEY), "Encryption key leaked in logs");
    assert.ok(!allLogs.includes(TEST_INDEX_KEY), "Blind index HMAC key leaked in logs");
    assert.ok(!allLogs.includes(TEST_CRON_SECRET), "CRON_SECRET leaked in logs");
  });

  // -------------------------------------------------------------------------
  // 10. AUD-09 Fail-Closed Key Enforcement, Key Rotation & Synthetic Backfill Idempotency
  // -------------------------------------------------------------------------
  await test("10. AUD-09 fail-closed keys, v1->v2 rotation, and idempotent SQL backfill without corrupting plaintext upiId", async () => {
    const encMod = await jiti.import("@/src/lib/security/encryption.ts");
    const prevKey = process.env.PAYOUT_ENCRYPTION_KEY;
    const prevIdx = process.env.PAYOUT_INDEX_HMAC_KEY;
    const prevEnv = process.env.NODE_ENV;

    try {
      for (const nodeEnv of ["development", "test", "production"]) {
        process.env.NODE_ENV = nodeEnv;
        delete process.env.PAYOUT_ENCRYPTION_KEY;
        assert.throws(() => encMod.getEncryptionKey(), /mandatory in all environments/);
        delete process.env.PAYOUT_INDEX_HMAC_KEY;
        assert.throws(() => encMod.getBlindIndexKey(), /mandatory in all environments/);
        process.env.PAYOUT_ENCRYPTION_KEY = prevKey;
        process.env.PAYOUT_INDEX_HMAC_KEY = prevIdx;
      }

      // Key rotation v1 -> v2 without atomic cutover
      const v1Cipher = encMod.encryptSensitive("001122334455");
      assert.ok(v1Cipher.startsWith("v1:"));
      const v2Key = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      process.env.PAYOUT_ENCRYPTION_KEY_V2 = v2Key;
      process.env.PAYOUT_ENCRYPTION_ACTIVE_VERSION = "v2";
      const v2Cipher = encMod.encryptSensitive("001122334455");
      assert.ok(v2Cipher.startsWith("v2:"));
      assert.equal(encMod.decryptSensitive(v1Cipher), "001122334455");
      assert.equal(encMod.decryptSensitive(v2Cipher), "001122334455");
    } finally {
      delete process.env.PAYOUT_ENCRYPTION_KEY_V2;
      delete process.env.PAYOUT_ENCRYPTION_ACTIVE_VERSION;
      process.env.PAYOUT_ENCRYPTION_KEY = prevKey;
      process.env.PAYOUT_INDEX_HMAC_KEY = prevIdx;
      process.env.NODE_ENV = prevEnv;
    }

    // Synthetic backfill-idempotency probe (local PGlite mode only so prod data stays untouched)
    if (!USE_PROD_DB) {
      const legacyUserA = await seedActor("legacy-enc-a", "USER", "0.00");
      const legacyUserB = await seedActor("legacy-plain-b", "USER", "0.00");
      const v1FullAcct = encMod.encryptSensitive("009911882277");
      const v1FullPan = encMod.encryptSensitive("ABCPE9988K");
      const v1FullUpi = encMod.encryptSensitive("encrypted@okaxis");
      const stripV1 = (s) => s.replace(/^v1:/, "");
      const legacyAcct3Part = stripV1(v1FullAcct);
      const legacyPan3Part = stripV1(v1FullPan);
      const legacyUpi3Part = stripV1(v1FullUpi);

      await pgClient.query(
        `INSERT INTO "PayoutDetails" (id, "userId", "encryptedAccountNumber", "encryptedPan", "upiId", "payoutMethod", status, "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, 'BANK', 'VERIFIED', NOW(), NOW()),
                ($6, $7, NULL, NULL, $8, 'UPI', 'VERIFIED', NOW(), NOW())`,
        [
          crypto.randomUUID(),
          legacyUserA.id,
          legacyAcct3Part,
          legacyPan3Part,
          legacyUpi3Part,
          crypto.randomUUID(),
          legacyUserB.id,
          "plaintext@okaxis",
        ]
      );

      const backfillSql = `
        UPDATE "PayoutDetails"
        SET "encryptedAccountNumber" = 'v1:' || "encryptedAccountNumber"
        WHERE "encryptedAccountNumber" IS NOT NULL
          AND "encryptedAccountNumber" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';
        UPDATE "PayoutDetails"
        SET "encryptedPan" = 'v1:' || "encryptedPan"
        WHERE "encryptedPan" IS NOT NULL
          AND "encryptedPan" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';
        UPDATE "PayoutDetails"
        SET "upiId" = 'v1:' || "upiId"
        WHERE "upiId" IS NOT NULL
          AND "upiId" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';
      `;

      // Run migration backfill ONCE, then RETRY a SECOND time -> must add exactly ONE v1: prefix
      await pgClient.query(backfillSql);
      await pgClient.query(backfillSql);

      const rowA = (
        await pgClient.query(
          `SELECT "encryptedAccountNumber", "encryptedPan", "upiId" FROM "PayoutDetails" WHERE "userId" = $1`,
          [legacyUserA.id]
        )
      ).rows[0];
      assert.equal(rowA.encryptedAccountNumber, `v1:${legacyAcct3Part}`);
      assert.equal(rowA.encryptedPan, `v1:${legacyPan3Part}`);
      assert.equal(rowA.upiId, `v1:${legacyUpi3Part}`);
      assert.equal(encMod.decryptSensitive(rowA.encryptedAccountNumber), "009911882277");
      assert.equal(encMod.decryptSensitive(rowA.encryptedPan), "ABCPE9988K");
      assert.equal(encMod.decryptSensitive(rowA.upiId), "encrypted@okaxis");

      const rowB = (
        await pgClient.query(`SELECT "upiId" FROM "PayoutDetails" WHERE "userId" = $1`, [legacyUserB.id])
      ).rows[0];
      assert.equal(rowB.upiId, "plaintext@okaxis", "Plaintext upiId must NOT be prefixed with v1:");
    }
  });

  // -------------------------------------------------------------------------
  // 11. AUD-11 Concurrent Hold-Release vs Reversal Race + AUD-04 Pagination >100
  // -------------------------------------------------------------------------
  await test("11. AUD-11 concurrent processEligibleHoldReleases vs executeMultiStageReversal has zero deadlocks & preserves ledger", async () => {
    const holdMod = await jiti.import("@/src/modules/wallet/hold-back.service.ts");
    const cashbackMod = await jiti.import("@/src/modules/cashback/cashback.service.ts");

    for (let i = 0; i < 6; i++) {
      const raceUser = await seedActor(`race-${i}`, "USER", "0.00");
      const cb = await prisma.cashback.create({
        data: {
          userId: raceUser.id,
          amount: "200.00",
          status: "CONFIRMED",
          heldAmount: "200.00",
          heldUntil: new Date(Date.now() - 3600 * 1000),
          holdReleased: false,
          description: `AUD-11 race ${RUN_TAG}-${i}`,
        },
      });
      createdReferenceIds.push(cb.id);
      await pgClient.query(
        `UPDATE "Wallet" SET balance = 200.00, "heldBalance" = 200.00, "availableBalance" = 0.00 WHERE "userId" = $1`,
        [raceUser.id]
      );
      await pgClient.query(
        `INSERT INTO "WalletTransaction" (id, "walletId", "cashbackId", amount, type, category, "idempotencyKey", description, "createdAt")
         VALUES ($1, $2, $3, 200.00, 'CREDIT', 'CASHBACK', $4, 'Seed hold race', NOW())`,
        [crypto.randomUUID(), raceUser.walletId, cb.id, `race-seed-${RUN_TAG}-${i}`]
      );

      // Fire hold-release and full cashback reversal concurrently
      const [relRes, revRes] = await Promise.allSettled([
        holdMod.processEligibleHoldReleases(50),
        cashbackMod.updateCashbackStatus(cb.id, "REVERSED", "Concurrent merchant reversal", {
          eventKey: `rev-race-${RUN_TAG}-${i}`,
        }),
      ]);

      assert.equal(relRes.status, "fulfilled", `Hold release failed unexpectedly: ${relRes.reason}`);
      assert.equal(revRes.status, "fulfilled", `Reversal failed unexpectedly (deadlock?): ${revRes.reason}`);

      const wFinal = (
        await pgClient.query(
          `SELECT balance::text, "availableBalance"::text, "heldBalance"::text, "debtBalance"::text FROM "Wallet" WHERE "userId" = $1`,
          [raceUser.id]
        )
      ).rows[0];
      const cbFinal = (
        await pgClient.query(
          `SELECT status::text, "heldAmount"::text, "holdReleased" FROM "Cashback" WHERE id = $1`,
          [cb.id]
        )
      ).rows[0];

      assert.equal(cbFinal.status, "REVERSED");
      assert.equal(cbFinal.heldAmount, "0.00");
      assert.equal(wFinal.balance, "0.00");
      assert.equal(wFinal.availableBalance, "0.00");
      assert.equal(wFinal.heldBalance, "0.00");
      assert.equal(wFinal.debtBalance, "0.00");
    }

    // Also verify AUD-04 pagination beyond 100 rows in local ephemeral DB
    if (!USE_PROD_DB) {
      const slaMod = await jiti.import("@/src/modules/payout/payout-sla.service.ts");
      const bulkUser = await seedActor("bulk-sla", "USER", "0.00");
      const oldTs = new Date(Date.now() - 140 * 3600 * 1000);
      const insertedBulkIds = [];
      for (let idx = 0; idx < 110; idx++) {
        const pid = crypto.randomUUID();
        insertedBulkIds.push(pid);
        await pgClient.query(
          `INSERT INTO "Payout" (id, "userId", "walletId", amount, status, "payoutMethod", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, 250.00, 'PENDING_VERIFICATION', 'BANK', $4, NOW())`,
          [pid, bulkUser.id, bulkUser.walletId, oldTs]
        );
      }
      const scanRes = await slaMod.checkAndAlertPayoutSlaBreaches();
      const matched = insertedBulkIds.filter((id) => scanRes.breachedPayoutIds.includes(id));
      assert.equal(matched.length, 110, "SLA scan must paginate cleanly past 100-row cap");
    }
  });

  origLog(`\nALL PAYOUT REDESIGN TESTS PASSED (${passed}/${passed}) [mode=${USE_PROD_DB ? "PRODUCTION_SUPABASE" : "LOCAL_PGLITE"}]`);
} finally {
  console.log = origLog;
  console.warn = origWarn;
  console.error = origError;
  if (nextProc) nextProc.kill("SIGTERM");
  if (resendServer) resendServer.close();
  if (supabaseStubServer) supabaseStubServer.close();

  if (USE_PROD_DB && pgClient) {
    // FK-safety check: ensure zero non-tagged rows reference our tagged records
    const fkCheck = await pgClient.query(
      `SELECT
         (SELECT count(*)::int FROM "WalletTransaction" WHERE "payoutId" = ANY($1::text[]) AND "walletId" NOT IN (SELECT id FROM "Wallet" WHERE "userId" = ANY($2::text[]))) AS foreign_tx,
         (SELECT count(*)::int FROM "Payout" WHERE "userId" != ALL($2::text[]) AND ("verifiedByAdminId" = ANY($2::text[]) OR "approvedByAdminId" = ANY($2::text[]) OR "confirmedByAdminId" = ANY($2::text[]) OR "exportedByAdminId" = ANY($2::text[]))) AS foreign_payouts`,
      [createdPayoutIds, createdUserIds]
    );
    assert.deepEqual(fkCheck.rows[0], { foreign_tx: 0, foreign_payouts: 0 });

    await pgClient.query("BEGIN");
    try {
      const slaRefs = createdPayoutIds.flatMap((pid) => [
        `payout-sla:${pid}:PENDING_VERIFICATION`,
        `payout-sla:${pid}:UNDER_VERIFICATION`,
        `payout-sla:${pid}:VERIFIED`,
        `payout-sla:${pid}:APPROVED`,
        `payout-sla:${pid}:PENDING`,
        `payout-sla:${pid}:PROCESSING`,
      ]);
      await pgClient.query(
        `DELETE FROM "NotificationLog"
         WHERE "userId" = ANY($1::text[])
            OR "referenceId" = ANY($2::text[])
            OR "referenceId" = ANY($3::text[])
            OR "referenceId" = ANY($4::text[])
            OR recipient LIKE $5`,
        [createdUserIds, createdPayoutIds, slaRefs, createdReferenceIds, `%${RUN_TAG}%`]
      );
      await pgClient.query(
        `DELETE FROM "PayoutExportLog" WHERE id = ANY($1::text[]) OR "exportedByAdminId" = ANY($2::text[])`,
        [createdExportLogIds.filter(Boolean), createdUserIds]
      );
      await pgClient.query(
        `DELETE FROM "WalletTransaction" WHERE "walletId" IN (SELECT id FROM "Wallet" WHERE "userId" = ANY($1::text[]))`,
        [createdUserIds]
      );
      await pgClient.query(`DELETE FROM "Payout" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "Cashback" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "PayoutDetails" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "Wallet" WHERE "userId" = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query(`DELETE FROM "User" WHERE id = ANY($1::text[])`, [createdUserIds]);
      await pgClient.query("COMMIT");
    } catch (cleanupErr) {
      await pgClient.query("ROLLBACK");
      throw cleanupErr;
    }

    const zeroVerify = await pgClient.query(
      `SELECT
         (SELECT count(*)::int FROM "User" WHERE id = ANY($1::text[])) AS users,
         (SELECT count(*)::int FROM "Payout" WHERE id = ANY($2::text[])) AS payouts,
         (SELECT count(*)::int FROM "PayoutDetails" WHERE "userId" = ANY($1::text[])) AS details,
         (SELECT count(*)::int FROM "PayoutExportLog" WHERE id = ANY($3::text[])) AS export_logs`,
      [createdUserIds, createdPayoutIds, createdExportLogIds.filter(Boolean)]
    );
    origLog("Post-test tagged cleanup zero verification:", zeroVerify.rows[0]);
    assert.deepEqual(zeroVerify.rows[0], { users: 0, payouts: 0, details: 0, export_logs: 0 });
  }

  if (prisma) await prisma.$disconnect().catch(() => {});
  if (pgClient) await pgClient.end().catch(() => {});
  if (pgliteProc) pgliteProc.kill("SIGTERM");
}
