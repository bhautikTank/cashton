import { prisma } from "@/src/lib/prisma";
import { NotificationType, Prisma } from "@/src/generated/prisma/client";
import { send, type EmailSendResult } from "./email.service";
import type { EmailTemplateDataMap } from "./templates";

const DEFAULT_LARGE_WITHDRAWAL_THRESHOLD = "5000.00";
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface NotificationDispatchResult {
  attempted: boolean;
  delivered: boolean;
  skippedDuplicate: boolean;
  notificationLogId?: string;
  providerMessageId?: string;
  error?: string;
}

export function getAdminAlertEmails(): string[] {
  const raw = process.env.ADMIN_ALERT_EMAILS || "";
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0 && BASIC_EMAIL_REGEX.test(entry))
    )
  );
}

export function getAdminLargeWithdrawalThreshold(): Prisma.Decimal {
  const raw = process.env.ADMIN_LARGE_WITHDRAWAL_THRESHOLD?.trim();
  if (!raw) {
    return new Prisma.Decimal(DEFAULT_LARGE_WITHDRAWAL_THRESHOLD);
  }
  try {
    const parsed = new Prisma.Decimal(raw);
    if (parsed.isFinite() && parsed.greaterThan(0)) {
      return parsed;
    }
  } catch {
    // Fall back safely on malformed config so withdrawals never fail
  }
  return new Prisma.Decimal(DEFAULT_LARGE_WITHDRAWAL_THRESHOLD);
}

function isMissingNotificationTableError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2010";
  }
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("NotificationLog") && msg.includes("does not exist");
}

async function resolveUserRecipient(userId: string): Promise<{ email: string; name: string | null } | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  });
}

/**
 * Idempotently dispatches a notification email and records the result in NotificationLog.
 * Designed strictly for post-commit invocation: catches all errors and never throws.
 */
export async function dispatchIdempotentNotification<T extends NotificationType>(params: {
  userId: string | null;
  type: T;
  referenceId: string;
  subject: string;
  data: EmailTemplateDataMap[T];
  recipientOverride?: string | string[];
  skipIdempotency?: boolean;
}): Promise<NotificationDispatchResult> {
  try {
    if (!params.skipIdempotency) {
      try {
        const existingSent = await prisma.notificationLog.findFirst({
          where: {
            userId: params.userId,
            type: params.type,
            referenceId: params.referenceId,
            status: "SENT",
          },
          select: { id: true, providerMessageId: true },
        });

        if (existingSent) {
          return {
            attempted: false,
            delivered: false,
            skippedDuplicate: true,
            notificationLogId: existingSent.id,
            providerMessageId: existingSent.providerMessageId ?? undefined,
          };
        }
      } catch (lookupError: unknown) {
        if (isMissingNotificationTableError(lookupError)) {
          console.warn("[Notification Service] NotificationLog table unavailable; continuing without dedupe.");
        } else {
          console.error("[Notification Service] Idempotency lookup failed:", lookupError);
        }
      }
    }

    let recipients: string[] = [];
    const templateData: Record<string, unknown> = { ...(params.data as Record<string, unknown>) };

    if (params.recipientOverride) {
      recipients = Array.isArray(params.recipientOverride)
        ? params.recipientOverride.map((r) => r.trim()).filter(Boolean)
        : [params.recipientOverride.trim()].filter(Boolean);
    } else if (params.userId) {
      const user = await resolveUserRecipient(params.userId);
      if (!user || !user.email) {
        console.warn(`[Notification Service] User ${params.userId} missing email for ${params.type}.`);
        return {
          attempted: false,
          delivered: false,
          skippedDuplicate: false,
          error: "Recipient email not found",
        };
      }
      recipients = [user.email];
      if (!("name" in templateData) || templateData.name === undefined) {
        templateData.name = user.name;
      }
    } else {
      recipients = getAdminAlertEmails();
      if (recipients.length === 0) {
        if (process.env.NODE_ENV !== "test") {
          console.warn(
            `[Notification Service] Skipping admin alert ${params.type} (${params.referenceId}): ADMIN_ALERT_EMAILS is not configured.`
          );
        }
        return {
          attempted: false,
          delivered: false,
          skippedDuplicate: false,
          error: "ADMIN_ALERT_EMAILS is not configured",
        };
      }
    }

    const sendResult: EmailSendResult = await send(
      recipients,
      params.subject,
      params.type,
      templateData as EmailTemplateDataMap[T]
    );

    const recipientLabel = recipients.join(", ");
    let notificationLogId: string | undefined;

    try {
      const logEntry = await prisma.notificationLog.create({
        data: {
          userId: params.userId,
          type: params.type,
          referenceId: params.referenceId,
          recipient: recipientLabel,
          subject: params.subject,
          status: sendResult.delivered ? "SENT" : "FAILED",
          providerMessageId: sendResult.providerMessageId ?? null,
          errorMessage: sendResult.delivered
            ? null
            : (sendResult.error ?? sendResult.skippedReason ?? "Email delivery failed").slice(0, 1000),
          sentAt: new Date(),
        },
        select: { id: true },
      });
      notificationLogId = logEntry.id;
    } catch (logError: unknown) {
      // Partial unique index violation means a concurrent worker just logged SENT for this key
      if (logError instanceof Prisma.PrismaClientKnownRequestError && logError.code === "P2002") {
        return {
          attempted: true,
          delivered: false,
          skippedDuplicate: true,
        };
      }
      if (!params.skipIdempotency) {
        const concurrentSent = await prisma.notificationLog
          .findFirst({
            where: {
              userId: params.userId,
              type: params.type,
              referenceId: params.referenceId,
              status: "SENT",
            },
            select: { id: true, providerMessageId: true },
          })
          .catch(() => null);
        if (concurrentSent) {
          return {
            attempted: true,
            delivered: false,
            skippedDuplicate: true,
            notificationLogId: concurrentSent.id,
            providerMessageId: concurrentSent.providerMessageId ?? undefined,
          };
        }
      }
      if (!isMissingNotificationTableError(logError)) {
        console.error("[Notification Service] Failed to write NotificationLog:", logError);
      }
    }

    return {
      attempted: true,
      delivered: sendResult.delivered,
      skippedDuplicate: false,
      notificationLogId,
      providerMessageId: sendResult.providerMessageId,
      error: sendResult.error,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[Notification Service] Unexpected failure dispatching ${params.type}:`, message);
    return {
      attempted: false,
      delivered: false,
      skippedDuplicate: false,
      error: message,
    };
  }
}

export async function notifyCashbackConfirmed(params: {
  userId: string;
  cashbackId: string;
  amount: string;
  merchantName?: string | null;
  heldUntil?: Date | string | null;
  debtOffset?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "CASHBACK_CONFIRMED",
    referenceId: params.cashbackId,
    subject: `Cashback confirmed: INR ${params.amount}`,
    data: {
      amount: params.amount,
      cashbackId: params.cashbackId,
      merchantName: params.merchantName,
      heldUntil: params.heldUntil,
      debtOffset: params.debtOffset,
    },
  });
}

export async function notifyCashbackRejected(params: {
  userId: string;
  cashbackId: string;
  amount: string;
  reason?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "CASHBACK_REJECTED",
    referenceId: params.cashbackId,
    subject: `Cashback rejected: INR ${params.amount}`,
    data: {
      amount: params.amount,
      cashbackId: params.cashbackId,
      reason: params.reason,
    },
  });
}

export async function notifyCashbackReversed(params: {
  userId: string;
  cashbackId: string;
  amount: string;
  reason?: string | null;
  debtCreated?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "CASHBACK_REVERSED",
    referenceId: params.cashbackId,
    subject: `Cashback reversed: INR ${params.amount}`,
    data: {
      amount: params.amount,
      cashbackId: params.cashbackId,
      reason: params.reason,
      debtCreated: params.debtCreated,
    },
  });
}

export async function notifyDebtCreated(params: {
  userId: string;
  debtId: string;
  amount: string;
  reason?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "DEBT_CREATED",
    referenceId: params.debtId,
    subject: `Wallet debt balance recorded: INR ${params.amount}`,
    data: {
      amount: params.amount,
      debtId: params.debtId,
      reason: params.reason,
    },
  });
}

export async function notifyDebtResolved(params: {
  userId: string;
  debtId: string;
  amount: string;
  status: "RECOVERED" | "WRITTEN_OFF";
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "DEBT_RESOLVED",
    referenceId: params.debtId,
    subject: `Wallet debt ${params.status.toLowerCase().replace("_", " ")}`,
    data: {
      amount: params.amount,
      debtId: params.debtId,
      status: params.status,
    },
  });
}

export async function notifyWithdrawalRequested(params: {
  userId: string;
  payoutId: string;
  amount: string;
  destinationMasked?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WITHDRAWAL_REQUESTED",
    referenceId: params.payoutId,
    subject: `Withdrawal requested: INR ${params.amount}`,
    data: {
      amount: params.amount,
      payoutId: params.payoutId,
      destinationMasked: params.destinationMasked,
    },
  });
}

export async function notifyWithdrawalApproved(params: {
  userId: string;
  payoutId: string;
  amount: string;
  destinationMasked?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WITHDRAWAL_APPROVED",
    referenceId: params.payoutId,
    subject: `Withdrawal approved: INR ${params.amount}`,
    data: {
      amount: params.amount,
      payoutId: params.payoutId,
      destinationMasked: params.destinationMasked,
    },
  });
}

export async function notifyWithdrawalRejected(params: {
  userId: string;
  payoutId: string;
  amount: string;
  reason?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WITHDRAWAL_REJECTED",
    referenceId: params.payoutId,
    subject: `Withdrawal rejected and refunded: INR ${params.amount}`,
    data: {
      amount: params.amount,
      payoutId: params.payoutId,
      reason: params.reason,
    },
  });
}

export async function notifyWithdrawalCompleted(params: {
  userId: string;
  payoutId: string;
  amount: string;
  providerReference?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WITHDRAWAL_COMPLETED",
    referenceId: params.payoutId,
    subject: `Withdrawal completed: INR ${params.amount}`,
    data: {
      amount: params.amount,
      payoutId: params.payoutId,
      providerReference: params.providerReference,
    },
  });
}

export async function notifyWithdrawalFailed(params: {
  userId: string;
  payoutId: string;
  amount: string;
  reason?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WITHDRAWAL_FAILED",
    referenceId: params.payoutId,
    subject: `Withdrawal failed and refunded: INR ${params.amount}`,
    data: {
      amount: params.amount,
      payoutId: params.payoutId,
      reason: params.reason,
    },
  });
}

export async function alertAdminLargeWithdrawal(params: {
  payoutId: string;
  userId: string;
  amount: string;
  payoutMethod: string;
  destinationMasked?: string | null;
  threshold: string;
}) {
  return dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_LARGE_WITHDRAWAL",
    referenceId: params.payoutId,
    subject: `[Admin Alert] Large withdrawal requested: INR ${params.amount}`,
    data: params,
  });
}

export async function alertAdminDebtCreated(params: {
  debtId: string;
  userId: string;
  amount: string;
  originatingCashbackId?: string | null;
  reason?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_DEBT_CREATED",
    referenceId: params.debtId,
    subject: `[Admin Alert] Cashback debt created: INR ${params.amount}`,
    data: params,
  });
}

export async function alertAdminUnmatchedConversion(params: {
  conversionId: string;
  provider: string;
  externalTransactionId: string;
  orderAmount: string;
  commissionAmount: string;
  notes?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_UNMATCHED_CONVERSION",
    referenceId: params.conversionId,
    subject: `[Admin Alert] Unmatched conversion (${params.provider}: ${params.externalTransactionId})`,
    data: params,
  });
}

export async function alertAdminNeedsCampaignRule(params: {
  conversionId: string;
  provider: string;
  externalTransactionId: string;
  orderAmount: string;
  commissionAmount: string;
  notes?: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_NEEDS_CAMPAIGN_RULE",
    referenceId: params.conversionId,
    subject: `[Admin Alert] Conversion needs campaign rule (${params.provider}: ${params.externalTransactionId})`,
    data: params,
  });
}

export async function sendAdminTestAlert(params: {
  triggeredByEmail: string;
  referenceId: string;
}) {
  const configuredAdmins = getAdminAlertEmails();
  const recipients = configuredAdmins.length > 0 ? configuredAdmins : [params.triggeredByEmail];
  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
  const timestamp = new Date().toISOString();

  const result = await dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_TEST",
    referenceId: params.referenceId,
    subject: `[CashTon] Notification delivery verification (${environment})`,
    recipientOverride: recipients,
    skipIdempotency: true,
    data: {
      triggeredByEmail: params.triggeredByEmail,
      environment,
      timestamp,
    },
  });

  return {
    ...result,
    recipients,
  };
}
