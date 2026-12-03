import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  MIN_WITHDRAWAL,
  WITHDRAWAL_STATUSES,
  WITHDRAWAL_STATUS_INFO,
  formatDate,
  getEligibility,
  heldAmount,
  parseAmount,
  remainingAfter,
  sortWithdrawals,
  submitWithdrawalRequest,
  validateAmount,
  type PayoutAccount,
  type WithdrawalRecord,
  type WithdrawalStatus,
} from "./withdrawal";

const NOW = Date.parse("2026-12-02T08:30:00Z");
const DAY = 24 * 60 * 60 * 1000;
const account: PayoutAccount = {
  id: "acc-1",
  bankName: "Test Bank",
  holderName: "Test User",
  accountNumberMasked: "XXXXXXXX1234",
  verified: true,
};
const record = (status: WithdrawalStatus, daysAgo: number, amount = 150): WithdrawalRecord => ({
  id: `${status}-${daysAgo}`,
  amount,
  requestedAt: new Date(NOW - daysAgo * DAY).toISOString(),
  bankAccountMasked: "XXXXXXXX1234",
  status,
});
const base = { verified: true, availableBalance: 1000, accounts: [account] };

describe("statuses", () => {
  it("has the seven statuses with the agreed labels, in order", () => {
    assert.deepEqual(
      WITHDRAWAL_STATUSES.map((status) => WITHDRAWAL_STATUS_INFO[status].label),
      ["Requested", "Pending Admin Approval", "Approved", "Processing", "Completed", "Rejected", "Transfer Failed"],
    );
  });

  it("only Completed says money was transferred", () => {
    for (const status of WITHDRAWAL_STATUSES) {
      const text = WITHDRAWAL_STATUS_INFO[status].description;
      assert.equal(/has been transferred/.test(text), status === "completed", status);
    }
    assert.match(WITHDRAWAL_STATUS_INFO.approved.description, /hasn’t started/);
  });
});

describe("minimum is ₹200 and there is no other maximum than the balance", () => {
  it("uses ₹200 as the minimum", () => {
    assert.equal(MIN_WITHDRAWAL, 200);
  });

  it("Scenario D: ₹150 balance cannot withdraw", () => {
    assert.deepEqual(getEligibility({ ...base, availableBalance: 150 }), { eligible: false, reason: "below_minimum" });
    assert.deepEqual(getEligibility({ ...base, availableBalance: 199.99 }), { eligible: false, reason: "below_minimum" });
  });

  it("₹200 balance: full ₹200 withdrawal allowed", () => {
    assert.deepEqual(getEligibility({ ...base, availableBalance: 200 }), { eligible: true });
    assert.equal(validateAmount("200", 200), null);
    assert.equal(remainingAfter(200, 200), 0);
  });

  it("Scenario C: ₹250 balance allows ₹200 (₹50 left) or ₹250 (₹0 left)", () => {
    assert.equal(validateAmount("200", 250), null);
    assert.equal(remainingAfter(250, 200), 50);
    assert.equal(validateAmount("250", 250), null);
    assert.equal(remainingAfter(250, 250), 0);
    assert.match(validateAmount("199", 250) ?? "", /minimum withdrawal is ₹200/);
    assert.match(validateAmount("251", 250) ?? "", /up to ₹250/);
  });

  it("Scenarios A and B: ₹1,000 balance allows a custom ₹500 or the full ₹1,000", () => {
    assert.equal(validateAmount("500", 1000), null);
    assert.equal(remainingAfter(1000, 500), 500);
    assert.equal(validateAmount("1000", 1000), null);
    assert.equal(validateAmount("1,000", 1000), null);
    assert.equal(remainingAfter(1000, 1000), 0);
    for (const custom of ["200", "333", "777.50", "999.99"]) assert.equal(validateAmount(custom, 1000), null, custom);
  });

  it("large balances have no extra cap", () => {
    assert.equal(validateAmount("25000", 25000), null);
  });

  it("rejects empty, non-numeric, negative and over-precise amounts", () => {
    assert.match(validateAmount("", 1000) ?? "", /enter the amount/);
    assert.match(validateAmount("  ", 1000) ?? "", /enter the amount/);
    for (const bad of ["abc", "-200", "200.555", "1e3", "20..0"]) {
      assert.match(validateAmount(bad, 1000) ?? "", /valid amount/, bad);
    }
    assert.equal(parseAmount("₹ 1,250.5"), 1250.5);
  });

  it("remaining balance is rounded to paise and never negative", () => {
    assert.equal(remainingAfter(250.3, 200.1), 50.2);
    assert.equal(remainingAfter(200, 250), 0);
  });
});

describe("eligibility: any time, no weekly limit", () => {
  it("needs Bank + PAN verification and a verified account", () => {
    assert.deepEqual(getEligibility({ ...base, verified: false }), { eligible: false, reason: "verification_required" });
    assert.deepEqual(getEligibility({ ...base, accounts: [] }), { eligible: false, reason: "no_verified_account" });
    assert.deepEqual(getEligibility({ ...base, accounts: [{ ...account, verified: false }] }), {
      eligible: false,
      reason: "no_verified_account",
    });
  });

  it("Scenario E: ₹500 balance, ₹300 requested → ₹200 left, and another request is allowed straight away", () => {
    const withdrawals = [record("pending_admin_approval", 0, 300)];
    const available = 500 - heldAmount(withdrawals);
    assert.equal(available, 200);
    assert.deepEqual(getEligibility({ ...base, availableBalance: available }), { eligible: true });
    assert.equal(validateAmount("200", available), null);
    assert.ok(validateAmount("201", available), "cannot request more than what is left");
  });

  it("only open requests hold their own amount", () => {
    const list = [record("processing", 1, 120), record("requested", 0, 80), record("completed", 9, 300), record("rejected", 2, 500)];
    assert.equal(heldAmount(list), 200);
    assert.deepEqual(sortWithdrawals(list).map((r) => r.status), ["requested", "processing", "rejected", "completed"]);
  });
});

describe("submission and formatting", () => {
  it("is not connected yet, so a request is never reported as created", async () => {
    assert.deepEqual(await submitWithdrawalRequest({ amount: 200, accountId: "acc-1" }), { ok: false, reason: "not_connected" });
  });

  it("formats dates in India time", () => {
    assert.equal(formatDate("2026-12-01T20:00:00Z"), "2 Dec 2026");
  });
});
