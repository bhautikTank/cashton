/**
 * Conversion Validation & Multi-Adapter Integration Test Suite
 * Verifies strict HTTP 400 validation across GENERIC, ADMITAD, and CUELINKS adapters,
 * fail-closed auth (401), kill-switch (503), idempotency (200), and genuine 500 isolation.
 */
import assert from "node:assert";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { GenericAdapter } from "../src/modules/conversions/adapters/generic.adapter.ts";
import { AdmitadAdapter } from "../src/modules/conversions/adapters/admitad.adapter.ts";
import { CuelinksAdapter } from "../src/modules/conversions/adapters/cuelinks.adapter.ts";
import { ingestNormalizedConversion } from "../src/modules/conversions/conversion.service.ts";
import { ConversionServiceError } from "../src/modules/conversions/errors.ts";

const require = createRequire(import.meta.url);
const { PrismaPg } = require("@prisma/adapter-pg");

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3005";
const DB_URL =
  process.env.TEST_STAGING_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5433/cashton_test";

const RUN_ID = `conv-val-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
const adapterPg = new PrismaPg({ connectionString: DB_URL });
const prisma = new PrismaClient({ adapter: adapterPg });

function signHmac(rawBody, secret) {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

async function postWebhook(provider, bodyStr, headers = {}, query = "") {
  const res = await fetch(`${BASE_URL}/api/webhooks/${provider}${query}`, {
    method: "POST",
    headers,
    body: bodyStr,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, text, json };
}

async function main() {
  console.log("=== CONVERSION VALIDATION & ADAPTER REGRESSION SUITE ===");
  const genSecret = process.env.GENERIC_WEBHOOK_SECRET;
  const admSecret = process.env.ADMITAD_WEBHOOK_SECRET || process.env.ADMITAD_POSTBACK_SECRET;
  const cueSecret = process.env.CUELINKS_WEBHOOK_SECRET || process.env.CUELINKS_POSTBACK_SECRET;

  assert.ok(genSecret, "GENERIC_WEBHOOK_SECRET must be set for test");
  assert.ok(admSecret, "ADMITAD_WEBHOOK_SECRET must be set for test");
  assert.ok(cueSecret, "CUELINKS_WEBHOOK_SECRET must be set for test");

  const results = [];
  async function runCase(name, expected, fn) {
    try {
      const actual = await fn();
      results.push({ name, expected, actual, result: "PASS" });
      console.log(`  ✓ PASS: ${name} (${actual})`);
    } catch (err) {
      results.push({ name, expected, actual: err.message, result: "FAIL" });
      console.error(`  ✗ FAIL: ${name} -> ${err.message}`);
      throw err;
    }
  }

  try {
    // -------------------------------------------------------------------------
    // 1. Adapter unit-level consistency checks (Generic, Admitad, Cuelinks)
    // -------------------------------------------------------------------------
    const generic = new GenericAdapter();
    const admitad = new AdmitadAdapter();
    const cuelinks = new CuelinksAdapter();

    for (const [label, adp, goodStatus] of [
      ["Generic", generic, "pending"],
      ["Admitad", admitad, "pending"],
      ["Cuelinks", cuelinks, "pending"],
    ]) {
      assert.throws(
        () => adp.parsePayload(JSON.stringify({ status: goodStatus })),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: missing externalTransactionId must throw 400 ConversionServiceError`
      );
      assert.throws(
        () =>
          adp.parsePayload(
            JSON.stringify({
              externalTransactionId: "   ",
              action_id: "   ",
              transaction_id: "   ",
              status: goodStatus,
            })
          ),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: empty externalTransactionId must throw 400`
      );
      assert.throws(
        () =>
          adp.parsePayload(
            JSON.stringify({
              externalTransactionId: 12345,
              action_id: { nested: true },
              transaction_id: ["arr"],
              status: goodStatus,
            })
          ),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: invalid externalTransactionId type must throw 400`
      );
      assert.throws(
        () => adp.parsePayload(JSON.stringify({ externalTransactionId: "t1", action_id: "t1", transaction_id: "t1" })),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: missing status must throw 400`
      );
      assert.throws(
        () => adp.parsePayload("{bad-json"),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: malformed JSON must throw 400`
      );
      assert.throws(
        () =>
          adp.parsePayload(
            JSON.stringify({
              externalTransactionId: "t1",
              action_id: "t1",
              transaction_id: "t1",
              orderAmount: "NaN",
              order_sum: "abc",
              sale_amount: -5,
              status: goodStatus,
            })
          ),
        (e) => e instanceof ConversionServiceError && e.statusCode === 400,
        `${label}: invalid amount must throw 400`
      );
    }

    // -------------------------------------------------------------------------
    // 2. Live HTTP webhook checks against app routes
    // -------------------------------------------------------------------------
    await runCase("1. Missing externalTransactionId (Generic HTTP)", "400", async () => {
      const body = JSON.stringify({ status: "pending", orderAmount: "100.00" });
      const res = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": signHmac(body, genSecret),
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.json?.code, "MISSING_EXTERNAL_TRANSACTION_ID");
      return String(res.status);
    });

    await runCase("2. Empty externalTransactionId (Generic HTTP)", "400", async () => {
      const body = JSON.stringify({ externalTransactionId: "   ", status: "pending", orderAmount: "100.00" });
      const res = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": signHmac(body, genSecret),
      });
      assert.strictEqual(res.status, 400);
      return String(res.status);
    });

    await runCase("3. Invalid externalTransactionId type (object / number)", "400", async () => {
      for (const badId of [12345, { id: "x" }, ["x"], true]) {
        const body = JSON.stringify({ externalTransactionId: badId, status: "pending" });
        const res = await postWebhook("generic", body, {
          "Content-Type": "application/json",
          "x-generic-signature": signHmac(body, genSecret),
        });
        assert.strictEqual(res.status, 400, `Expected 400 for ${JSON.stringify(badId)}, got ${res.status}`);
      }
      return "400";
    });

    await runCase("4. Missing other required fields (missing status)", "400", async () => {
      const body = JSON.stringify({ externalTransactionId: `${RUN_ID}-nostatus`, orderAmount: "200.00" });
      const res = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": signHmac(body, genSecret),
      });
      assert.strictEqual(res.status, 400);
      return String(res.status);
    });

    await runCase("5. Invalid monetary amount & currency", "400", async () => {
      for (const bad of [
        { externalTransactionId: `${RUN_ID}-amt1`, status: "pending", orderAmount: "not-a-number" },
        { externalTransactionId: `${RUN_ID}-amt2`, status: "pending", orderAmount: "-10.00" },
        { externalTransactionId: `${RUN_ID}-amt3`, status: "pending", commissionAmount: {} },
        { externalTransactionId: `${RUN_ID}-cur1`, status: "pending", orderAmount: "10.00", currency: "INVALID" },
      ]) {
        const body = JSON.stringify(bad);
        const res = await postWebhook("generic", body, {
          "Content-Type": "application/json",
          "x-generic-signature": signHmac(body, genSecret),
        });
        assert.strictEqual(res.status, 400, `Expected 400 for ${body}, got ${res.status}`);
      }
      return "400";
    });

    await runCase("6. Malformed JSON & non-object JSON payload", "400", async () => {
      for (const raw of ["{broken-json", "[]", "\"plain-string\""]) {
        const res = await postWebhook("generic", raw, {
          "Content-Type": "application/json",
          "x-generic-signature": signHmac(raw, genSecret),
        });
        assert.strictEqual(res.status, 400, `Expected 400 for ${raw}, got ${res.status}`);
      }
      return "400";
    });

    await runCase("7. Invalid signature across adapters", "401", async () => {
      const body = JSON.stringify({ externalTransactionId: `${RUN_ID}-bad-sig`, status: "pending" });
      const resGen = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": "0000deadbeef",
      });
      assert.strictEqual(resGen.status, 401);

      const resAdm = await postWebhook("admitad", "", {}, `?secret=wrong&action_id=${RUN_ID}-a1&status=pending`);
      assert.strictEqual(resAdm.status, 401);

      const resCue = await postWebhook("cuelinks", "", {}, `?secret=wrong&transaction_id=${RUN_ID}-c1&status=pending`);
      assert.strictEqual(resCue.status, 401);
      return "401";
    });

    await runCase("8-9. Valid Generic conversion + Duplicate idempotency", "201 -> 200", async () => {
      const body = JSON.stringify({
        externalTransactionId: `${RUN_ID}-gen-ok`,
        orderAmount: "1000.00",
        commissionAmount: "50.00",
        status: "pending",
      });
      const sig = signHmac(body, genSecret);
      const r1 = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": sig,
      });
      assert.strictEqual(r1.status, 201);
      assert.strictEqual(r1.json?.isDuplicate, false);

      const r2 = await postWebhook("generic", body, {
        "Content-Type": "application/json",
        "x-generic-signature": sig,
      });
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r2.json?.isDuplicate, true);
      return `${r1.status} -> ${r2.status}`;
    });

    await runCase("10. Valid Admitad query/form conversion + malformed Admitad 400", "201 + 400", async () => {
      const badAdm = await postWebhook("admitad", "not-form-or-json", {}, `?secret=${encodeURIComponent(admSecret)}`);
      assert.strictEqual(badAdm.status, 400);

      const okAdm = await postWebhook(
        "admitad",
        "",
        {},
        `?secret=${encodeURIComponent(admSecret)}&action_id=${RUN_ID}-adm-ok&order_sum=500.00&payment_sum=25.00&status=pending`
      );
      assert.strictEqual(okAdm.status, 201);
      return `${okAdm.status} + ${badAdm.status}`;
    });

    await runCase("11. Valid Cuelinks form-urlencoded conversion + malformed Cuelinks 400", "201 + 400", async () => {
      const badCue = await postWebhook("cuelinks", JSON.stringify({ status: "pending" }), {}, `?secret=${encodeURIComponent(cueSecret)}`);
      assert.strictEqual(badCue.status, 400);

      const okCue = await postWebhook(
        "cuelinks",
        `transaction_id=${RUN_ID}-cue-ok&sale_amount=800.00&user_commission=40.00&status=pending`,
        { "Content-Type": "application/x-www-form-urlencoded" },
        `?secret=${encodeURIComponent(cueSecret)}`
      );
      assert.strictEqual(okCue.status, 201);
      return `${okCue.status} + ${badCue.status}`;
    });

    await runCase("12. Unexpected internal exception is not masked as 400 (maps to 500)", "non-ConversionServiceError -> 500", async () => {
      let caught = null;
      try {
        await ingestNormalizedConversion({
          provider: "INTERNAL_BROKEN_ENUM",
          externalTransactionId: `${RUN_ID}-internal-err`,
          clickId: null,
          orderAmount: "100.00",
          commissionAmount: "10.00",
          currency: "INR",
          status: "PENDING",
          rawPayload: {},
        });
      } catch (err) {
        caught = err;
      }
      assert.ok(caught instanceof Error, "Expected internal DB/Prisma error to be thrown");
      assert.ok(!(caught instanceof ConversionServiceError), "Internal DB error must NOT be wrapped into 400 ConversionServiceError");
      return `non-ConversionServiceError (${caught.name} -> HTTP 500 path)`;
    });

    await runCase("13. Disabled provider returns 503 via live route handler", "503", async () => {
      const child = spawn("npx", ["next", "start", "-p", "3006"], {
        env: {
          ...process.env,
          DATABASE_URL: DB_URL,
          CONVERSION_INGESTION_ENABLED_PROVIDERS: "GENERIC",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      try {
        const ready = await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("Timed out waiting for port 3006")), 15000);
          const onData = (chunk) => {
            if (chunk.toString().includes("Ready")) {
              clearTimeout(timeout);
              resolve(true);
            }
          };
          child.stdout.on("data", onData);
          child.stderr.on("data", onData);
          child.on("exit", (code) => {
            clearTimeout(timeout);
            reject(new Error(`Server exited early with code ${code}`));
          });
        });
        assert.ok(ready);
        const res = await fetch("http://localhost:3006/api/webhooks/admitad", {
          method: "POST",
          body: "{}",
        });
        assert.strictEqual(res.status, 503);
        const json = await res.json();
        assert.strictEqual(json.code, "PROVIDER_DISABLED");
        return `${res.status} (${json.code})`;
      } finally {
        child.kill("SIGTERM");
      }
    });

    console.table(results);
    console.log("ALL CONVERSION VALIDATION & ADAPTER TESTS PASSED.");
  } finally {
    await prisma.conversion.deleteMany({
      where: { externalTransactionId: { startsWith: RUN_ID } },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("CONVERSION VALIDATION SUITE FAILED:", err);
  process.exit(1);
});
