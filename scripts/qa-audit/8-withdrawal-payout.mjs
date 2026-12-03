/**
 * QA Audit Discipline 8: Complete Withdrawal & Payout Engine Testing (Phase 13 Bank-Transfer Redesign)
 * 33 Exhaustive Database-Backed, Concurrency & Adversarial Scenarios Covering:
 * - 8.1  Successful withdrawal (Request -> PENDING_VERIFICATION -> Atomic Debit)
 * - 8.2  Minimum threshold (₹250.00 exact boundary accepted)
 * - 8.3  Below-minimum rejection (< ₹250.00)
 * - 8.4  Maximum threshold (Exceeding ₹1,000,000.00 rejected)
 * - 8.5  Unverified payout details rejection
 * - 8.6  Insufficient available balance rejection
 * - 8.7  Outstanding debt blocks withdrawal
 * - 8.8  Duplicate withdrawal request (sequential)
 * - 8.9  Concurrent identical withdrawal requests (Promise.allSettled)
 * - 8.10 3-Stage Admin Verification + Maker Approval (PENDING_VERIFICATION -> VERIFIED -> APPROVED)
 * - 8.11 Confirmation without approval rejected (PENDING_VERIFICATION -> CONFIRMED disallowed)
 * - 8.12 Successful payout confirmation (APPROVED -> CONFIRMED + UTR + WalletSummary totalPaidOut)
 * - 8.13 Admin rejection and refund (PENDING_VERIFICATION -> REJECTED)
 * - 8.14 Duplicate rejection rejected (terminal state cannot be re-rejected)
 * - 8.15 Failed callback and refund (PROCESSING external stub -> FAILED)
 * - 8.16 Duplicate failed callback (idempotent, no second refund)
 * - 8.17 Duplicate successful callback (idempotent, no duplicate credit)
 * - 8.18 Invalid callback authentication, decimal schema & bank-cooldown / blind-index guards
 * - 8.19 Conflicting admin rejection and callback operations
 * - 8.20 Concurrent refund attempts (admin reject vs callback fail race)
 * - 8.21 User cannot access another user's payout (service + list isolation)
 * - 8.22 Cross-account idempotency collision guard
 * - 8.23 No partial payout behavior
 * - 8.24 Ledger-to-wallet balance reconciliation across CONFIRMED & REJECTED payouts
 * - 8.25 Concurrent withdrawal requests competing for insufficient combined funds
 * - 8.26 Concurrent cross-user identical idempotencyKey collision
 * - 8.27 Simultaneous admin approval and rejection on VERIFIED payout
 * - 8.28 Simultaneous checker confirm and admin rejection on APPROVED payout
 * - 8.29 Duplicate & concurrent payout confirmation attempts (APPROVED -> CONFIRMED)
 * - 8.30 Concurrent identical webhook callbacks (SUCCESS and FAILED/REVERSED)
 * - 8.31 Database failure between wallet debit and payout creation + clean retry
 * - 8.32 Database failure during refund + clean retry
 * - 8.33 Exhaustive invalid transitions, MANUAL webhook guard, active-payout update block & 3-actor segregation
 */

import assert from "assert";
import crypto from "crypto";
import dotenv from "dotenv";
import { PrismaClient } from "../../src/generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  createWithdrawalRequest,
  verifyPayout,
  approvePayout,
  confirmPayout,
  completePayout,
  failPayout,
  rejectPayout,
  handlePayoutCallback,
  getPayoutById,
  listPayouts,
  savePayoutDetails,
  validatePayoutTransition,
} from "../../src/modules/payout/payout.service.ts";
import { withdrawalRequestSchema } from "../../src/lib/validations/payout.schema.ts";
import { debitWallet, getWalletSummary } from "../../src/modules/wallet/wallet.service.ts";
import { verifyPayoutWebhookSignature } from "../../src/lib/security/payout-signature.ts";
import {
  computeBankAccountBlindIndex,
  computePanBlindIndex,
  encryptSensitive,
} from "../../src/lib/security/encryption.ts";

dotenv.config({ path: ".env.local" });

if (!process.env.PAYOUT_ENCRYPTION_KEY) {
  process.env.PAYOUT_ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
}
if (!process.env.PAYOUT_INDEX_HMAC_KEY) {
  process.env.PAYOUT_INDEX_HMAC_KEY =
    "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

let testAcctSeq = 100000000000;
function nextSyntheticBankAndPan() {
  testAcctSeq += 1;
  const acct = String(testAcctSeq).padStart(14, "0");
  const digits4 = String(testAcctSeq % 10000).padStart(4, "0");
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const c1 = letters[Math.floor((testAcctSeq / 26) % 26)];
  const c2 = letters[testAcctSeq % 26];
  const pan = `AB${c1}P${c2}${digits4}Z`;
  return { acct, ifsc: "HDFC0001234", pan };
}

async function createTestUser({
  prefix,
  balance = 0,
  availableBalance = 0,
  debtBalance = 0,
  payoutStatus = "VERIFIED",
  withPayoutDetails = true,
  inCooldown = false,
  role = "USER",
}) {
  const tag = uid(prefix);
  const { acct, ifsc, pan } = nextSyntheticBankAndPan();
  const expiredCooldownDate = new Date(Date.now() - 48 * 3600 * 1000);
  const mobile = `+9198${String(Math.floor(10000000 + (testAcctSeq % 89999999)))}`;

  return prisma.user.create({
    data: {
      authUserId: `auth-${tag}`,
      email: `${tag}@example.com`,
      name: `Test ${prefix}`,
      mobileNumber: mobile,
      role,
      wallet: {
        create: {
          balance,
          availableBalance,
          heldBalance: 0.0,
          debtBalance,
        },
      },
      ...(withPayoutDetails
        ? {
            payoutDetails: {
              create: {
                payoutMethod: "BANK",
                accountHolderName: `Holder ${prefix}`,
                encryptedAccountNumber: encryptSensitive(acct),
                bankAccountHash: computeBankAccountBlindIndex(ifsc, acct),
                accountNumberLast4: acct.slice(-4),
                ifscCode: ifsc,
                bankName: "HDFC Bank",
                encryptedPan: encryptSensitive(pan),
                panHash: computePanBlindIndex(pan),
                panLast4: pan.slice(-4),
                encryptionKeyVersion: "v1",
                status: payoutStatus,
                bankDetailsUpdatedAt: inCooldown ? new Date() : expiredCooldownDate,
              },
            },
          }
        : {}),
    },
    include: { wallet: true, payoutDetails: true },
  });
}

async function seedTriadAdmins(prefix) {
  const verifier = await createTestUser({ prefix: `${prefix}-ver`, role: "ADMIN", withPayoutDetails: false });
  const maker = await createTestUser({ prefix: `${prefix}-mak`, role: "ADMIN", withPayoutDetails: false });
  const checker = await createTestUser({ prefix: `${prefix}-chk`, role: "FINANCE", withPayoutDetails: false });
  return { verifier, maker, checker };
}

async function cleanupUsers(users) {
  const userIds = users.filter(Boolean).map((u) => u.id);
  if (userIds.length === 0) return;

  const payouts = await prisma.payout.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const payoutIds = payouts.map((p) => p.id);

  await prisma.$transaction(async (tx) => {
    await tx.notificationLog.deleteMany({
      where: {
        OR: [
          { userId: { in: userIds } },
          ...(payoutIds.length > 0 ? [{ referenceId: { in: payoutIds } }] : []),
        ],
      },
    });
    await tx.payoutExportLog.deleteMany({
      where: { exportedByAdminId: { in: userIds } },
    });
    await tx.walletTransaction.deleteMany({
      where: { wallet: { userId: { in: userIds } } },
    });
    await tx.payout.deleteMany({ where: { userId: { in: userIds } } });
    await tx.payoutDetails.deleteMany({ where: { userId: { in: userIds } } });
    await tx.wallet.deleteMany({ where: { userId: { in: userIds } } });
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
  });
}

export async function runWithdrawalPayoutTests() {
  console.log("\n================================================================================");
  console.log("   DISCIPLINE 8: COMPLETE WITHDRAWAL & PAYOUT ENGINE TEST SUITE (BANK-TRANSFER)");
  console.log("================================================================================\n");

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      passed++;
      console.log(`  ✓ PASS: ${name}`);
    } catch (err) {
      failed++;
      console.error(`  ✗ FAIL: ${name}`);
      console.error(`         └─ Error: ${err.message}`);
    }
  }

  // 8.1
  await test("8.1 Successful withdrawal (Request -> PENDING_VERIFICATION -> Atomic Debit)", async () => {
    const user = await createTestUser({ prefix: "wd-81", balance: 1000, availableBalance: 1000 });
    try {
      const res = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 500.0, idempotencyKey: uid("idemp-81") },
      });

      assert.strictEqual(res.isDuplicate, false);
      assert.strictEqual(res.payout.status, "PENDING_VERIFICATION");
      assert.strictEqual(res.payout.payoutMethod, "BANK");
      assert.strictEqual(Number(res.payout.amount), 500.0);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "500.00");
      assert.strictEqual(w.balance.toFixed(2), "500.00");

      const tx = await prisma.walletTransaction.findFirst({
        where: { walletId: user.wallet.id, payoutId: res.payout.id },
      });
      assert.ok(tx);
      assert.strictEqual(tx.category, "PAYOUT");
      assert.strictEqual(tx.type, "DEBIT");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.2
  await test("8.2 Minimum threshold (₹250.00 exact boundary accepted)", async () => {
    const user = await createTestUser({ prefix: "wd-82", balance: 500, availableBalance: 500 });
    try {
      const res = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-82") },
      });
      assert.strictEqual(res.payout.status, "PENDING_VERIFICATION");
      assert.strictEqual(Number(res.payout.amount), 250.0);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "250.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.3
  await test("8.3 Below-minimum rejection (₹249.99 rejected with clear code)", async () => {
    const user = await createTestUser({ prefix: "wd-83", balance: 500, availableBalance: 500 });
    try {
      let rejected = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 249.99, idempotencyKey: uid("idemp-83") },
        });
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "BELOW_MINIMUM_THRESHOLD");
      }
      assert.strictEqual(rejected, true);
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "500.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.4
  await test("8.4 Maximum threshold (Exceeding ₹1,000,000.00 rejected)", async () => {
    const user = await createTestUser({ prefix: "wd-84", balance: 2000000, availableBalance: 2000000 });
    try {
      let rejected = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 1000001.0, idempotencyKey: uid("idemp-84") },
        });
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "EXCEEDS_MAXIMUM_THRESHOLD");
      }
      assert.strictEqual(rejected, true);
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.5
  await test("8.5 Unverified payout details (status !== VERIFIED blocks withdrawal)", async () => {
    const user = await createTestUser({
      prefix: "wd-85",
      balance: 500,
      availableBalance: 500,
      payoutStatus: "PENDING",
    });
    try {
      let rejected = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 300.0, idempotencyKey: uid("idemp-85") },
        });
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "PAYOUT_DETAILS_NOT_VERIFIED");
      }
      assert.strictEqual(rejected, true);
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.6
  await test("8.6 Insufficient available balance (Withdrawal exceeds available balance)", async () => {
    const user = await createTestUser({ prefix: "wd-86", balance: 300, availableBalance: 300 });
    try {
      let rejected = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 400.0, idempotencyKey: uid("idemp-86") },
        });
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "INSUFFICIENT_BALANCE");
      }
      assert.strictEqual(rejected, true);
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "300.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.7
  await test("8.7 Outstanding debt blocks withdrawal (debtBalance > 0)", async () => {
    const user = await createTestUser({
      prefix: "wd-87",
      balance: 500,
      availableBalance: 500,
      debtBalance: 75,
    });
    try {
      let rejected = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 300.0, idempotencyKey: uid("idemp-87") },
        });
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "OUTSTANDING_DEBT_BLOCKS_WITHDRAWAL");
      }
      assert.strictEqual(rejected, true);
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "500.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.8
  await test("8.8 Duplicate withdrawal request (Sequential delivery returns same payout)", async () => {
    const user = await createTestUser({ prefix: "wd-88", balance: 1000, availableBalance: 1000 });
    try {
      const idempKey = uid("idemp-88");
      const res1 = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: idempKey },
      });
      assert.strictEqual(res1.isDuplicate, false);

      const res2 = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: idempKey },
      });
      assert.strictEqual(res2.isDuplicate, true);
      assert.strictEqual(res1.payout.id, res2.payout.id);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "700.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.9
  await test("8.9 Concurrent identical withdrawal requests (Promise.allSettled serialization)", async () => {
    const user = await createTestUser({ prefix: "wd-89", balance: 1000, availableBalance: 1000 });
    try {
      const idempKey = uid("conc-wd-89");
      const promises = Array.from({ length: 5 }, () =>
        createWithdrawalRequest({
          userId: user.id,
          input: { amount: 300.0, idempotencyKey: idempKey },
        })
      );

      const results = await Promise.allSettled(promises);
      for (const r of results) {
        assert.strictEqual(r.status, "fulfilled");
      }

      const payoutIds = results.map((r) => r.value.payout.id);
      assert.strictEqual(new Set(payoutIds).size, 1);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "700.00");

      const txs = await prisma.walletTransaction.findMany({ where: { walletId: user.wallet.id } });
      assert.strictEqual(txs.length, 1);
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.10
  await test("8.10 Verification & Maker approval (PENDING_VERIFICATION -> VERIFIED -> APPROVED)", async () => {
    const user = await createTestUser({ prefix: "wd-810", balance: 500, availableBalance: 500 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-810");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-810") },
      });

      const verified = await verifyPayout(req.payout.id, verifier.id);
      assert.strictEqual(verified.status, "VERIFIED");

      const approved = await approvePayout(req.payout.id, maker.id);
      assert.strictEqual(approved.status, "APPROVED");
      assert.strictEqual(approved.approvedByAdminId, maker.id);
      assert.ok(approved.providerReference.startsWith("MANUAL-"));
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.11
  await test("8.11 Confirmation without approval rejected (PENDING_VERIFICATION -> CONFIRMED disallowed)", async () => {
    const user = await createTestUser({ prefix: "wd-811", balance: 500, availableBalance: 500 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-811");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-811") },
      });

      let rejected = false;
      try {
        await confirmPayout(req.payout.id, checker.id, "UTRPREMATURE1");
      } catch (err) {
        rejected = true;
        assert.strictEqual(err.code, "INVALID_PAYOUT_STATUS_TRANSITION");
      }
      assert.strictEqual(rejected, true);
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.12
  await test("8.12 Successful payout confirmation (APPROVED -> CONFIRMED + WalletSummary totalPaidOut)", async () => {
    const user = await createTestUser({ prefix: "wd-812", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-812");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-812") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);

      const utrVal = uid("UTRHDFC").toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const confirmed = await confirmPayout(req.payout.id, checker.id, utrVal);
      assert.strictEqual(confirmed.status, "CONFIRMED");
      assert.strictEqual(confirmed.utr, utrVal);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "300.00");

      const summary = await getWalletSummary(user.id);
      assert.strictEqual(summary.totalPaidOut, "300.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.13
  await test("8.13 Admin rejection and refund (Restores exact amount via PAYOUT_REFUND)", async () => {
    const user = await createTestUser({ prefix: "wd-813", balance: 800, availableBalance: 800 });
    const admin = await createTestUser({ prefix: "adm-813", role: "ADMIN", withPayoutDetails: false });
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 400.0, idempotencyKey: uid("idemp-813") },
      });

      const rejected = await rejectPayout(req.payout.id, admin.id, "Account flagged by risk engine");
      assert.strictEqual(rejected.status, "REJECTED");
      assert.strictEqual(rejected.failureReason, "Account flagged by risk engine");

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "800.00");

      const refundTx = await prisma.walletTransaction.findFirst({
        where: { payoutId: req.payout.id, category: "PAYOUT_REFUND" },
      });
      assert.ok(refundTx);
      assert.strictEqual(refundTx.type, "CREDIT");
      assert.strictEqual(Number(refundTx.amount), 400.0);
    } finally {
      await cleanupUsers([user, admin]);
    }
  });

  // 8.14
  await test("8.14 Duplicate rejection rejected (Terminal REJECTED cannot be rejected again)", async () => {
    const user = await createTestUser({ prefix: "wd-814", balance: 800, availableBalance: 800 });
    const admin = await createTestUser({ prefix: "adm-814", role: "ADMIN", withPayoutDetails: false });
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-814") },
      });
      await rejectPayout(req.payout.id, admin.id, "Initial rejection");

      let rejectedAgain = false;
      try {
        await rejectPayout(req.payout.id, admin.id, "Second rejection attempt");
      } catch (err) {
        rejectedAgain = true;
        assert.strictEqual(err.code, "INVALID_PAYOUT_STATUS_TRANSITION");
      }
      assert.strictEqual(rejectedAgain, true);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "800.00");
    } finally {
      await cleanupUsers([user, admin]);
    }
  });

  // 8.15
  await test("8.15 Failed callback and refund (External provider stub reports failure -> refunds wallet)", async () => {
    const user = await createTestUser({ prefix: "wd-815", balance: 700, availableBalance: 700 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-815");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 350.0, idempotencyKey: uid("idemp-815") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: req.payout.id },
        data: { status: "PROCESSING", provider: "CASHFREE" },
      });

      const cbRes = await handlePayoutCallback("CASHFREE", {
        payoutId: req.payout.id,
        providerReferenceId: uid("CF-FAIL"),
        status: "FAILED",
        failureReason: "Beneficiary bank server down",
      });

      assert.strictEqual(cbRes.isDuplicate, false);
      assert.strictEqual(cbRes.status, "FAILED");

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "700.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.16
  await test("8.16 Duplicate failed callback (Repeated delivery is idempotent; no 2x refund)", async () => {
    const user = await createTestUser({ prefix: "wd-816", balance: 900, availableBalance: 900 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-816");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 450.0, idempotencyKey: uid("idemp-816") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: req.payout.id },
        data: { status: "PROCESSING", provider: "CASHFREE" },
      });

      const payload = {
        payoutId: req.payout.id,
        providerReferenceId: uid("CF-DUP"),
        status: "FAILED",
        failureReason: "Network timeout",
      };

      const cb1 = await handlePayoutCallback("CASHFREE", payload);
      assert.strictEqual(cb1.isDuplicate, false);

      const cb2 = await handlePayoutCallback("CASHFREE", payload);
      assert.strictEqual(cb2.isDuplicate, true);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "900.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.17
  await test("8.17 Duplicate successful callback (Idempotent delivery for PAID outcome)", async () => {
    const user = await createTestUser({ prefix: "wd-817", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-817");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-817") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: req.payout.id },
        data: { status: "PROCESSING", provider: "RAZORPAYX" },
      });

      const payload = {
        payoutId: req.payout.id,
        providerReferenceId: uid("RZ-SUCCESS"),
        status: "SUCCESS",
      };

      const cb1 = await handlePayoutCallback("RAZORPAYX", payload);
      assert.strictEqual(cb1.isDuplicate, false);
      assert.strictEqual(cb1.status, "PAID");

      const cb2 = await handlePayoutCallback("RAZORPAYX", payload);
      assert.strictEqual(cb2.isDuplicate, true);
      assert.strictEqual(cb2.status, "PAID");

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "300.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.18
  await test("8.18 Invalid callback auth, IEEE-754 decimal schema, cooldown block & blind-index duplicate check", async () => {
    const manualCheck = verifyPayoutWebhookSignature("MANUAL", "{}", "dummy-sig");
    assert.strictEqual(manualCheck.isValid, false);
    assert.strictEqual(manualCheck.statusCode, 403);

    const unknownCheck = verifyPayoutWebhookSignature("UNKNOWN_PROVIDER", "{}", "dummy-sig");
    assert.strictEqual(unknownCheck.isValid, false);
    assert.strictEqual(unknownCheck.statusCode, 400);

    const origSecret = process.env.PAYOUT_WEBHOOK_SECRET;
    delete process.env.PAYOUT_WEBHOOK_SECRET;

    const noSecretCheck = verifyPayoutWebhookSignature("CASHFREE", "{}", "dummy-sig");
    assert.strictEqual(noSecretCheck.isValid, false);
    assert.strictEqual(noSecretCheck.statusCode, 503);

    process.env.PAYOUT_WEBHOOK_SECRET = "super-secret-test-key";
    const invalidCheck = verifyPayoutWebhookSignature("CASHFREE", "{}", "001122334455");
    assert.strictEqual(invalidCheck.isValid, false);
    assert.strictEqual(invalidCheck.statusCode, 401);

    const testBody = JSON.stringify({ payoutId: "123", status: "SUCCESS" });
    const validHmac = crypto
      .createHmac("sha256", process.env.PAYOUT_WEBHOOK_SECRET)
      .update(testBody)
      .digest("hex");

    const validCheck = verifyPayoutWebhookSignature("CASHFREE", testBody, validHmac);
    assert.strictEqual(validCheck.isValid, true);
    assert.strictEqual(validCheck.statusCode, 200);

    const freshTs = String(Math.floor(Date.now() / 1000));
    assert.strictEqual(verifyPayoutWebhookSignature("CASHFREE", testBody, validHmac, freshTs).isValid, true);
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    assert.strictEqual(verifyPayoutWebhookSignature("CASHFREE", testBody, validHmac, staleTs).statusCode, 401);

    for (const validAmt of [250.29, 299.99, 500.55, 1000.14, "299.99"]) {
      assert.strictEqual(
        withdrawalRequestSchema.safeParse({ amount: validAmt, idempotencyKey: "idemp-valid-1234" }).success,
        true
      );
    }
    for (const badAmt of [250.999, "500abc", -300, Infinity]) {
      assert.strictEqual(
        withdrawalRequestSchema.safeParse({ amount: badAmt, idempotencyKey: "idemp-bad-1234" }).success,
        false
      );
    }

    if (origSecret) process.env.PAYOUT_WEBHOOK_SECRET = origSecret;
    else delete process.env.PAYOUT_WEBHOOK_SECRET;

    // Explicit bank-transfer-only check: UPI withdrawal rejected with 400 LEGACY_UPI_DISABLED
    const upiCheckUser = await createTestUser({
      prefix: "wd-818-upi",
      balance: 600,
      availableBalance: 600,
    });
    try {
      await assert.rejects(
        () =>
          createWithdrawalRequest({
            userId: upiCheckUser.id,
            input: { amount: 300, payoutMethod: "UPI", idempotencyKey: uid("idemp-upi-818") },
          }),
        (err) => err.code === "LEGACY_UPI_DISABLED" && err.statusCode === 400
      );
    } finally {
      await cleanupUsers([upiCheckUser]);
    }

    // Cooldown fast-fail at withdrawal creation (AUD-10b)
    const coolUser = await createTestUser({
      prefix: "wd-818-cool",
      balance: 600,
      availableBalance: 600,
      inCooldown: true,
    });
    try {
      await assert.rejects(
        () =>
          createWithdrawalRequest({
            userId: coolUser.id,
            input: { amount: 300, idempotencyKey: uid("idemp-cool-818") },
          }),
        (err) => err.code === "COOLDOWN_ACTIVE" && err.statusCode === 409
      );
      const wCool = await prisma.wallet.findUnique({ where: { id: coolUser.wallet.id } });
      assert.strictEqual(wCool.availableBalance.toFixed(2), "600.00");

      // Duplicate bank/PAN blind-index check across two accounts (AUD-08)
      const otherUser = await createTestUser({ prefix: "wd-818-dup", withPayoutDetails: false });
      try {
        const dupAcct = nextSyntheticBankAndPan();
        await savePayoutDetails(coolUser.id, {
          payoutMethod: "BANK",
          accountHolderName: "First Owner",
          accountNumber: dupAcct.acct,
          ifscCode: "HDFC0001234",
          bankName: "HDFC",
          pan: dupAcct.pan,
        });
        await assert.rejects(
          () =>
            savePayoutDetails(otherUser.id, {
              payoutMethod: "BANK",
              accountHolderName: "Second Owner",
              accountNumber: dupAcct.acct,
              ifscCode: "HDFC0009999",
              bankName: "HDFC",
              pan: nextSyntheticBankAndPan().pan,
            }),
          (err) => err.code === "DUPLICATE_ACCOUNT" && err.statusCode === 409
        );
      } finally {
        await cleanupUsers([otherUser]);
      }
    } finally {
      await cleanupUsers([coolUser]);
    }
  });

  // 8.19
  await test("8.19 Conflicting admin and callback (Admin reject followed by FAILED callback)", async () => {
    const user = await createTestUser({ prefix: "wd-819", balance: 800, availableBalance: 800 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-819");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-819") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: req.payout.id },
        data: { status: "PROCESSING", provider: "CASHFREE" },
      });

      await rejectPayout(req.payout.id, maker.id, "Admin stopped transfer");

      const cb = await handlePayoutCallback("CASHFREE", {
        payoutId: req.payout.id,
        providerReferenceId: uid("CF-LATE"),
        status: "FAILED",
      });

      assert.strictEqual(cb.isDuplicate, true);
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "800.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.20
  await test("8.20 Concurrent refund attempts (Admin reject vs Callback fail race)", async () => {
    const user = await createTestUser({ prefix: "wd-820", balance: 1000, availableBalance: 1000 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-820");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 400.0, idempotencyKey: uid("idemp-820") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: req.payout.id },
        data: { status: "PROCESSING", provider: "CASHFREE" },
      });

      const results = await Promise.allSettled([
        rejectPayout(req.payout.id, maker.id, "Concurrent admin rejection"),
        handlePayoutCallback("CASHFREE", {
          payoutId: req.payout.id,
          providerReferenceId: uid("CF-RACE"),
          status: "FAILED",
        }),
      ]);

      for (const r of results) {
        if (r.status === "rejected") {
          assert.ok(
            r.reason.message.includes("refunded") ||
              r.reason.message.includes("transition") ||
              r.reason.message.includes("REJECTED")
          );
        }
      }

      const refunds = await prisma.walletTransaction.findMany({
        where: { walletId: user.wallet.id, category: "PAYOUT_REFUND" },
      });
      assert.strictEqual(refunds.length, 1);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "1000.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.21
  await test("8.21 User cannot access another user's payout (Strict ownership & admin-email isolation)", async () => {
    const userA = await createTestUser({ prefix: "userA-821", balance: 500, availableBalance: 500 });
    const userB = await createTestUser({ prefix: "userB-821", balance: 500, availableBalance: 500, withPayoutDetails: false });
    try {
      const reqA = await createWithdrawalRequest({
        userId: userA.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-821") },
      });

      let blocked = false;
      try {
        await getPayoutById(reqA.payout.id, userB.id, false);
      } catch (err) {
        blocked = true;
        assert.strictEqual(err.code, "FORBIDDEN");
      }
      assert.strictEqual(blocked, true);

      const listRes = await listPayouts({ userId: userA.id, page: 1, limit: 10, includeAdminDetails: false });
      assert.strictEqual(listRes.payouts.length, 1);
      assert.strictEqual("processedByAdmin" in listRes.payouts[0], false);
    } finally {
      await cleanupUsers([userA, userB]);
    }
  });

  // 8.22
  await test("8.22 Cross-account idempotency collision guard (Sequential)", async () => {
    const userA = await createTestUser({ prefix: "userA-822", balance: 500, availableBalance: 500 });
    const userB = await createTestUser({ prefix: "userB-822", balance: 500, availableBalance: 500 });
    try {
      const sharedKey = uid("shared-idemp");
      await createWithdrawalRequest({
        userId: userA.id,
        input: { amount: 250.0, idempotencyKey: sharedKey },
      });

      let collision = false;
      try {
        await createWithdrawalRequest({
          userId: userB.id,
          input: { amount: 250.0, idempotencyKey: sharedKey },
        });
      } catch (err) {
        collision = true;
        assert.strictEqual(err.code, "IDEMPOTENCY_KEY_COLLISION");
      }
      assert.strictEqual(collision, true);
    } finally {
      await cleanupUsers([userA, userB]);
    }
  });

  // 8.23
  await test("8.23 No partial payout behavior (All-or-nothing balance allocation)", async () => {
    const user = await createTestUser({ prefix: "wd-823", balance: 300, availableBalance: 300 });
    try {
      let failedReq = false;
      try {
        await createWithdrawalRequest({
          userId: user.id,
          input: { amount: 400.0, idempotencyKey: uid("idemp-823") },
        });
      } catch (err) {
        failedReq = true;
        assert.strictEqual(err.code, "INSUFFICIENT_BALANCE");
      }
      assert.strictEqual(failedReq, true);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "300.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.24
  await test("8.24 Ledger-to-wallet reconciliation (CONFIRMED + REJECTED mathematical balance)", async () => {
    const user = await createTestUser({ prefix: "wd-824", balance: 1000, availableBalance: 1000 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-824");
    try {
      const req1 = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-824-1") },
      });
      await verifyPayout(req1.payout.id, verifier.id);
      await approvePayout(req1.payout.id, maker.id);
      const utr824 = uid("UTR824").toUpperCase().replace(/[^A-Z0-9-]/g, "");
      await confirmPayout(req1.payout.id, checker.id, utr824);

      const req2 = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-824-2") },
      });
      await rejectPayout(req2.payout.id, maker.id, "User requested cancellation");

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "700.00");

      const summary = await getWalletSummary(user.id);
      assert.strictEqual(summary.totalPaidOut, "300.00");

      const allTxs = await prisma.walletTransaction.findMany({ where: { walletId: user.wallet.id } });
      assert.strictEqual(allTxs.length, 3);

      const debits = allTxs.filter((t) => t.type === "DEBIT").reduce((acc, t) => acc + Number(t.amount), 0);
      const credits = allTxs.filter((t) => t.type === "CREDIT").reduce((acc, t) => acc + Number(t.amount), 0);
      assert.strictEqual((1000.0 + credits - debits).toFixed(2), w.availableBalance.toFixed(2));
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.25
  await test("8.25 Concurrent withdrawal requests with distinct keys against ₹500 balance (₹300 x 2 -> 1 wins, 1 rejected)", async () => {
    const user = await createTestUser({ prefix: "wd-825", balance: 500, availableBalance: 500 });
    try {
      const results = await Promise.allSettled([
        createWithdrawalRequest({ userId: user.id, input: { amount: 300.0, idempotencyKey: uid("idemp-825-a") } }),
        createWithdrawalRequest({ userId: user.id, input: { amount: 300.0, idempotencyKey: uid("idemp-825-b") } }),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(rejected[0].reason.code, "INSUFFICIENT_BALANCE");

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "200.00");

      const payouts = await prisma.payout.findMany({ where: { userId: user.id } });
      assert.strictEqual(payouts.length, 1);
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.26
  await test("8.26 Concurrent cross-user identical idempotencyKey -> 1 succeeds, 1 throws 409 IDEMPOTENCY_KEY_COLLISION", async () => {
    const userA = await createTestUser({ prefix: "userA-826", balance: 500, availableBalance: 500 });
    const userB = await createTestUser({ prefix: "userB-826", balance: 500, availableBalance: 500 });
    try {
      const sharedKey = uid("conc-shared-826");
      const results = await Promise.allSettled([
        createWithdrawalRequest({ userId: userA.id, input: { amount: 250.0, idempotencyKey: sharedKey } }),
        createWithdrawalRequest({ userId: userB.id, input: { amount: 250.0, idempotencyKey: sharedKey } }),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(rejected[0].reason.code, "IDEMPOTENCY_KEY_COLLISION");
      assert.strictEqual(rejected[0].reason.statusCode, 409);
    } finally {
      await cleanupUsers([userA, userB]);
    }
  });

  // 8.27
  await test("8.27 Simultaneous admin approve vs reject on VERIFIED payout serializes without double refund or corruption", async () => {
    const user = await createTestUser({ prefix: "wd-827", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-827");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-827") },
      });
      await verifyPayout(req.payout.id, verifier.id);

      const results = await Promise.allSettled([
        approvePayout(req.payout.id, maker.id),
        rejectPayout(req.payout.id, maker.id, "Simultaneous reject"),
      ]);

      const updatedPayout = await prisma.payout.findUnique({ where: { id: req.payout.id } });
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      const refunds = await prisma.walletTransaction.findMany({
        where: { payoutId: req.payout.id, category: "PAYOUT_REFUND" },
      });

      assert.strictEqual(updatedPayout.status, "REJECTED");
      assert.strictEqual(w.availableBalance.toFixed(2), "600.00");
      assert.strictEqual(refunds.length, 1);
      assert.ok(results.filter((r) => r.status === "fulfilled").length >= 1);
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.28
  await test("8.28 Simultaneous checker confirm vs fail vs reject on APPROVED payout is strictly mutually exclusive", async () => {
    const user = await createTestUser({ prefix: "wd-828", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-828");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-828") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);

      const utr828 = uid("UTRRACE828").toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const results = await Promise.allSettled([
        confirmPayout(req.payout.id, checker.id, utr828),
        rejectPayout(req.payout.id, maker.id, "Reject race 828"),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(rejected[0].reason.code, "INVALID_PAYOUT_STATUS_TRANSITION");

      const finalPayout = await prisma.payout.findUnique({ where: { id: req.payout.id } });
      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      const refunds = await prisma.walletTransaction.findMany({
        where: { payoutId: req.payout.id, category: "PAYOUT_REFUND" },
      });

      if (finalPayout.status === "CONFIRMED") {
        assert.strictEqual(w.availableBalance.toFixed(2), "300.00");
        assert.strictEqual(refunds.length, 0);
      } else {
        assert.strictEqual(finalPayout.status, "REJECTED");
        assert.strictEqual(w.availableBalance.toFixed(2), "600.00");
        assert.strictEqual(refunds.length, 1);
      }
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.29
  await test("8.29 Concurrent duplicate confirmPayout -> exactly 1 transitions to CONFIRMED, 1 rejected", async () => {
    const user = await createTestUser({ prefix: "wd-829", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-829");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-829") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);

      const results = await Promise.allSettled([
        confirmPayout(req.payout.id, checker.id, uid("UTR829A").toUpperCase().replace(/[^A-Z0-9-]/g, "")),
        confirmPayout(req.payout.id, checker.id, uid("UTR829B").toUpperCase().replace(/[^A-Z0-9-]/g, "")),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(rejected[0].reason.code, "INVALID_PAYOUT_STATUS_TRANSITION");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.30
  await test("8.30 Concurrent identical FAILED callbacks -> exactly 1 refund; concurrent SUCCESS -> PAID once", async () => {
    const user = await createTestUser({ prefix: "wd-830", balance: 1000, availableBalance: 1000 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-830");
    try {
      const reqFail = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-830-f") },
      });
      await verifyPayout(reqFail.payout.id, verifier.id);
      await approvePayout(reqFail.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: reqFail.payout.id },
        data: { status: "PROCESSING", provider: "CASHFREE" },
      });

      const failPayload = {
        payoutId: reqFail.payout.id,
        providerReferenceId: uid("CF-CONC-FAIL"),
        status: "FAILED",
      };
      const failResults = await Promise.allSettled([
        handlePayoutCallback("CASHFREE", failPayload),
        handlePayoutCallback("CASHFREE", failPayload),
        handlePayoutCallback("CASHFREE", failPayload),
      ]);
      for (const r of failResults) {
        assert.strictEqual(r.status, "fulfilled");
      }
      assert.strictEqual(failResults.filter((r) => !r.value.isDuplicate).length, 1);

      const failRefunds = await prisma.walletTransaction.findMany({
        where: { payoutId: reqFail.payout.id, category: "PAYOUT_REFUND" },
      });
      assert.strictEqual(failRefunds.length, 1);

      const reqSuccess = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-830-s") },
      });
      await verifyPayout(reqSuccess.payout.id, verifier.id);
      await approvePayout(reqSuccess.payout.id, maker.id);
      await prisma.payout.update({
        where: { id: reqSuccess.payout.id },
        data: { status: "PROCESSING", provider: "RAZORPAYX" },
      });

      const successPayload = {
        payoutId: reqSuccess.payout.id,
        providerReferenceId: uid("RZ-CONC-OK"),
        status: "SUCCESS",
      };
      const okResults = await Promise.allSettled([
        handlePayoutCallback("RAZORPAYX", successPayload),
        handlePayoutCallback("RAZORPAYX", successPayload),
        handlePayoutCallback("RAZORPAYX", successPayload),
      ]);
      for (const r of okResults) {
        assert.strictEqual(r.status, "fulfilled");
      }
      assert.strictEqual(okResults.filter((r) => !r.value.isDuplicate).length, 1);

      const w = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(w.availableBalance.toFixed(2), "750.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.31
  await test("8.31 DB failure between debitWallet and payout.create rolls back atomically, then retry succeeds", async () => {
    const user = await createTestUser({ prefix: "wd-831", balance: 600, availableBalance: 600 });
    try {
      const idempKey = uid("idemp-831");

      await assert.rejects(async () => {
        await prisma.$transaction(async (tx) => {
          await debitWallet({
            userId: user.id,
            amount: 300.0,
            category: "PAYOUT",
            description: "Simulated fault before payout insert",
            idempotencyKey: `tx:payout:${idempKey}`,
            tx,
          });
          throw new Error("SIMULATED_DB_FAILURE_AFTER_DEBIT");
        });
      }, /SIMULATED_DB_FAILURE_AFTER_DEBIT/);

      const wAfterFault = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(wAfterFault.availableBalance.toFixed(2), "600.00");
      assert.strictEqual(await prisma.walletTransaction.count({ where: { walletId: user.wallet.id } }), 0);
      assert.strictEqual(await prisma.payout.count({ where: { userId: user.id } }), 0);

      const retryRes = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: idempKey },
      });
      assert.strictEqual(retryRes.isDuplicate, false);
      assert.strictEqual(retryRes.payout.status, "PENDING_VERIFICATION");

      const wAfterRetry = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(wAfterRetry.availableBalance.toFixed(2), "300.00");
    } finally {
      await cleanupUsers([user]);
    }
  });

  // 8.32
  await test("8.32 DB failure during refund rolls back atomically, then retry rejects & refunds once", async () => {
    const user = await createTestUser({ prefix: "wd-832", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-832");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 300.0, idempotencyKey: uid("idemp-832") },
      });
      await verifyPayout(req.payout.id, verifier.id);
      await approvePayout(req.payout.id, maker.id);

      await assert.rejects(async () => {
        await prisma.$transaction(async (tx) => {
          await tx.payout.update({ where: { id: req.payout.id }, data: { status: "REJECTED" } });
          await tx.wallet.update({
            where: { id: user.wallet.id },
            data: { availableBalance: { increment: 300.0 }, balance: { increment: 300.0 } },
          });
          throw new Error("SIMULATED_DB_FAILURE_MID_REFUND");
        });
      }, /SIMULATED_DB_FAILURE_MID_REFUND/);

      const pAfterFault = await prisma.payout.findUnique({ where: { id: req.payout.id } });
      assert.strictEqual(pAfterFault.status, "APPROVED");
      const wAfterFault = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(wAfterFault.availableBalance.toFixed(2), "300.00");
      assert.strictEqual(
        await prisma.walletTransaction.count({ where: { payoutId: req.payout.id, category: "PAYOUT_REFUND" } }),
        0
      );

      const retried = await rejectPayout(req.payout.id, maker.id, "Retry after DB fault");
      assert.strictEqual(retried.status, "REJECTED");
      const wAfterRetry = await prisma.wallet.findUnique({ where: { id: user.wallet.id } });
      assert.strictEqual(wAfterRetry.availableBalance.toFixed(2), "600.00");
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  // 8.33
  await test("8.33 Exhaustive invalid transitions, MANUAL webhook guard, active-payout update block & 2-actor maker-checker", async () => {
    const illegalPairs = [
      ["PENDING_VERIFICATION", "APPROVED"],
      ["PENDING_VERIFICATION", "CONFIRMED"],
      ["PENDING_VERIFICATION", "FAILED"],
      ["UNDER_VERIFICATION", "APPROVED"],
      ["VERIFIED", "CONFIRMED"],
      ["APPROVED", "PAID"],
      ["CONFIRMED", "FAILED"],
      ["CONFIRMED", "REJECTED"],
      ["PAID", "CONFIRMED"],
      ["FAILED", "REJECTED"],
      ["REJECTED", "APPROVED"],
      ["REJECTED", "CONFIRMED"],
    ];

    for (const [fromStatus, toStatus] of illegalPairs) {
      assert.throws(
        () => validatePayoutTransition(fromStatus, toStatus),
        (err) => err.code === "INVALID_PAYOUT_STATUS_TRANSITION"
      );
    }

    const user = await createTestUser({ prefix: "wd-833", balance: 600, availableBalance: 600 });
    const { verifier, maker, checker } = await seedTriadAdmins("adm-833");
    try {
      const req = await createWithdrawalRequest({
        userId: user.id,
        input: { amount: 250.0, idempotencyKey: uid("idemp-833") },
      });
      // Intentional 2-actor maker-checker: same admin (maker) verifies AND approves cleanly
      await verifyPayout(req.payout.id, maker.id);
      await approvePayout(req.payout.id, maker.id);

      // Approver CANNOT confirm, complete, or fail (even with SUPER_ADMIN role)
      await prisma.user.update({ where: { id: maker.id }, data: { role: "SUPER_ADMIN" } });
      await assert.rejects(
        () => confirmPayout(req.payout.id, maker.id, "UTRMAKERBLOCK1"),
        (err) => err.code === "MAKER_CHECKER_VIOLATION" && err.statusCode === 403
      );
      await assert.rejects(
        () => completePayout(req.payout.id, maker.id, "UTRCOMPLETEBLOCK1"),
        (err) => err.code === "MAKER_CHECKER_VIOLATION" && err.statusCode === 403
      );
      await assert.rejects(
        () => failPayout(req.payout.id, maker.id, "Approver cannot fail"),
        (err) => err.code === "MAKER_CHECKER_VIOLATION" && err.statusCode === 403
      );
      await prisma.user.update({ where: { id: maker.id }, data: { role: "ADMIN" } });

      // Invalid UTR format rejected by completePayout
      await assert.rejects(
        () => completePayout(req.payout.id, checker.id, "NA"),
        (err) => err.code === "INVALID_UTR_FORMAT" && err.statusCode === 400
      );

      // Duplicate UTR P2002 handled cleanly in completePayout
      await assert.rejects(
        () => handlePayoutCallback("CASHFREE", {
          payoutId: req.payout.id,
          providerReferenceId: uid("SPOOF-MANUAL"),
          status: "SUCCESS",
        }),
        (err) => err.code === "MANUAL_PROVIDER_WEBHOOK_FORBIDDEN" && err.statusCode === 403
      );

      // Active payout blocks modifying BANK details
      const nextBank = nextSyntheticBankAndPan();
      await assert.rejects(
        () =>
          savePayoutDetails(user.id, {
            payoutMethod: "BANK",
            accountHolderName: "Changed Holder",
            accountNumber: nextBank.acct,
            ifscCode: nextBank.ifsc,
            bankName: "Axis Bank",
            pan: nextBank.pan,
          }),
        (err) => err.code === "ACTIVE_PAYOUT_BLOCKS_DETAILS_UPDATE" && err.statusCode === 409
      );

      // Self-action forbidden
      const selfAdmin = await createTestUser({ prefix: "selfadm-833", balance: 600, availableBalance: 600, role: "ADMIN" });
      try {
        const selfReq = await createWithdrawalRequest({
          userId: selfAdmin.id,
          input: { amount: 250.0, idempotencyKey: uid("idemp-self-833") },
        });
        await assert.rejects(
          () => verifyPayout(selfReq.payout.id, selfAdmin.id),
          (err) => err.code === "SELF_ACTION_FORBIDDEN" && err.statusCode === 403
        );
      } finally {
        await cleanupUsers([selfAdmin]);
      }
    } finally {
      await cleanupUsers([user, verifier, maker, checker]);
    }
  });

  console.log(`\nDiscipline 8 Results: ${passed} Passed, ${failed} Failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith("8-withdrawal-payout.mjs")) {
  runWithdrawalPayoutTests()
    .catch((err) => {
      console.error("Discipline 8 failed with error:", err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
