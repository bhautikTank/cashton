import type { VerificationStatus } from "../bank-details/bank";

export type CashbackStatus = "pending" | "approved" | "paid";

export interface CashbackEntry {
  id: string;
  merchantName: string;
  /** Two-letter initials used for the branded merchant placeholder badge. */
  merchantInitials: string;
  purchaseDate: string;
  amount: number;
  /** Underlying entry status before Bank + PAN verification gating is applied. */
  rawStatus: CashbackStatus;
  /** Shown only when effective status is "paid". */
  paymentDate?: string;
  /** Frontend demonstration entry (labelled "Sample" in the UI), not a real purchase. */
  isSample?: boolean;
}

export interface VerificationGate {
  bankStatus: VerificationStatus;
  panStatus: VerificationStatus;
}

export interface ResolvedCashbackStatus {
  status: CashbackStatus;
  /** Effective display amount (always 0 for Pending entries). */
  amount: number;
  supportingText: string;
  paymentDate?: string;
}

export interface EarningsTotals {
  totalCashback: number;
  availableCashback: number;
  pendingAmount: number;
  approvedAmount: number;
  paidAmount: number;
  pendingCount: number;
  approvedCount: number;
  paidCount: number;
}

export const CASHBACK_STATUS_INFO: Record<
  CashbackStatus,
  {
    label: string;
    iconSrc: string;
    badge: string;
    supportingText: string;
  }
> = {
  pending: {
    label: "Pending",
    iconSrc: "/images/pending-icon.png",
    badge: "bg-[#fff1d6] text-[#7a4a00]",
    supportingText: "Your cashback is currently under review.",
  },
  approved: {
    label: "Approved",
    iconSrc: "/images/approved-icon.png",
    badge: "bg-[#dcfce7] text-[#166534]",
    supportingText: "Your cashback has been approved and can be withdrawn to your verified bank account.",
  },
  paid: {
    label: "Paid",
    iconSrc: "/images/paid-icon.png",
    badge: "bg-[#dcfce7] text-[#166534]",
    supportingText: "Your cashback has been successfully transferred to your bank account.",
  },
};

/**
 * Both Bank Account and PAN Card must be Verified before any cashback entry
 * can be shown as Approved or Paid.
 */
export function isVerificationComplete(verification: VerificationGate): boolean {
  return verification.bankStatus === "verified" && verification.panStatus === "verified";
}

/**
 * Resolves the user-facing status, supporting message, and optional payment date
 * for a cashback entry while enforcing Bank + PAN verification gating.
 */
export function resolveEffectiveStatus(
  entry: CashbackEntry,
  verification: VerificationGate,
): ResolvedCashbackStatus {
  if (!isVerificationComplete(verification)) {
    const hasRejection =
      verification.bankStatus === "rejected" || verification.panStatus === "rejected";
    const holdReason = hasRejection
      ? "Bank or PAN verification was unsuccessful. Update your rejected details in Bank Details before cashback can be approved."
      : "Complete both Bank Account and PAN verification in Bank Details before cashback can be approved.";

    return {
      status: "pending",
      amount: 0,
      supportingText: `${CASHBACK_STATUS_INFO.pending.supportingText} ${holdReason}`,
      paymentDate: undefined,
    };
  }

  return {
    status: entry.rawStatus,
    amount: entry.rawStatus === "pending" ? 0 : entry.amount,
    supportingText: CASHBACK_STATUS_INFO[entry.rawStatus].supportingText,
    paymentDate: entry.rawStatus === "paid" ? entry.paymentDate : undefined,
  };
}

/**
 * Computes Total Cashback (all entries) and Available Cashback (only effective Approved entries,
 * excluding Pending and Paid entries).
 */
export function calculateEarningsTotals(
  entries: readonly CashbackEntry[],
  verification: VerificationGate,
): EarningsTotals {
  let totalCashback = 0;
  let availableCashback = 0;
  let pendingAmount = 0;
  let approvedAmount = 0;
  let paidAmount = 0;
  let pendingCount = 0;
  let approvedCount = 0;
  let paidCount = 0;

  for (const entry of entries) {
    totalCashback += entry.amount;
    const effective = resolveEffectiveStatus(entry, verification);
    if (effective.status === "pending") {
      pendingCount += 1;
      pendingAmount += effective.amount;
    } else if (effective.status === "approved") {
      approvedCount += 1;
      approvedAmount += effective.amount;
      availableCashback += effective.amount;
    } else if (effective.status === "paid") {
      paidCount += 1;
      paidAmount += effective.amount;
    }
  }

  return {
    totalCashback,
    availableCashback,
    pendingAmount,
    approvedAmount,
    paidAmount,
    pendingCount,
    approvedCount,
    paidCount,
  };
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Frontend-only demonstration cashback entries (newest purchase first).
 * These are sample entries for UI demonstration, not actual transactions; the UI labels them "Sample".
 */
export const DEMO_CASHBACK_ENTRIES: readonly CashbackEntry[] = [
  {
    id: "cb-104",
    merchantName: "Ajio",
    merchantInitials: "AJ",
    purchaseDate: "28 Nov 2026",
    amount: 0,
    isSample: true,
    rawStatus: "pending",
  },
  {
    id: "cb-101",
    merchantName: "Myntra",
    merchantInitials: "MY",
    purchaseDate: "24 Nov 2026",
    amount: 0,
    isSample: true,
    rawStatus: "pending",
  },
  {
    id: "cb-102",
    merchantName: "Amazon",
    merchantInitials: "AM",
    purchaseDate: "18 Nov 2026",
    amount: 100,
    isSample: true,
    rawStatus: "approved",
  },
  {
    id: "cb-103",
    merchantName: "Flipkart",
    merchantInitials: "FK",
    purchaseDate: "05 Nov 2026",
    amount: 150,
    isSample: true,
    rawStatus: "paid",
    paymentDate: "12 Nov 2026",
  },
];
