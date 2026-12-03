import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  CASHBACK_STATUS_INFO,
  calculateEarningsTotals,
  isVerificationComplete,
  resolveEffectiveStatus,
  type CashbackEntry,
  type VerificationGate,
} from "./earnings";

/** Test-only fixture (moved from earnings.ts so it can never be shown in the app). */
const DEMO_CASHBACK_ENTRIES: readonly CashbackEntry[] = [
  {
    id: "cb-104",
    merchantName: "Ajio",
    merchantInitials: "AJ",
    purchaseDate: "28 Nov 2026",
    amount: 0,
    rawStatus: "pending",
  },
  {
    id: "cb-101",
    merchantName: "Myntra",
    merchantInitials: "MY",
    purchaseDate: "24 Nov 2026",
    amount: 0,
    rawStatus: "pending",
  },
  {
    id: "cb-102",
    merchantName: "Amazon",
    merchantInitials: "AM",
    purchaseDate: "18 Nov 2026",
    amount: 100,
    rawStatus: "approved",
  },
  {
    id: "cb-103",
    merchantName: "Flipkart",
    merchantInitials: "FK",
    purchaseDate: "05 Nov 2026",
    amount: 150,
    rawStatus: "paid",
    paymentDate: "12 Nov 2026",
  },
];

const SAMPLE_ENTRIES: readonly CashbackEntry[] = [
  { id: "1", merchantName: "Myntra", merchantInitials: "MY", purchaseDate: "24 Nov 2026", amount: 400, rawStatus: "pending" },
  { id: "2", merchantName: "Amazon", merchantInitials: "AM", purchaseDate: "18 Nov 2026", amount: 650, rawStatus: "approved" },
  {
    id: "3",
    merchantName: "Flipkart",
    merchantInitials: "FK",
    purchaseDate: "05 Nov 2026",
    amount: 350,
    rawStatus: "paid",
    paymentDate: "12 Nov 2026",
  },
];

describe("My Earnings cashback status & totals", () => {
  it("uses the exact uploaded PNG icon paths and supporting copy", () => {
    assert.equal(CASHBACK_STATUS_INFO.pending.iconSrc, "/images/pending-icon.png");
    assert.equal(CASHBACK_STATUS_INFO.pending.label, "Pending");
    assert.equal(CASHBACK_STATUS_INFO.pending.supportingText, "Your cashback is currently under review.");

    assert.equal(CASHBACK_STATUS_INFO.approved.iconSrc, "/images/approved-icon.png");
    assert.equal(CASHBACK_STATUS_INFO.approved.label, "Approved");
    assert.equal(
      CASHBACK_STATUS_INFO.approved.supportingText,
      "Your cashback has been approved and can be withdrawn to your verified bank account.",
    );

    assert.equal(CASHBACK_STATUS_INFO.paid.iconSrc, "/images/paid-icon.png");
    assert.equal(CASHBACK_STATUS_INFO.paid.label, "Paid");
    assert.equal(
      CASHBACK_STATUS_INFO.paid.supportingText,
      "Your cashback has been successfully transferred to your bank account.",
    );
  });

  it("allows Approved and Paid only when both Bank and PAN are Verified", () => {
    const gate: VerificationGate = { bankStatus: "verified", panStatus: "verified" };
    assert.equal(isVerificationComplete(gate), true);

    const pendingResolved = resolveEffectiveStatus(SAMPLE_ENTRIES[0], gate);
    assert.equal(pendingResolved.status, "pending");
    assert.equal(pendingResolved.amount, 0);
    assert.equal(pendingResolved.paymentDate, undefined);

    const approvedResolved = resolveEffectiveStatus(SAMPLE_ENTRIES[1], gate);
    assert.equal(approvedResolved.status, "approved");
    assert.equal(approvedResolved.amount, 650);
    assert.equal(approvedResolved.paymentDate, undefined);

    const paidResolved = resolveEffectiveStatus(SAMPLE_ENTRIES[2], gate);
    assert.equal(paidResolved.status, "paid");
    assert.equal(paidResolved.amount, 350);
    assert.equal(paidResolved.paymentDate, "12 Nov 2026");

    const totals = calculateEarningsTotals(SAMPLE_ENTRIES, gate);
    assert.equal(totals.totalCashback, 1400);
    assert.equal(totals.availableCashback, 650);
    assert.equal(totals.pendingAmount, 0);
    assert.equal(totals.pendingCount, 1);
    assert.equal(totals.approvedCount, 1);
    assert.equal(totals.paidCount, 1);
  });

  it("never shows Approved or Paid when Bank is Verified and PAN is Pending", () => {
    const gate: VerificationGate = { bankStatus: "verified", panStatus: "pending" };
    assert.equal(isVerificationComplete(gate), false);
    for (const entry of SAMPLE_ENTRIES) {
      const resolved = resolveEffectiveStatus(entry, gate);
      assert.equal(resolved.status, "pending");
      assert.equal(resolved.amount, 0);
      assert.equal(resolved.paymentDate, undefined);
    }
    const totals = calculateEarningsTotals(SAMPLE_ENTRIES, gate);
    assert.equal(totals.totalCashback, 1400);
    assert.equal(totals.availableCashback, 0);
    assert.equal(totals.pendingAmount, 0);
    assert.equal(totals.pendingCount, 3);
    assert.equal(totals.approvedCount, 0);
    assert.equal(totals.paidCount, 0);
  });

  it("never shows Approved or Paid when PAN is Verified and Bank is Pending", () => {
    const gate: VerificationGate = { bankStatus: "pending", panStatus: "verified" };
    assert.equal(isVerificationComplete(gate), false);
    const totals = calculateEarningsTotals(SAMPLE_ENTRIES, gate);
    assert.equal(totals.availableCashback, 0);
    assert.equal(totals.pendingCount, 3);
  });

  it("never shows Approved or Paid when Bank or PAN is Rejected", () => {
    for (const gate of [
      { bankStatus: "rejected", panStatus: "verified" },
      { bankStatus: "verified", panStatus: "rejected" },
      { bankStatus: "rejected", panStatus: "rejected" },
    ] satisfies VerificationGate[]) {
      assert.equal(isVerificationComplete(gate), false);
      const resolved = resolveEffectiveStatus(SAMPLE_ENTRIES[1], gate);
      assert.equal(resolved.status, "pending");
      assert.match(resolved.supportingText, /verification was unsuccessful/i);
      const totals = calculateEarningsTotals(SAMPLE_ENTRIES, gate);
      assert.equal(totals.availableCashback, 0);
    }
  });

  it("never shows Approved or Paid when neither Bank nor PAN is submitted", () => {
    const gate: VerificationGate = { bankStatus: "not_submitted", panStatus: "not_submitted" };
    assert.equal(isVerificationComplete(gate), false);
    const totals = calculateEarningsTotals(DEMO_CASHBACK_ENTRIES, gate);
    assert.equal(totals.availableCashback, 0);
    assert.equal(totals.approvedCount, 0);
    assert.equal(totals.paidCount, 0);
  });

  it("keeps demo entries realistic (pending = 0, max amount <= 200)", () => {
    for (const entry of DEMO_CASHBACK_ENTRIES) {
      assert.ok(entry.amount <= 200, `Expected ${entry.merchantName} amount <= 200, got ${entry.amount}`);
      if (entry.rawStatus === "pending") {
        assert.equal(entry.amount, 0, `Expected pending entry ${entry.merchantName} to have amount 0`);
      }
    }
  });

  it("returns zero totals for empty cashback entries", () => {
    const totals = calculateEarningsTotals([], { bankStatus: "verified", panStatus: "verified" });
    assert.equal(totals.totalCashback, 0);
    assert.equal(totals.availableCashback, 0);
    assert.equal(totals.pendingCount, 0);
    assert.equal(totals.approvedCount, 0);
    assert.equal(totals.paidCount, 0);
  });
});
