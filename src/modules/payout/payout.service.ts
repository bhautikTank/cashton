import crypto from "crypto";
import { prisma, INTERACTIVE_TX_OPTIONS } from "@/src/lib/prisma";
import { Prisma } from "@/src/generated/prisma/client";
import type { PayoutRejectionReason, PayoutStatus } from "@/src/generated/prisma/client";
import {
  computeBankAccountBlindIndex,
  computePanBlindIndex,
  encryptSensitive,
  decryptSensitive,
  getActiveEncryptionKeyVersion,
  isEncryptedPayload,
  maskAccountNumber,
  maskPan,
  maskUpiId,
} from "@/src/lib/security/encryption";
import type {
  PayoutDetailsInput,
  WithdrawalRequestInput,
  PayoutQueryInput,
  PayoutCallbackInput,
  AdminPayoutDetailsQueryInput,
  AdminPayoutDetailsRejectInput,
  AdminExportPayoutsInput,
} from "@/src/lib/validations/payout.schema";
import {
  MIN_WITHDRAWAL_AMOUNT,
  MAX_WITHDRAWAL_AMOUNT,
} from "@/src/lib/validations/payout.schema";
import { debitWallet, restoreWalletForPayoutReversal } from "@/src/modules/wallet/wallet.service";
import { manualPayoutProvider } from "./providers/manual.provider";
import { generatePayoutExportCsv, type PayoutCsvRow } from "./payout-csv.service";
import {
  getPayoutDetailsCooldownHours,
  isLegacyUpiEnabled,
} from "./payout.config";
import {
  alertAdminLargeWithdrawal,
  getAdminLargeWithdrawalThreshold,
  notifyWithdrawalApproved,
  notifyWithdrawalCompleted,
  notifyWithdrawalFailed,
  notifyWithdrawalRejected,
  notifyWithdrawalRequested,
} from "@/src/lib/notifications/notification.service";

export class PayoutServiceError extends Error {
  code: string;
  statusCode: number;

  constructor(message: string, code: string, statusCode: number = 400) {
    super(message);
    this.name = "PayoutServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Explicit state transition matrix for PayoutStatus.
 * New bank-transfer-only workflow:
 *   PENDING_VERIFICATION -> UNDER_VERIFICATION -> VERIFIED -> APPROVED -> CONFIRMED | FAILED
 *   (REJECTED allowed prior to settlement from any non-terminal state)
 * Legacy states (PENDING, PROCESSING, PAID) remain mapped additively for backward compatibility.
 * Terminal states (CONFIRMED, PAID, FAILED, REJECTED) cannot transition again.
 */
export const VALID_PAYOUT_TRANSITIONS: Record<PayoutStatus, PayoutStatus[]> = {
  PENDING_VERIFICATION: ["UNDER_VERIFICATION", "VERIFIED", "REJECTED"],
  UNDER_VERIFICATION: ["VERIFIED", "REJECTED"],
  VERIFIED: ["APPROVED", "REJECTED"],
  APPROVED: ["CONFIRMED", "FAILED", "REJECTED"],
  PENDING: ["UNDER_VERIFICATION", "VERIFIED", "PROCESSING", "REJECTED"],
  PROCESSING: ["PAID", "CONFIRMED", "FAILED", "REJECTED"],
  CONFIRMED: [],
  PAID: [],
  FAILED: [],
  REJECTED: [],
};

export function validatePayoutTransition(current: PayoutStatus, next: PayoutStatus): void {
  const allowed = VALID_PAYOUT_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new PayoutServiceError(
      `Invalid payout status transition from ${current} to ${next}`,
      "INVALID_PAYOUT_STATUS_TRANSITION",
      400
    );
  }
}

export interface SanitizedPayoutDetails {
  id: string;
  userId?: string;
  payoutMethod: "BANK" | "UPI";
  accountHolderName: string | null;
  accountNumberMasked: string | null;
  accountNumberLast4: string | null;
  ifscCode: string | null;
  bankName: string | null;
  panMasked: string | null;
  panLast4: string | null;
  upiId: string | null;
  upiIdMasked: string | null;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  rejectionReasonCode: PayoutRejectionReason | null;
  rejectionReasonDetails: string | null;
  verifiedByAdminId: string | null;
  verifiedAt: Date | null;
  bankDetailsUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function decryptIfEncrypted(value: string | null | undefined): string | null {
  if (!value) return null;
  if (isEncryptedPayload(value)) {
    try {
      return decryptSensitive(value);
    } catch {
      return null;
    }
  }
  return value;
}

function assertNoActiveBankCooldown(details: {
  bankDetailsUpdatedAt: Date | null;
  createdAt: Date;
}): void {
  const cooldownHours = getPayoutDetailsCooldownHours();
  if (cooldownHours <= 0) return;

  const changedAt = details.bankDetailsUpdatedAt ?? details.createdAt;
  const cooldownEndsAt = new Date(changedAt.getTime() + cooldownHours * 3600 * 1000);
  const now = new Date();
  if (now < cooldownEndsAt) {
    const remainingMinutes = Math.ceil((cooldownEndsAt.getTime() - now.getTime()) / 60000);
    throw new PayoutServiceError(
      `Bank details changed recently. Blocked during ${cooldownHours}h cooldown (${remainingMinutes} minutes remaining).`,
      "COOLDOWN_ACTIVE",
      409
    );
  }
}

function assertCheckerDistinctFromApprover(
  payout: {
    approvedByAdminId: string | null;
  },
  actorAdminId: string,
  verb: string
): void {
  if (payout.approvedByAdminId && payout.approvedByAdminId === actorAdminId) {
    throw new PayoutServiceError(
      `Maker-checker violation: the admin who approved this payout cannot ${verb} settlement`,
      "MAKER_CHECKER_VIOLATION",
      403
    );
  }
}

function formatSanitizedPayoutDetails(
  details: {
    id: string;
    userId: string;
    payoutMethod: "BANK" | "UPI";
    accountHolderName: string | null;
    accountNumberLast4: string | null;
    ifscCode: string | null;
    bankName: string | null;
    panLast4: string | null;
    upiId: string | null;
    status: "PENDING" | "VERIFIED" | "REJECTED";
    rejectionReasonCode: PayoutRejectionReason | null;
    rejectionReasonDetails: string | null;
    verifiedByAdminId: string | null;
    verifiedAt: Date | null;
    bankDetailsUpdatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
  plainAccountOverride?: string | null,
  plainUpiOverride?: string | null
): SanitizedPayoutDetails {
  const decryptedUpi = plainUpiOverride ?? decryptIfEncrypted(details.upiId);
  const maskedUpi = decryptedUpi ? maskUpiId(decryptedUpi) : null;

  return {
    id: details.id,
    userId: details.userId,
    payoutMethod: details.payoutMethod,
    accountHolderName: details.accountHolderName,
    accountNumberMasked: details.accountNumberLast4
      ? maskAccountNumber(plainAccountOverride || details.accountNumberLast4)
      : null,
    accountNumberLast4: details.accountNumberLast4,
    ifscCode: details.ifscCode,
    bankName: details.bankName,
    panMasked: details.panLast4 ? maskPan(details.panLast4) : null,
    panLast4: details.panLast4,
    upiId: maskedUpi,
    upiIdMasked: maskedUpi,
    status: details.status,
    rejectionReasonCode: details.rejectionReasonCode,
    rejectionReasonDetails: details.rejectionReasonDetails,
    verifiedByAdminId: details.verifiedByAdminId,
    verifiedAt: details.verifiedAt,
    bankDetailsUpdatedAt: details.bankDetailsUpdatedAt,
    createdAt: details.createdAt,
    updatedAt: details.updatedAt,
  };
}

function assertNotSelfAction(ownerUserId: string, actorAdminId: string, verb: string): void {
  if (ownerUserId === actorAdminId) {
    throw new PayoutServiceError(
      `Administrators cannot ${verb} their own payout records`,
      "SELF_ACTION_FORBIDDEN",
      403
    );
  }
}

export async function getPayoutDetails(
  userId: string
): Promise<SanitizedPayoutDetails | null> {
  const details = await prisma.payoutDetails.findUnique({
    where: { userId },
  });
  if (!details) return null;
  return formatSanitizedPayoutDetails(details);
}

export async function savePayoutDetails(
  userId: string,
  input: PayoutDetailsInput
): Promise<SanitizedPayoutDetails> {
  if (input.payoutMethod === "UPI" && !isLegacyUpiEnabled()) {
    throw new PayoutServiceError(
      "UPI payouts are deprecated. Please configure bank transfer details with PAN.",
      "LEGACY_UPI_DISABLED",
      400
    );
  }

  let encryptedAccountNumber: string | null = null;
  let bankAccountHash: string | null = null;
  let accountNumberLast4: string | null = null;
  let encryptedPan: string | null = null;
  let panHash: string | null = null;
  let panLast4: string | null = null;
  let encryptedUpiId: string | null = null;
  const encryptionKeyVersion = getActiveEncryptionKeyVersion();

  if (input.payoutMethod === "BANK") {
    if (input.accountNumber) {
      encryptedAccountNumber = encryptSensitive(input.accountNumber, encryptionKeyVersion);
      accountNumberLast4 = input.accountNumber.slice(-4);
      if (input.ifscCode) {
        bankAccountHash = computeBankAccountBlindIndex(input.ifscCode, input.accountNumber);
      }
    }
    if (input.pan) {
      encryptedPan = encryptSensitive(input.pan, encryptionKeyVersion);
      panHash = computePanBlindIndex(input.pan);
      panLast4 = input.pan.slice(-4).toUpperCase();
    }
  } else if (input.payoutMethod === "UPI" && input.upiId) {
    encryptedUpiId = encryptSensitive(input.upiId, encryptionKeyVersion);
  }

  const now = new Date();

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (wallet) {
        await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${wallet.id} FOR UPDATE`;
      }

      const activePayouts = await tx.payout.count({
        where: {
          userId,
          status: {
            in: [
              "PENDING",
              "PROCESSING",
              "PENDING_VERIFICATION",
              "UNDER_VERIFICATION",
              "VERIFIED",
              "APPROVED",
            ],
          },
        },
      });
      if (activePayouts > 0) {
        throw new PayoutServiceError(
          "Cannot modify payout details while an active withdrawal request is in progress",
          "ACTIVE_PAYOUT_BLOCKS_DETAILS_UPDATE",
          409
        );
      }

      const duplicateFilters: Prisma.PayoutDetailsWhereInput[] = [];
      if (bankAccountHash) duplicateFilters.push({ bankAccountHash });
      if (panHash) duplicateFilters.push({ panHash });

      if (duplicateFilters.length > 0) {
        const duplicate = await tx.payoutDetails.findFirst({
          where: {
            userId: { not: userId },
            OR: duplicateFilters,
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new PayoutServiceError(
            "These bank account or PAN details are already registered to another account",
            "DUPLICATE_ACCOUNT",
            409
          );
        }
      }

      const methodFields =
        input.payoutMethod === "BANK"
          ? {
              payoutMethod: "BANK" as const,
              accountHolderName: input.accountHolderName ?? null,
              encryptedAccountNumber,
              bankAccountHash,
              accountNumberLast4,
              ifscCode: input.ifscCode ?? null,
              bankName: input.bankName ?? null,
              encryptedPan,
              panHash,
              panLast4,
              upiId: null,
              encryptionKeyVersion,
            }
          : {
              payoutMethod: "UPI" as const,
              accountHolderName: input.accountHolderName ?? null,
              encryptedAccountNumber: null,
              bankAccountHash: null,
              accountNumberLast4: null,
              ifscCode: null,
              bankName: null,
              encryptedPan: null,
              panHash: null,
              panLast4: null,
              upiId: encryptedUpiId,
              encryptionKeyVersion,
            };

      return tx.payoutDetails.upsert({
        where: { userId },
        create: {
          userId,
          ...methodFields,
          status: "PENDING",
          rejectionReasonCode: null,
          rejectionReasonDetails: null,
          verifiedByAdminId: null,
          verifiedAt: null,
          bankDetailsUpdatedAt: now,
        },
        update: {
          ...methodFields,
          status: "PENDING",
          rejectionReasonCode: null,
          rejectionReasonDetails: null,
          verifiedByAdminId: null,
          verifiedAt: null,
          bankDetailsUpdatedAt: now,
        },
      });
    }, INTERACTIVE_TX_OPTIONS);
  } catch (err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new PayoutServiceError(
        "These bank account or PAN details are already registered to another account",
        "DUPLICATE_ACCOUNT",
        409
      );
    }
    throw err;
  }

  return formatSanitizedPayoutDetails(
    updated,
    input.accountNumber ?? null,
    input.payoutMethod === "UPI" ? input.upiId ?? null : null
  );
}

/**
 * Admin: List user PayoutDetails for KYC verification review.
 */
export async function listPayoutDetailsForAdmin(query: AdminPayoutDetailsQueryInput) {
  const where: Prisma.PayoutDetailsWhereInput = {};
  if (query.status) where.status = query.status;

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, rows] = await Promise.all([
    prisma.payoutDetails.count({ where }),
    prisma.payoutDetails.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true, mobileNumber: true } },
        verifiedByAdmin: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  return {
    payoutDetails: rows.map((d) => ({
      ...formatSanitizedPayoutDetails(d),
      user: d.user,
      verifiedByAdmin: d.verifiedByAdmin,
    })),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Admin: Verify user's bank & PAN PayoutDetails (status -> VERIFIED).
 * Deliberately preserves bankDetailsUpdatedAt so verification never resets cooldown.
 */
export async function verifyPayoutDetails(payoutDetailsId: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PayoutDetails" WHERE id = ${payoutDetailsId} FOR UPDATE`;
    const existing = await tx.payoutDetails.findUnique({ where: { id: payoutDetailsId } });
    if (!existing) {
      throw new PayoutServiceError("Payout details record not found", "PAYOUT_DETAILS_NOT_FOUND", 404);
    }
    assertNotSelfAction(existing.userId, adminId, "verify");

    if (existing.payoutMethod === "UPI" && !isLegacyUpiEnabled()) {
      throw new PayoutServiceError(
        "Legacy UPI payout details cannot be verified while UPI is disabled",
        "LEGACY_UPI_DISABLED",
        400
      );
    }

    if (
      existing.payoutMethod === "BANK" &&
      (!existing.encryptedAccountNumber || !existing.ifscCode || !existing.encryptedPan)
    ) {
      throw new PayoutServiceError(
        "Bank account number, IFSC code, and PAN are mandatory before verification",
        "PAYOUT_DETAILS_INCOMPLETE",
        400
      );
    }

    const updated = await tx.payoutDetails.update({
      where: { id: payoutDetailsId },
      data: {
        status: "VERIFIED",
        rejectionReasonCode: null,
        rejectionReasonDetails: null,
        verifiedByAdminId: adminId,
        verifiedAt: new Date(),
      },
    });

    return formatSanitizedPayoutDetails(updated);
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Admin: Reject user's PayoutDetails with structured PayoutRejectionReason enum.
 */
export async function rejectPayoutDetails(
  payoutDetailsId: string,
  adminId: string,
  input: AdminPayoutDetailsRejectInput
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PayoutDetails" WHERE id = ${payoutDetailsId} FOR UPDATE`;
    const existing = await tx.payoutDetails.findUnique({ where: { id: payoutDetailsId } });
    if (!existing) {
      throw new PayoutServiceError("Payout details record not found", "PAYOUT_DETAILS_NOT_FOUND", 404);
    }
    assertNotSelfAction(existing.userId, adminId, "reject");

    const updated = await tx.payoutDetails.update({
      where: { id: payoutDetailsId },
      data: {
        status: "REJECTED",
        rejectionReasonCode: input.reasonCode,
        rejectionReasonDetails: input.reasonDetails ?? null,
        verifiedByAdminId: adminId,
        verifiedAt: new Date(),
      },
    });

    return formatSanitizedPayoutDetails(updated);
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Creates a withdrawal request.
 * Debits Wallet immediately inside an interactive transaction under Wallet row lock
 * and records Payout in initial PENDING_VERIFICATION status.
 */
export async function createWithdrawalRequest(params: {
  userId: string;
  input: WithdrawalRequestInput;
}) {
  if (params.input.payoutMethod === "UPI" && !isLegacyUpiEnabled()) {
    throw new PayoutServiceError(
      "UPI withdrawals are deprecated. Only bank transfer payouts are supported.",
      "LEGACY_UPI_DISABLED",
      400
    );
  }

  let amount: Prisma.Decimal;
  try {
    amount = new Prisma.Decimal(params.input.amount);
  } catch {
    throw new PayoutServiceError("Invalid withdrawal amount", "INVALID_AMOUNT", 400);
  }

  if (!amount.isFinite() || amount.decimalPlaces() > 2) {
    throw new PayoutServiceError(
      "Withdrawal amount must be a finite number with at most 2 decimal places",
      "INVALID_AMOUNT_PRECISION",
      400
    );
  }

  if (amount.lessThan(MIN_WITHDRAWAL_AMOUNT)) {
    throw new PayoutServiceError(
      `Minimum withdrawal amount is ₹${MIN_WITHDRAWAL_AMOUNT.toFixed(2)}`,
      "BELOW_MINIMUM_THRESHOLD",
      400
    );
  }
  if (amount.greaterThan(MAX_WITHDRAWAL_AMOUNT)) {
    throw new PayoutServiceError(
      `Maximum withdrawal amount is ₹${MAX_WITHDRAWAL_AMOUNT.toFixed(2)}`,
      "EXCEEDS_MAXIMUM_THRESHOLD",
      400
    );
  }

  // Upfront Idempotency Check
  const existingPayout = await prisma.payout.findUnique({
    where: { idempotencyKey: params.input.idempotencyKey },
    include: { transactions: true },
  });
  if (existingPayout) {
    if (existingPayout.userId !== params.userId) {
      throw new PayoutServiceError(
        "Idempotency key already used by another account",
        "IDEMPOTENCY_KEY_COLLISION",
        409
      );
    }
    if (!existingPayout.amount.equals(amount)) {
      throw new PayoutServiceError(
        "Idempotency key already used with a different withdrawal amount",
        "IDEMPOTENCY_PAYLOAD_MISMATCH",
        409
      );
    }
    return { payout: existingPayout, isDuplicate: true };
  }

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { userId: params.userId } });
      if (!wallet) {
        throw new PayoutServiceError("User wallet not found", "WALLET_NOT_FOUND", 404);
      }
      await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${wallet.id} FOR UPDATE`;

      const lockedWallet = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });

      const lockedExisting = await tx.payout.findUnique({
        where: { idempotencyKey: params.input.idempotencyKey },
        include: { transactions: true },
      });
      if (lockedExisting) {
        if (lockedExisting.userId !== params.userId) {
          throw new PayoutServiceError(
            "Idempotency key already used by another account",
            "IDEMPOTENCY_KEY_COLLISION",
            409
          );
        }
        if (!lockedExisting.amount.equals(amount)) {
          throw new PayoutServiceError(
            "Idempotency key already used with a different withdrawal amount",
            "IDEMPOTENCY_PAYLOAD_MISMATCH",
            409
          );
        }
        return { payout: lockedExisting, isDuplicate: true };
      }

      const user = await tx.user.findUnique({
        where: { id: params.userId },
        select: { id: true, name: true, email: true, mobileNumber: true },
      });
      if (!user || !user.name?.trim() || !user.email?.trim() || !user.mobileNumber?.trim()) {
        throw new PayoutServiceError(
          "Full name, email, and verified mobile number are required before requesting a withdrawal",
          "PROFILE_INCOMPLETE",
          400
        );
      }

      const lockedPayoutDetails = await tx.payoutDetails.findUnique({
        where: { userId: params.userId },
      });
      if (!lockedPayoutDetails || lockedPayoutDetails.status !== "VERIFIED") {
        throw new PayoutServiceError(
          `Payout details must be VERIFIED before requesting a withdrawal (current status: ${lockedPayoutDetails?.status ?? "MISSING"})`,
          lockedPayoutDetails ? "PAYOUT_DETAILS_NOT_VERIFIED" : "PAYOUT_DETAILS_MISSING",
          400
        );
      }

      if (lockedPayoutDetails.payoutMethod === "UPI" && !isLegacyUpiEnabled()) {
        throw new PayoutServiceError(
          "Legacy UPI payout details cannot be used while UPI is disabled. Please update bank details.",
          "LEGACY_UPI_DISABLED",
          400
        );
      }

      if (
        params.input.payoutMethod &&
        params.input.payoutMethod !== lockedPayoutDetails.payoutMethod
      ) {
        throw new PayoutServiceError(
          `Requested payout method (${params.input.payoutMethod}) does not match verified payout details (${lockedPayoutDetails.payoutMethod})`,
          "PAYOUT_METHOD_MISMATCH",
          400
        );
      }

      if (
        lockedPayoutDetails.payoutMethod === "BANK" &&
        (!lockedPayoutDetails.encryptedAccountNumber ||
          !lockedPayoutDetails.ifscCode ||
          !lockedPayoutDetails.encryptedPan)
      ) {
        throw new PayoutServiceError(
          "Complete bank account number, IFSC code, and PAN are required for bank withdrawal",
          "PAYOUT_DETAILS_INCOMPLETE",
          400
        );
      }

      // AUD-10b: Fail fast before wallet debit if bank details were recently modified
      assertNoActiveBankCooldown(lockedPayoutDetails);

      const decryptedUpi = decryptIfEncrypted(lockedPayoutDetails.upiId);
      const destinationMasked =
        lockedPayoutDetails.payoutMethod === "UPI"
          ? decryptedUpi
            ? maskUpiId(decryptedUpi) || "UPI"
            : "UPI"
          : `${lockedPayoutDetails.bankName || "Bank"} ****${lockedPayoutDetails.accountNumberLast4 || ""}`;

      if (lockedWallet.debtBalance.greaterThan(0)) {
        throw new PayoutServiceError(
          `Cannot withdraw while an outstanding debt balance exists (₹${lockedWallet.debtBalance.toFixed(2)}). Outstanding debts must be settled first.`,
          "OUTSTANDING_DEBT_BLOCKS_WITHDRAWAL",
          400
        );
      }

      if (lockedWallet.availableBalance.lessThan(amount)) {
        throw new PayoutServiceError(
          `Insufficient withdrawable balance (Available: ₹${lockedWallet.availableBalance.toFixed(2)}, Requested: ₹${amount.toFixed(2)})`,
          "INSUFFICIENT_BALANCE",
          400
        );
      }

      const debitTx = await debitWallet({
        userId: params.userId,
        amount,
        category: "PAYOUT",
        description: `Withdrawal request to ${destinationMasked}`,
        idempotencyKey: `tx:payout:${params.input.idempotencyKey}`,
        tx,
      });

      const payout = await tx.payout.create({
        data: {
          userId: params.userId,
          walletId: wallet.id,
          amount,
          status: "PENDING_VERIFICATION",
          payoutMethod: lockedPayoutDetails.payoutMethod,
          destinationMasked,
          panLast4: lockedPayoutDetails.panLast4,
          provider: "MANUAL",
          idempotencyKey: params.input.idempotencyKey,
        },
      });

      await tx.walletTransaction.update({
        where: { id: debitTx.id },
        data: { payoutId: payout.id },
      });

      return { payout, isDuplicate: false };
    }, INTERACTIVE_TX_OPTIONS);

    if (!txResult.isDuplicate) {
      const amountStr = txResult.payout.amount.toFixed(2);
      await notifyWithdrawalRequested({
        userId: txResult.payout.userId,
        payoutId: txResult.payout.id,
        amount: amountStr,
        destinationMasked: txResult.payout.destinationMasked,
      });

      const threshold = getAdminLargeWithdrawalThreshold();
      if (txResult.payout.amount.greaterThanOrEqualTo(threshold)) {
        await alertAdminLargeWithdrawal({
          payoutId: txResult.payout.id,
          userId: txResult.payout.userId,
          amount: amountStr,
          payoutMethod: txResult.payout.payoutMethod,
          destinationMasked: txResult.payout.destinationMasked,
          threshold: threshold.toFixed(2),
        });
      }
    }

    return txResult;
  } catch (err: unknown) {
    if (err instanceof Error) {
      if (err.message === "Transaction idempotency key belongs to another wallet") {
        throw new PayoutServiceError(
          "Idempotency key already used by another account",
          "IDEMPOTENCY_KEY_COLLISION",
          409
        );
      }
      if (err.message === "Transaction idempotency key payload mismatch") {
        throw new PayoutServiceError(
          "Idempotency key already used with a different withdrawal amount",
          "IDEMPOTENCY_PAYLOAD_MISMATCH",
          409
        );
      }
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const concurrentPayout = await prisma.payout.findUnique({
        where: { idempotencyKey: params.input.idempotencyKey },
        include: { transactions: true },
      });
      if (concurrentPayout) {
        if (concurrentPayout.userId !== params.userId) {
          throw new PayoutServiceError(
            "Idempotency key already used by another account",
            "IDEMPOTENCY_KEY_COLLISION",
            409
          );
        }
        if (!concurrentPayout.amount.equals(amount)) {
          throw new PayoutServiceError(
            "Idempotency key already used with a different withdrawal amount",
            "IDEMPOTENCY_PAYLOAD_MISMATCH",
            409
          );
        }
        return { payout: concurrentPayout, isDuplicate: true };
      }
    }
    throw err;
  }
}

/**
 * Step A (Verification Claim): PENDING_VERIFICATION -> UNDER_VERIFICATION
 */
export async function startPayoutVerification(payoutId: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }
    assertNotSelfAction(payout.userId, adminId, "verify");
    validatePayoutTransition(payout.status, "UNDER_VERIFICATION");

    return tx.payout.update({
      where: { id: payoutId },
      data: {
        status: "UNDER_VERIFICATION",
        verifiedByAdminId: adminId,
      },
    });
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Step B (Verification Complete): PENDING_VERIFICATION | UNDER_VERIFICATION -> VERIFIED
 */
export async function verifyPayout(payoutId: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }
    assertNotSelfAction(payout.userId, adminId, "verify");
    validatePayoutTransition(payout.status, "VERIFIED");

    const details = await tx.payoutDetails.findUnique({ where: { userId: payout.userId } });
    if (!details || details.status !== "VERIFIED") {
      throw new PayoutServiceError(
        "User payout details must be VERIFIED prior to verifying payout",
        "PAYOUT_DETAILS_NOT_VERIFIED",
        400
      );
    }

    return tx.payout.update({
      where: { id: payoutId },
      data: {
        status: "VERIFIED",
        verifiedByAdminId: adminId,
        verifiedAt: new Date(),
      },
    });
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Maker Approval: VERIFIED -> APPROVED (enforces bank-details cooldown window).
 * Also supports legacy PENDING -> PROCESSING for historical compatibility.
 */
export async function approvePayout(payoutId: string, adminId: string) {
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }
    assertNotSelfAction(payout.userId, adminId, "approve");

    if (payout.provider.toUpperCase() !== "MANUAL") {
      throw new PayoutServiceError(
        `Payout is managed by external provider (${payout.provider})`,
        "PROVIDER_MANAGED_PAYOUT",
        400
      );
    }

    const targetStatus: PayoutStatus = payout.status === "PENDING" ? "PROCESSING" : "APPROVED";
    validatePayoutTransition(payout.status, targetStatus);

    const details = await tx.payoutDetails.findUnique({ where: { userId: payout.userId } });
    if (!details || details.status !== "VERIFIED") {
      throw new PayoutServiceError(
        "User payout details are no longer VERIFIED",
        "PAYOUT_DETAILS_NOT_VERIFIED",
        400
      );
    }

    if (details.payoutMethod === "UPI" && !isLegacyUpiEnabled()) {
      throw new PayoutServiceError(
        "Legacy UPI payout cannot be approved while UPI is disabled",
        "LEGACY_UPI_DISABLED",
        400
      );
    }

    // Defense-in-depth cooldown check before approval
    assertNoActiveBankCooldown(details);

    const initResult = await manualPayoutProvider.initiatePayout({
      payoutId: payout.id,
      userId: payout.userId,
      amount: payout.amount.toFixed(2),
      destination: { payoutMethod: payout.payoutMethod },
    });

    const now = new Date();
    return tx.payout.update({
      where: { id: payoutId },
      data: {
        status: targetStatus,
        providerReference: initResult.providerReference,
        approvedByAdminId: adminId,
        approvedAt: now,
        processedByAdminId: adminId,
        processedAt: now,
      },
    });
  }, INTERACTIVE_TX_OPTIONS);

  await notifyWithdrawalApproved({
    userId: updated.userId,
    payoutId: updated.id,
    amount: updated.amount.toFixed(2),
    destinationMasked: updated.destinationMasked,
  });

  return updated;
}

/**
 * Authorized Bank CSV Export with row-level FOR UPDATE locking and atomic PayoutExportLog audit.
 * Re-export is permitted on APPROVED payouts; every export increments exportCount and creates a PayoutExportLog.
 */
export async function exportApprovedPayoutsCsv(
  adminId: string,
  input: AdminExportPayoutsInput
) {
  return prisma.$transaction(async (tx) => {
    const requestedIds = input.payoutIds ? [...new Set(input.payoutIds)].sort() : null;

    // Acquire deterministic FOR UPDATE row locks inside transaction before building CSV
    let lockedIds: string[];
    if (requestedIds && requestedIds.length > 0) {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Payout"
        WHERE id IN (${Prisma.join(requestedIds)})
        ORDER BY id ASC
        FOR UPDATE
      `;
      lockedIds = lockedRows.map((r) => r.id);
      if (lockedIds.length !== requestedIds.length) {
        throw new PayoutServiceError(
          "One or more requested payout IDs were not found",
          "PAYOUT_NOT_FOUND",
          404
        );
      }
    } else {
      const lockedRows = input.onlyUnexported
        ? await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "Payout"
            WHERE status = 'APPROVED' AND "exportedAt" IS NULL
            ORDER BY id ASC
            FOR UPDATE
          `
        : await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "Payout"
            WHERE status = 'APPROVED'
            ORDER BY id ASC
            FOR UPDATE
          `;
      lockedIds = lockedRows.map((r) => r.id);
    }

    if (lockedIds.length === 0) {
      throw new PayoutServiceError(
        "No APPROVED payouts eligible for CSV export",
        "NO_EXPORTABLE_PAYOUTS",
        404
      );
    }

    const payouts = await tx.payout.findMany({
      where: { id: { in: lockedIds } },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            mobileNumber: true,
            payoutDetails: true,
          },
        },
      },
    });

    const batchCode = `EXP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date();
    let totalAmount = new Prisma.Decimal("0.00");
    const csvRows: PayoutCsvRow[] = [];
    const reexportedIds: string[] = [];

    for (const p of payouts) {
      if (p.status !== "APPROVED") {
        throw new PayoutServiceError(
          `Payout ${p.id} is in status ${p.status}; only APPROVED payouts can be exported`,
          "INVALID_EXPORT_STATE",
          400
        );
      }
      if (p.payoutMethod !== "BANK") {
        throw new PayoutServiceError(
          `Payout ${p.id} is non-BANK (${p.payoutMethod}) and cannot be included in bank export`,
          "INVALID_EXPORT_METHOD",
          400
        );
      }

      if (p.exportCount > 0 || p.exportedAt !== null) {
        reexportedIds.push(p.id);
      }

      const pd = p.user?.payoutDetails;
      if (!pd || pd.status !== "VERIFIED" || !pd.encryptedAccountNumber || !pd.ifscCode || !pd.encryptedPan) {
        throw new PayoutServiceError(
          `Payout ${p.id} lacks verified encrypted bank/PAN details`,
          "PAYOUT_DETAILS_INCOMPLETE",
          400
        );
      }

      const plainAccountNumber = decryptSensitive(pd.encryptedAccountNumber);
      const plainPan = decryptSensitive(pd.encryptedPan);

      totalAmount = totalAmount.plus(p.amount);
      csvRows.push({
        payoutId: p.id,
        batchCode,
        fullName: pd.accountHolderName || p.user.name || "",
        email: p.user.email,
        phone: p.user.mobileNumber || "",
        bankAccountNumber: plainAccountNumber,
        ifscCode: pd.ifscCode,
        bankName: pd.bankName || "",
        pan: plainPan,
        amount: p.amount.toFixed(2),
        currency: "INR",
        approvedAt: (p.approvedAt ?? p.updatedAt).toISOString(),
      });
    }

    if (reexportedIds.length > 0 && !input.force) {
      throw new PayoutServiceError(
        `${reexportedIds.length} payout(s) have already been exported previously. Pass force: true to confirm an audited re-export.`,
        "REEXPORT_CONFIRMATION_REQUIRED",
        409
      );
    }

    const { csv, sha256 } = generatePayoutExportCsv(csvRows);
    const orderedExportIds = payouts.map((p) => p.id);
    const forcedReexport = reexportedIds.length > 0;
    const auditNoteMarker = forcedReexport
      ? `[FORCED_REEXPORT count=${reexportedIds.length} ids=${reexportedIds.join(",")}]`
      : null;
    const combinedNotes = [input.notes, auditNoteMarker].filter(Boolean).join(" | ") || null;

    await tx.payout.updateMany({
      where: { id: { in: orderedExportIds } },
      data: {
        exportedAt: now,
        exportedByAdminId: adminId,
        exportBatchId: batchCode,
        exportCount: { increment: 1 },
      },
    });

    const exportLog = await tx.payoutExportLog.create({
      data: {
        batchCode,
        exportedByAdminId: adminId,
        payoutIds: orderedExportIds,
        rowCount: orderedExportIds.length,
        totalAmount,
        fileChecksum: sha256,
        notes: combinedNotes,
      },
    });

    return {
      csv,
      batchCode,
      exportLogId: exportLog.id,
      rowCount: exportLog.rowCount,
      totalAmount: exportLog.totalAmount.toFixed(2),
      checksum: sha256,
      payoutIds: orderedExportIds,
      exportedAt: now.toISOString(),
      forcedReexport,
      reexportedCount: reexportedIds.length,
    };
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Checker Finance Confirmation: APPROVED -> CONFIRMED (requires non-empty unique UTR).
 * Strictly enforces Maker-Checker at API + service + DB level: confirmedByAdminId !== approvedByAdminId.
 */
export async function confirmPayout(payoutId: string, checkerAdminId: string, utr: string) {
  const cleanUtr = utr.trim();
  if (!cleanUtr) {
    throw new PayoutServiceError("UTR reference is mandatory for payout confirmation", "UTR_REQUIRED", 400);
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
      const payout = await tx.payout.findUnique({ where: { id: payoutId } });
      if (!payout) {
        throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
      }

      assertNotSelfAction(payout.userId, checkerAdminId, "confirm");
      assertCheckerDistinctFromApprover(payout, checkerAdminId, "confirm");

      if (payout.provider.toUpperCase() !== "MANUAL") {
        throw new PayoutServiceError(
          `Payout is managed by external provider (${payout.provider})`,
          "PROVIDER_MANAGED_PAYOUT",
          400
        );
      }

      validatePayoutTransition(payout.status, "CONFIRMED");

      const now = new Date();
      return tx.payout.update({
        where: { id: payoutId },
        data: {
          status: "CONFIRMED",
          utr: cleanUtr,
          providerReference: cleanUtr,
          confirmedByAdminId: checkerAdminId,
          confirmedAt: now,
          processedByAdminId: checkerAdminId,
          processedAt: now,
        },
      });
    }, INTERACTIVE_TX_OPTIONS);
  } catch (err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new PayoutServiceError(
        `UTR '${cleanUtr}' has already been used to confirm another payout`,
        "DUPLICATE_UTR",
        409
      );
    }
    throw err;
  }

  await notifyWithdrawalCompleted({
    userId: updated.userId,
    payoutId: updated.id,
    amount: updated.amount.toFixed(2),
    providerReference: updated.utr ?? updated.providerReference,
  });

  return updated;
}

/**
 * Legacy completion helper preserved for backward-compatible routes; also enforces 2-actor maker-checker
 * segregation (approvedByAdminId !== confirmedByAdminId) and duplicate-UTR P2002 error mapping.
 */
export async function completePayout(
  payoutId: string,
  adminId: string,
  providerReference: string
) {
  const cleanRef = providerReference.trim();
  if (!/^[A-Za-z0-9\-_]{6,64}$/.test(cleanRef)) {
    throw new PayoutServiceError(
      "UTR / provider reference must be 6-64 alphanumeric characters, hyphens, or underscores",
      "INVALID_UTR_FORMAT",
      400
    );
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
      const payout = await tx.payout.findUnique({ where: { id: payoutId } });
      if (!payout) {
        throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
      }
      assertNotSelfAction(payout.userId, adminId, "complete");
      assertCheckerDistinctFromApprover(payout, adminId, "complete");

      if (payout.provider.toUpperCase() !== "MANUAL") {
        throw new PayoutServiceError(
          `Payout is managed by external provider (${payout.provider})`,
          "PROVIDER_MANAGED_PAYOUT",
          400
        );
      }

      const nextStatus: PayoutStatus = payout.status === "APPROVED" ? "CONFIRMED" : "PAID";
      validatePayoutTransition(payout.status, nextStatus);

      const now = new Date();
      return tx.payout.update({
        where: { id: payoutId },
        data: {
          status: nextStatus,
          utr: cleanRef,
          providerReference: cleanRef,
          confirmedByAdminId: adminId,
          confirmedAt: now,
          processedByAdminId: adminId,
          processedAt: now,
        },
      });
    }, INTERACTIVE_TX_OPTIONS);
  } catch (err: unknown) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new PayoutServiceError(
        `UTR '${cleanRef}' has already been used to confirm another payout`,
        "DUPLICATE_UTR",
        409
      );
    }
    throw err;
  }

  await notifyWithdrawalCompleted({
    userId: updated.userId,
    payoutId: updated.id,
    amount: updated.amount.toFixed(2),
    providerReference: updated.providerReference,
  });

  return updated;
}

/**
 * Checker Finance Failure (APPROVED -> FAILED):
 * Reuses shared atomic, idempotent restoreWalletForPayoutReversal() under Wallet FOR UPDATE lock.
 * Safe and idempotent on repeated retries of an already-FAILED payout.
 */
export async function failPayout(
  payoutId: string,
  checkerAdminId: string,
  reason: string,
  reasonCode: PayoutRejectionReason = "BANK_TRANSFER_REJECTED"
) {
  const txOutcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }
    assertNotSelfAction(payout.userId, checkerAdminId, "fail");
    assertCheckerDistinctFromApprover(payout, checkerAdminId, "fail");

    if (payout.status === "FAILED") {
      return { payout, isDuplicate: true };
    }

    validatePayoutTransition(payout.status, "FAILED");

    await restoreWalletForPayoutReversal({
      tx,
      walletId: payout.walletId,
      payoutId: payout.id,
      amount: payout.amount,
      idempotencyKey: `payout_refund:${payout.id}`,
      description: `Payout settlement failed (${reasonCode}): ${reason}`,
    });

    const now = new Date();
    const updated = await tx.payout.update({
      where: { id: payoutId },
      data: {
        status: "FAILED",
        failureReason: reason,
        rejectionReasonCode: reasonCode,
        confirmedByAdminId: checkerAdminId,
        confirmedAt: now,
        processedByAdminId: checkerAdminId,
        processedAt: now,
      },
    });

    return { payout: updated, isDuplicate: false };
  }, INTERACTIVE_TX_OPTIONS);

  if (!txOutcome.isDuplicate) {
    await notifyWithdrawalFailed({
      userId: txOutcome.payout.userId,
      payoutId: txOutcome.payout.id,
      amount: txOutcome.payout.amount.toFixed(2),
      reason: txOutcome.payout.failureReason,
    });
  }

  return txOutcome;
}

/**
 * Admin rejection (any pre-settlement non-terminal status -> REJECTED).
 * Reuses shared atomic restoreWalletForPayoutReversal() helper.
 */
export async function rejectPayout(
  payoutId: string,
  adminId: string,
  reason: string,
  reasonCode: PayoutRejectionReason = "OTHER"
) {
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }
    assertNotSelfAction(payout.userId, adminId, "reject");

    validatePayoutTransition(payout.status, "REJECTED");

    const refundRes = await restoreWalletForPayoutReversal({
      tx,
      walletId: payout.walletId,
      payoutId: payout.id,
      amount: payout.amount,
      idempotencyKey: `payout_refund:${payout.id}`,
      description: `Withdrawal rejected (${reasonCode}): ${reason}`,
    });

    if (refundRes.isDuplicate) {
      throw new PayoutServiceError(
        "Payout has already been refunded",
        "ALREADY_REFUNDED",
        400
      );
    }

    const now = new Date();
    return tx.payout.update({
      where: { id: payoutId },
      data: {
        status: "REJECTED",
        failureReason: reason,
        rejectionReasonCode: reasonCode,
        processedByAdminId: adminId,
        processedAt: now,
      },
    });
  }, INTERACTIVE_TX_OPTIONS);

  await notifyWithdrawalRejected({
    userId: updated.userId,
    payoutId: updated.id,
    amount: updated.amount.toFixed(2),
    reason: updated.failureReason,
  });

  return updated;
}

/**
 * External payout provider webhook callback stub.
 * Reuses shared restoreWalletForPayoutReversal() on FAILED/REVERSED.
 */
export async function handlePayoutCallback(
  provider: string,
  payload: PayoutCallbackInput
) {
  const upperProvider = provider.toUpperCase();
  const eventKey = `payout_callback:${payload.payoutId}:${payload.providerReferenceId}`;

  const txOutcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payout" WHERE id = ${payload.payoutId} FOR UPDATE`;
    const payout = await tx.payout.findUnique({ where: { id: payload.payoutId } });
    if (!payout) {
      throw new PayoutServiceError("Payout not found", "PAYOUT_NOT_FOUND", 404);
    }

    if (payout.provider.toUpperCase() === "MANUAL") {
      throw new PayoutServiceError(
        "Manual payouts cannot be settled or modified via external webhook callbacks",
        "MANUAL_PROVIDER_WEBHOOK_FORBIDDEN",
        403
      );
    }

    if (payout.provider.toUpperCase() !== upperProvider) {
      throw new PayoutServiceError(
        `Provider mismatch: callback arrived for ${upperProvider}, payout belongs to ${payout.provider}`,
        "PROVIDER_MISMATCH",
        400
      );
    }

    const existingEventTx = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: eventKey },
    });
    if (existingEventTx) {
      return { isDuplicate: true, status: payout.status, notification: null };
    }

    if (payload.status === "SUCCESS") {
      if (payout.status === "PAID" || payout.status === "CONFIRMED") {
        if (payout.providerReference === payload.providerReferenceId) {
          return { isDuplicate: true, status: payout.status, notification: null };
        }
        throw new PayoutServiceError(
          "Payout already marked PAID with a different provider reference",
          "PAYOUT_ALREADY_PAID",
          409
        );
      }

      validatePayoutTransition(payout.status, "PAID");
      const updated = await tx.payout.update({
        where: { id: payout.id },
        data: {
          status: "PAID",
          providerReference: payload.providerReferenceId,
          processedAt: new Date(),
        },
      });
      return {
        isDuplicate: false,
        status: updated.status,
        notification: {
          type: "PAID" as const,
          userId: updated.userId,
          payoutId: updated.id,
          amount: updated.amount.toFixed(2),
          providerReference: updated.providerReference,
        },
      };
    }

    if (payload.status === "FAILED" || payload.status === "REVERSED") {
      if (payout.status === "FAILED" || payout.status === "REJECTED") {
        return { isDuplicate: true, status: payout.status, notification: null };
      }

      validatePayoutTransition(payout.status, "FAILED");

      const refundRes = await restoreWalletForPayoutReversal({
        tx,
        walletId: payout.walletId,
        payoutId: payout.id,
        amount: payout.amount,
        idempotencyKey: eventKey,
        description: `Payout failed (${upperProvider}): ${payload.failureReason || "Provider transaction declined"}`,
      });

      if (refundRes.isDuplicate) {
        return { isDuplicate: true, status: payout.status, notification: null };
      }

      const updated = await tx.payout.update({
        where: { id: payout.id },
        data: {
          status: "FAILED",
          failureReason: payload.failureReason || `Provider callback reported ${payload.status}`,
          rejectionReasonCode: "BANK_TRANSFER_REJECTED",
          providerReference: payload.providerReferenceId,
          processedAt: new Date(),
        },
      });

      return {
        isDuplicate: false,
        status: updated.status,
        notification: {
          type: "FAILED" as const,
          userId: updated.userId,
          payoutId: updated.id,
          amount: updated.amount.toFixed(2),
          reason: updated.failureReason,
        },
      };
    }

    return { isDuplicate: false, status: payout.status, notification: null };
  }, INTERACTIVE_TX_OPTIONS);

  if (!txOutcome.isDuplicate && txOutcome.notification) {
    if (txOutcome.notification.type === "PAID") {
      await notifyWithdrawalCompleted({
        userId: txOutcome.notification.userId,
        payoutId: txOutcome.notification.payoutId,
        amount: txOutcome.notification.amount,
        providerReference: txOutcome.notification.providerReference,
      });
    } else {
      await notifyWithdrawalFailed({
        userId: txOutcome.notification.userId,
        payoutId: txOutcome.notification.payoutId,
        amount: txOutcome.notification.amount,
        reason: txOutcome.notification.reason,
      });
    }
  }

  return {
    isDuplicate: txOutcome.isDuplicate,
    status: txOutcome.status,
  };
}

const ADMIN_PAYOUT_USER_SELECT = {
  id: true,
  name: true,
  email: true,
} as const;

const ADMIN_PAYOUT_RELATIONS = {
  user: { select: { id: true, name: true, email: true, mobileNumber: true } },
  processedByAdmin: { select: ADMIN_PAYOUT_USER_SELECT },
  verifiedByAdmin: { select: ADMIN_PAYOUT_USER_SELECT },
  approvedByAdmin: { select: ADMIN_PAYOUT_USER_SELECT },
  confirmedByAdmin: { select: ADMIN_PAYOUT_USER_SELECT },
  exportedByAdmin: { select: ADMIN_PAYOUT_USER_SELECT },
} as const;

type AdminUserRef = { id: string; name: string | null; email: string } | null;

type PayoutFormatInput = Prisma.PayoutGetPayload<Record<string, never>> & {
  user?: { id: string; name: string | null; email: string; mobileNumber: string | null } | null;
  processedByAdmin?: AdminUserRef;
  verifiedByAdmin?: AdminUserRef;
  approvedByAdmin?: AdminUserRef;
  confirmedByAdmin?: AdminUserRef;
  exportedByAdmin?: AdminUserRef;
};

function formatPayoutRecord(p: PayoutFormatInput, includeAdminDetails: boolean) {
  return {
    id: p.id,
    userId: p.userId,
    ...(includeAdminDetails ? { user: p.user ?? null } : {}),
    amount: p.amount.toFixed(2),
    status: p.status,
    payoutMethod: p.payoutMethod,
    destinationMasked: p.destinationMasked,
    panMasked: p.panLast4 ? maskPan(p.panLast4) : null,
    panLast4: p.panLast4,
    provider: p.provider,
    providerReference: p.providerReference,
    utr: p.utr,
    idempotencyKey: p.idempotencyKey,
    failureReason: p.failureReason,
    rejectionReasonCode: p.rejectionReasonCode,
    ...(includeAdminDetails
      ? {
          processedByAdmin: p.processedByAdmin ?? null,
          verifiedByAdmin: p.verifiedByAdmin ?? null,
          approvedByAdmin: p.approvedByAdmin ?? null,
          confirmedByAdmin: p.confirmedByAdmin ?? null,
          exportedByAdmin: p.exportedByAdmin ?? null,
        }
      : {}),
    verifiedAt: p.verifiedAt,
    approvedAt: p.approvedAt,
    confirmedAt: p.confirmedAt,
    exportedAt: p.exportedAt,
    exportBatchId: p.exportBatchId,
    exportCount: p.exportCount,
    processedAt: p.processedAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/**
 * List payouts with filters and pagination (never exposes raw PAN or bank account number).
 */
export async function listPayouts(
  params: PayoutQueryInput & { includeAdminDetails?: boolean }
) {
  const where: Prisma.PayoutWhereInput = {};
  if (params.status) where.status = params.status;
  if (params.userId) where.userId = params.userId;

  const page = params.page || 1;
  const limit = params.limit || 20;
  const skip = (page - 1) * limit;
  const includeAdmin = Boolean(params.includeAdminDetails);

  const [total, payouts] = await Promise.all([
    prisma.payout.count({ where }),
    includeAdmin
      ? prisma.payout.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: ADMIN_PAYOUT_RELATIONS,
        })
      : prisma.payout.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: "desc" },
        }),
  ]);

  return {
    payouts: payouts.map((p) => formatPayoutRecord(p as PayoutFormatInput, includeAdmin)),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getPayoutById(
  payoutId: string,
  requestingUserId?: string,
  isAdmin: boolean = false
) {
  const p = isAdmin
    ? await prisma.payout.findUnique({
        where: { id: payoutId },
        include: {
          ...ADMIN_PAYOUT_RELATIONS,
          transactions: true,
        },
      })
    : await prisma.payout.findUnique({
        where: { id: payoutId },
        include: {
          transactions: true,
        },
      });

  if (!p) return null;

  if (!isAdmin && (!requestingUserId || p.userId !== requestingUserId)) {
    throw new PayoutServiceError(
      "Unauthorized to view this payout record",
      "FORBIDDEN",
      403
    );
  }

  return {
    ...formatPayoutRecord(p as PayoutFormatInput, isAdmin),
    transactions: p.transactions,
  };
}
