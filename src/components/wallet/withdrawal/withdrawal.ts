/**
 * Cashback withdrawals: frontend-only types, rules and display helpers.
 *
 * Planned flow (all payout work happens on the backend, never in the browser):
 * user requests a withdrawal → backend checks eligibility → admin approves →
 * backend starts the bank payout → payout webhook sets the final status.
 *
 * No backend exists yet. There are no real withdrawals, and `submitWithdrawalRequest`
 * always answers "not_connected", so the UI never claims that a request was created or money was sent.
 */

/* ---------- Rules ---------- */

/**
 * Minimum available settled cashback needed to request a withdrawal, and the smallest amount that can be requested.
 * It is a threshold, not a fixed amount: any amount from here up to the available balance can be withdrawn.
 * There is no maximum other than the available balance, and no weekly or monthly limit on requests.
 */
export const MIN_WITHDRAWAL = 200;

/* ---------- Statuses ---------- */

export type WithdrawalStatus =
  | "requested"
  | "pending_admin_approval"
  | "approved"
  | "processing"
  | "completed"
  | "rejected"
  | "transfer_failed";

/** Order used for display and tests. */
export const WITHDRAWAL_STATUSES: readonly WithdrawalStatus[] = [
  "requested",
  "pending_admin_approval",
  "approved",
  "processing",
  "completed",
  "rejected",
  "transfer_failed",
];

export const WITHDRAWAL_STATUS_INFO: Record<WithdrawalStatus, { label: string; description: string; badge: string }> = {
  requested: {
    label: "Requested",
    description: "We’ve received your withdrawal request. No money has been sent yet.",
    badge: "bg-brand-section text-brand-ink",
  },
  pending_admin_approval: {
    label: "Pending Admin Approval",
    description: "Your request is waiting for review by our team. No money has been sent yet.",
    badge: "bg-[#fff1d6] text-[#7a4a00]",
  },
  approved: {
    label: "Approved",
    description: "Your request has been approved. The bank transfer hasn’t started yet.",
    badge: "bg-brand-lime/35 text-brand-ink",
  },
  processing: {
    label: "Processing",
    description: "The bank transfer is in progress. Please wait for it to finish.",
    badge: "bg-brand-lime/35 text-brand-ink",
  },
  completed: {
    label: "Completed",
    description: "The money has been transferred to your bank account.",
    badge: "bg-[#dcfce7] text-[#166534]",
  },
  rejected: {
    label: "Rejected",
    description: "This request wasn’t approved, so no money was sent. You can submit a new request.",
    badge: "bg-[#fde8e6] text-[#b42318]",
  },
  transfer_failed: {
    label: "Transfer Failed",
    description: "The bank transfer didn’t go through, so no money was sent. You can submit a new request.",
    badge: "bg-[#fde8e6] text-[#b42318]",
  },
};

/** Requests that are still open: only their own amount is held; the rest of the balance stays available. */
export const IN_PROGRESS_STATUSES: ReadonlySet<WithdrawalStatus> = new Set([
  "requested",
  "pending_admin_approval",
  "approved",
  "processing",
]);

/** Requests that ended without any money being sent (their amount is no longer held). */
export const UNSUCCESSFUL_STATUSES: ReadonlySet<WithdrawalStatus> = new Set(["rejected", "transfer_failed"]);

/* ---------- Records ---------- */

export interface WithdrawalRecord {
  id: string;
  amount: number;
  /** ISO 8601 timestamp of the request. */
  requestedAt: string;
  /** Already masked by the backend, e.g. "XXXXXXXX1234". Never a full account number. */
  bankAccountMasked: string;
  bankName?: string;
  status: WithdrawalStatus;
  /** Bank transaction reference (UTR), when the bank provides one. */
  utr?: string;
  /** ISO 8601 timestamp, set once the transfer is completed. */
  completedAt?: string;
  /** Optional reason from the backend (e.g. why a request was rejected). */
  statusNote?: string;
}

/** A bank account the user has already submitted in Bank Details (masked; supplied by the backend). */
export interface PayoutAccount {
  id: string;
  bankName: string;
  holderName: string;
  /** Masked account number, e.g. "XXXXXXXX1234". */
  accountNumberMasked: string;
  verified: boolean;
}

/** Newest request first. */
export const sortWithdrawals = (records: readonly WithdrawalRecord[]): WithdrawalRecord[] =>
  [...records].sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));

/** Amount held by open requests (not yet completed, rejected or failed). */
export const heldAmount = (records: readonly WithdrawalRecord[]): number =>
  records.filter((record) => IN_PROGRESS_STATUSES.has(record.status)).reduce((sum, record) => sum + record.amount, 0);

/* ---------- Eligibility ---------- */

export type Eligibility =
  | { eligible: true }
  | { eligible: false; reason: "verification_required" }
  | { eligible: false; reason: "no_verified_account" }
  | { eligible: false; reason: "below_minimum" };

export interface EligibilityInput {
  /** Bank Account and PAN both verified. */
  verified: boolean;
  /** Settled cashback that can be withdrawn right now (after amounts held by open requests). */
  availableBalance: number;
  accounts: readonly PayoutAccount[];
}

/**
 * Whether the user can request a withdrawal now, and if not, why. Checked in this order:
 * verification, a verified account, then the ₹200 minimum balance.
 * Requests can be made at any time: there is no weekly limit, and an open request doesn't block a new one
 * (it only holds its own amount, which is already left out of the available balance).
 */
export function getEligibility({ verified, availableBalance, accounts }: EligibilityInput): Eligibility {
  if (!verified) return { eligible: false, reason: "verification_required" };
  if (!accounts.some((account) => account.verified)) return { eligible: false, reason: "no_verified_account" };
  if (availableBalance < MIN_WITHDRAWAL) return { eligible: false, reason: "below_minimum" };
  return { eligible: true };
}

/** Balance left in the wallet after withdrawing `amount` (never below zero). */
export const remainingAfter = (availableBalance: number, amount: number): number =>
  Math.max(0, Math.round((availableBalance - amount) * 100) / 100);

/* ---------- Amount ---------- */

/** Parses "1,250.50" / "250" into a number; null when it isn't a valid amount with at most 2 decimals. */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[,\s₹]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Error message for the amount field, or null when the amount is valid. */
export function validateAmount(raw: string, availableBalance: number): string | null {
  if (raw.trim() === "") return "Please enter the amount you’d like to withdraw.";
  const amount = parseAmount(raw);
  if (amount === null) return "Please enter a valid amount, using numbers only (up to 2 decimal places).";
  if (amount < MIN_WITHDRAWAL) return `The minimum withdrawal is ${formatINR(MIN_WITHDRAWAL)}.`;
  if (amount > availableBalance) {
    return `You can withdraw up to ${formatINR(availableBalance)}, your available balance.`;
  }
  return null;
}

/* ---------- Submission (not connected) ---------- */

export interface WithdrawalRequestInput {
  amount: number;
  accountId: string;
}

export type WithdrawalSubmitResult =
  | { ok: true; withdrawal: WithdrawalRecord }
  | { ok: false; reason: "not_connected" | "failed"; message?: string };

export type WithdrawalSubmitter = (input: WithdrawalRequestInput) => Promise<WithdrawalSubmitResult>;

/**
 * Sends a withdrawal request to the backend. No backend exists yet, so this never creates a request.
 * When one is connected, return `{ ok: true, withdrawal }` only after the backend has saved the request,
 * with the status it really has (normally "requested" or "pending_admin_approval").
 * The browser never calls the payout provider and never holds its keys.
 */
export const submitWithdrawalRequest: WithdrawalSubmitter = async () => ({ ok: false, reason: "not_connected" });

/* ---------- Formatting ---------- */

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

const IST = "Asia/Kolkata";

/** "2 Dec 2026" (India time). */
export const formatDate = (value: string | number) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST }).format(
    new Date(value),
  );
