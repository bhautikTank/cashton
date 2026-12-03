import crypto from "crypto";
import { prisma, INTERACTIVE_TX_OPTIONS } from "@/src/lib/prisma";
import { NotificationType, Prisma } from "@/src/generated/prisma/client";
import { send, redactSensitiveText, type EmailSendResult } from "./email.service";
import type { EmailTemplateDataMap } from "./templates";

const DEFAULT_LARGE_WITHDRAWAL_THRESHOLD = "5000.00";
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MAX_NOTIFICATION_ATTEMPTS = 5;
export const BASE_RETRY_DELAY_SECONDS = 60;
export const MAX_RETRY_DELAY_SECONDS = 3600;
export const STALE_CLAIM_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_RETRY_BATCH_SIZE = 25;
const MAX_RETRY_BATCH_SIZE = 100;

export interface NotificationDispatchResult {
  attempted: boolean;
  delivered: boolean;
  skippedDuplicate: boolean;
  notificationLogId?: string;
  providerMessageId?: string;
  error?: string;
  errorCode?: string;
}

export interface RetryBatchResult {
  processed: number;
  sent: number;
  failed: number;
  permanentFailures: number;
  skipped: number;
}

interface ClaimedNotificationRow {
  id: string;
  userId: string | null;
  type: NotificationType;
  referenceId: string;
  recipient: string;
  subject: string;
  payload: Prisma.JsonValue;
  attemptCount: number;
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

export function calculateNextRetryAt(
  attemptCount: number,
  retryAfterSeconds?: number,
  now: Date = new Date()
): Date {
  const expSeconds = Math.min(
    BASE_RETRY_DELAY_SECONDS * Math.pow(2, Math.max(attemptCount - 1, 0)),
    MAX_RETRY_DELAY_SECONDS
  );
  const delaySeconds =
    retryAfterSeconds && retryAfterSeconds > 0
      ? Math.max(expSeconds, Math.min(retryAfterSeconds, 86400))
      : expSeconds;
  return new Date(now.getTime() + delaySeconds * 1000);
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

function sanitizeRecipients(list: string[]): string[] {
  return Array.from(
    new Set(list.map((entry) => entry.trim()).filter((entry) => entry.length > 0))
  );
}

function sanitizeJsonPayload(data: Record<string, unknown>): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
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
    let existingFailedRow: { id: string; attemptCount: number } | null = null;

    if (!params.skipIdempotency) {
      try {
        const existingLogs = await prisma.notificationLog.findMany({
          where: {
            userId: params.userId,
            type: params.type,
            referenceId: params.referenceId,
            status: { in: ["SENT", "PROCESSING", "PERMANENT_FAILURE", "FAILED"] },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, attemptCount: true, claimedAt: true, providerMessageId: true },
        });

        const sentRow = existingLogs.find((r) => r.status === "SENT");
        if (sentRow) {
          return {
            attempted: false,
            delivered: false,
            skippedDuplicate: true,
            notificationLogId: sentRow.id,
            providerMessageId: sentRow.providerMessageId ?? undefined,
          };
        }

        const permanentRow = existingLogs.find((r) => r.status === "PERMANENT_FAILURE");
        if (permanentRow) {
          return {
            attempted: false,
            delivered: false,
            skippedDuplicate: true,
            notificationLogId: permanentRow.id,
            errorCode: "PERMANENT_FAILURE",
          };
        }

        const nowMs = Date.now();
        const activeProcessing = existingLogs.find(
          (r) =>
            r.status === "PROCESSING" &&
            r.claimedAt &&
            nowMs - r.claimedAt.getTime() < STALE_CLAIM_TIMEOUT_MS
        );
        if (activeProcessing) {
          return {
            attempted: false,
            delivered: false,
            skippedDuplicate: true,
            notificationLogId: activeProcessing.id,
          };
        }

        const failedCandidate = existingLogs.find((r) => r.status === "FAILED");
        if (failedCandidate) {
          if (failedCandidate.attemptCount >= MAX_NOTIFICATION_ATTEMPTS) {
            return {
              attempted: false,
              delivered: false,
              skippedDuplicate: true,
              notificationLogId: failedCandidate.id,
              errorCode: "MAX_ATTEMPTS_EXCEEDED",
            };
          }
          existingFailedRow = { id: failedCandidate.id, attemptCount: failedCandidate.attemptCount };
        }
      } catch (lookupError: unknown) {
        if (isMissingNotificationTableError(lookupError)) {
          console.warn("[Notification Service] NotificationLog unavailable; continuing without dedupe", {
            type: params.type,
            referenceId: params.referenceId,
          });
        } else {
          console.error("[Notification Service] Idempotency lookup failed", {
            type: params.type,
            referenceId: params.referenceId,
          });
        }
      }
    }

    let recipients: string[] = [];
    const templateData: Record<string, unknown> = { ...(params.data as Record<string, unknown>) };

    if (params.recipientOverride) {
      recipients = sanitizeRecipients(
        Array.isArray(params.recipientOverride) ? params.recipientOverride : [params.recipientOverride]
      );
    } else if (params.userId) {
      const user = await resolveUserRecipient(params.userId);
      if (!user || !user.email) {
        console.warn("[Notification Service] Recipient email unavailable", {
          type: params.type,
          referenceId: params.referenceId,
          recipientCount: 0,
        });
        return {
          attempted: false,
          delivered: false,
          skippedDuplicate: false,
          error: "Recipient email not found",
          errorCode: "NO_RECIPIENTS",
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
          console.warn("[Notification Service] Admin alert skipped", {
            type: params.type,
            referenceId: params.referenceId,
            recipientCount: 0,
            errorCode: "ADMIN_ALERT_EMAILS_UNSET",
          });
        }
        return {
          attempted: false,
          delivered: false,
          skippedDuplicate: false,
          error: "ADMIN_ALERT_EMAILS is not configured",
          errorCode: "ADMIN_ALERT_EMAILS_UNSET",
        };
      }
    }

    const now = new Date();
    const attemptNumber = existingFailedRow ? existingFailedRow.attemptCount + 1 : 1;
    const sendResult: EmailSendResult = await send(
      recipients,
      params.subject,
      params.type,
      templateData as EmailTemplateDataMap[T]
    );

    const recipientLabel = recipients.join(", ");
    const safeErrorMessage = sendResult.delivered
      ? null
      : redactSensitiveText(
          sendResult.error ?? sendResult.skippedReason ?? "Email delivery failed"
        ).slice(0, 1000);

    const isRetryable = sendResult.retryable ?? false;
    const nextStatus = sendResult.delivered
      ? "SENT"
      : !isRetryable || attemptNumber >= MAX_NOTIFICATION_ATTEMPTS
      ? "PERMANENT_FAILURE"
      : "FAILED";
    const nextRetryAt =
      nextStatus === "FAILED"
        ? calculateNextRetryAt(attemptNumber, sendResult.retryAfterSeconds, now)
        : null;

    let notificationLogId: string | undefined;

    try {
      const payloadJson = sanitizeJsonPayload(templateData);

      if (existingFailedRow) {
        const updated = await prisma.notificationLog.update({
          where: { id: existingFailedRow.id },
          data: {
            recipient: recipientLabel,
            subject: params.subject,
            payload: payloadJson,
            status: nextStatus,
            attemptCount: attemptNumber,
            lastAttemptAt: now,
            nextRetryAt,
            claimedAt: null,
            claimedBy: null,
            providerMessageId: sendResult.providerMessageId ?? null,
            errorCode: sendResult.delivered ? null : (sendResult.errorCode ?? null),
            errorMessage: safeErrorMessage,
            sentAt: now,
          },
          select: { id: true },
        });
        notificationLogId = updated.id;
      } else {
        const logEntry = await prisma.notificationLog.create({
          data: {
            userId: params.userId,
            type: params.type,
            referenceId: params.referenceId,
            recipient: recipientLabel,
            subject: params.subject,
            payload: payloadJson,
            status: nextStatus,
            attemptCount: attemptNumber,
            lastAttemptAt: now,
            nextRetryAt,
            providerMessageId: sendResult.providerMessageId ?? null,
            errorCode: sendResult.delivered ? null : (sendResult.errorCode ?? null),
            errorMessage: safeErrorMessage,
            sentAt: now,
          },
          select: { id: true },
        });
        notificationLogId = logEntry.id;
      }
    } catch (logError: unknown) {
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
        console.error("[Notification Service] Failed to persist NotificationLog", {
          type: params.type,
          referenceId: params.referenceId,
          recipientCount: recipients.length,
        });
      }
    }

    return {
      attempted: true,
      delivered: sendResult.delivered,
      skippedDuplicate: false,
      notificationLogId,
      providerMessageId: sendResult.providerMessageId,
      error: sendResult.error,
      errorCode: sendResult.errorCode,
    };
  } catch (error: unknown) {
    const safeMsg = redactSensitiveText(error instanceof Error ? error.message : String(error));
    console.error("[Notification Service] Unexpected dispatch failure", {
      type: params.type,
      referenceId: params.referenceId,
      errorCode: "DISPATCH_EXCEPTION",
    });
    return {
      attempted: false,
      delivered: false,
      skippedDuplicate: false,
      error: safeMsg,
      errorCode: "DISPATCH_EXCEPTION",
    };
  }
}

/**
 * Concurrency-safe batch retry worker for failed notifications.
 * 1. Atomically reclaims stale PROCESSING locks (>5m) and claims up to `batchSize`
 *    eligible FAILED rows using PostgreSQL `FOR UPDATE SKIP LOCKED` in a short tx.
 * 2. Executes Resend HTTP calls completely outside any open database transaction.
 * 3. Updates claimed rows conditionally (`claimedBy = workerId`) to SENT, FAILED (with
 *    exponential backoff or Retry-After), or PERMANENT_FAILURE.
 */
export async function retryFailedNotifications(options?: {
  batchSize?: number;
  now?: Date;
}): Promise<RetryBatchResult> {
  const batchSize = Math.min(
    Math.max(options?.batchSize ?? DEFAULT_RETRY_BATCH_SIZE, 1),
    MAX_RETRY_BATCH_SIZE
  );
  const now = options?.now ?? new Date();
  const staleCutoff = new Date(now.getTime() - STALE_CLAIM_TIMEOUT_MS);
  const nowIso = now.toISOString();
  const staleCutoffIso = staleCutoff.toISOString();
  const workerId = crypto.randomUUID();

  // Step 1: Reclaim stale claims and atomically claim due rows in a short DB transaction (no HTTP calls inside)
  const claimedRows = await prisma.$transaction(async (tx) => {
    // Run stale-claim reset as a separate statement first so candidates in the same tx see recovered rows
    await tx.$executeRaw`
      UPDATE "NotificationLog"
      SET status = 'FAILED'::"NotificationStatus",
          "claimedAt" = NULL,
          "claimedBy" = NULL
      WHERE status = 'PROCESSING'::"NotificationStatus"
        AND "claimedAt" < ${staleCutoffIso}::timestamp
    `;

    return tx.$queryRaw<ClaimedNotificationRow[]>`
      WITH candidates AS (
        SELECT nl.id
        FROM "NotificationLog" nl
        WHERE nl.status = 'FAILED'::"NotificationStatus"
          AND nl."attemptCount" < ${MAX_NOTIFICATION_ATTEMPTS}
          AND (nl."nextRetryAt" IS NULL OR nl."nextRetryAt" <= ${nowIso}::timestamp)
          AND NOT EXISTS (
            SELECT 1
            FROM "NotificationLog" s
            WHERE s.status = 'SENT'::"NotificationStatus"
              AND COALESCE(s."userId", '__ADMIN__') = COALESCE(nl."userId", '__ADMIN__')
              AND s.type = nl.type
              AND s."referenceId" = nl."referenceId"
          )
        ORDER BY COALESCE(nl."nextRetryAt", nl."createdAt") ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "NotificationLog" target
      SET status = 'PROCESSING'::"NotificationStatus",
          "claimedAt" = ${nowIso}::timestamp,
          "claimedBy" = ${workerId}
      FROM candidates
      WHERE target.id = candidates.id
      RETURNING
        target.id,
        target."userId",
        target.type,
        target."referenceId",
        target.recipient,
        target.subject,
        target.payload,
        target."attemptCount"
    `;
  }, INTERACTIVE_TX_OPTIONS);

  let processed = 0;
  let sent = 0;
  let failed = 0;
  let permanentFailures = 0;
  let skipped = 0;

  // Step 2: Deliver outside DB transaction and finalize each claimed row
  for (const row of claimedRows) {
    processed++;

    try {
      // Belt-and-suspenders guard against concurrent SENT insert
      const alreadySent = await prisma.notificationLog.findFirst({
        where: {
          userId: row.userId,
          type: row.type,
          referenceId: row.referenceId,
          status: "SENT",
        },
        select: { id: true },
      });

      if (alreadySent) {
        await prisma.notificationLog.updateMany({
          where: { id: row.id, claimedBy: workerId },
          data: {
            status: "PERMANENT_FAILURE",
            errorCode: "DUPLICATE_ALREADY_SENT",
            errorMessage: "Skipped retry because a SENT log already exists",
            nextRetryAt: null,
            claimedAt: null,
            claimedBy: null,
          },
        });
        skipped++;
        continue;
      }

      const recipients = sanitizeRecipients(row.recipient.split(","));
      const validRecipients = recipients.filter((email) => BASIC_EMAIL_REGEX.test(email));
      const payloadObj =
        row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
          ? (row.payload as EmailTemplateDataMap[typeof row.type])
          : null;

      if (validRecipients.length === 0 || !payloadObj) {
        const reasonCode = validRecipients.length === 0 ? "INVALID_RECIPIENT" : "MISSING_PAYLOAD";
        await prisma.notificationLog.updateMany({
          where: { id: row.id, claimedBy: workerId },
          data: {
            status: "PERMANENT_FAILURE",
            attemptCount: row.attemptCount + 1,
            lastAttemptAt: new Date(),
            nextRetryAt: null,
            claimedAt: null,
            claimedBy: null,
            errorCode: reasonCode,
            errorMessage:
              validRecipients.length === 0
                ? "Cannot retry: invalid recipient address"
                : "Cannot retry: notification template payload missing",
          },
        });
        failed++;
        permanentFailures++;
        continue;
      }

      const attemptTime = new Date();
      const nextAttemptCount = row.attemptCount + 1;
      const sendResult = await send(validRecipients, row.subject, row.type, payloadObj);

      if (sendResult.delivered) {
        try {
          const upd = await prisma.notificationLog.updateMany({
            where: { id: row.id, claimedBy: workerId },
            data: {
              status: "SENT",
              attemptCount: nextAttemptCount,
              lastAttemptAt: attemptTime,
              nextRetryAt: null,
              claimedAt: null,
              claimedBy: null,
              providerMessageId: sendResult.providerMessageId ?? null,
              errorCode: null,
              errorMessage: null,
              sentAt: attemptTime,
            },
          });
          if (upd.count > 0) {
            sent++;
          } else {
            skipped++;
          }
        } catch (err: unknown) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            await prisma.notificationLog
              .updateMany({
                where: { id: row.id, claimedBy: workerId },
                data: {
                  status: "PERMANENT_FAILURE",
                  errorCode: "DUPLICATE_ALREADY_SENT",
                  errorMessage: "Duplicate prevented by SENT unique index",
                  nextRetryAt: null,
                  claimedAt: null,
                  claimedBy: null,
                },
              })
              .catch(() => {});
            skipped++;
          } else {
            throw err;
          }
        }
        continue;
      }

      const isPermanent =
        sendResult.retryable === false || nextAttemptCount >= MAX_NOTIFICATION_ATTEMPTS;
      const nextRetryAt = isPermanent
        ? null
        : calculateNextRetryAt(nextAttemptCount, sendResult.retryAfterSeconds, attemptTime);
      const safeError = redactSensitiveText(
        sendResult.error ?? sendResult.skippedReason ?? "Retry delivery failed"
      ).slice(0, 1000);

      await prisma.notificationLog.updateMany({
        where: { id: row.id, claimedBy: workerId },
        data: {
          status: isPermanent ? "PERMANENT_FAILURE" : "FAILED",
          attemptCount: nextAttemptCount,
          lastAttemptAt: attemptTime,
          nextRetryAt,
          claimedAt: null,
          claimedBy: null,
          errorCode: sendResult.errorCode ?? "PROVIDER_ERROR",
          errorMessage: safeError,
        },
      });

      failed++;
      if (isPermanent) {
        permanentFailures++;
      }
    } catch (rowError: unknown) {
      console.error("[Notification Service] Retry worker row error", {
        notificationLogId: row.id,
        type: row.type,
        referenceId: row.referenceId,
        errorCode: "RETRY_WORKER_ERROR",
      });
      const attemptTime = new Date();
      const nextAttemptCount = row.attemptCount + 1;
      const exhausted = nextAttemptCount >= MAX_NOTIFICATION_ATTEMPTS;
      await prisma.notificationLog
        .updateMany({
          where: { id: row.id, claimedBy: workerId },
          data: {
            status: exhausted ? "PERMANENT_FAILURE" : "FAILED",
            attemptCount: nextAttemptCount,
            lastAttemptAt: attemptTime,
            nextRetryAt: exhausted ? null : calculateNextRetryAt(nextAttemptCount, undefined, attemptTime),
            claimedAt: null,
            claimedBy: null,
            errorCode: "RETRY_WORKER_ERROR",
            errorMessage: redactSensitiveText(
              rowError instanceof Error ? rowError.message : "Retry worker failure"
            ).slice(0, 1000),
          },
        })
        .catch(() => {});
      failed++;
      if (exhausted) permanentFailures++;
    }
  }

  return {
    processed,
    sent,
    failed,
    permanentFailures,
    skipped,
  };
}

export async function notifyWelcome(params: {
  userId: string;
  email: string;
  name: string | null;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "WELCOME",
    referenceId: params.userId,
    subject: "Welcome to CashTon",
    recipientOverride: params.email,
    data: {
      name: params.name,
    },
  });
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

export async function notifyCashbackHoldReleased(params: {
  userId: string;
  cashbackId: string;
  amount: string;
}) {
  return dispatchIdempotentNotification({
    userId: params.userId,
    type: "CASHBACK_HOLD_RELEASED",
    referenceId: params.cashbackId,
    subject: `Cashback released: INR ${params.amount} now withdrawable`,
    data: {
      amount: params.amount,
      cashbackId: params.cashbackId,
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

export async function alertAdminPayoutSlaBreach(params: {
  payoutId: string;
  userId: string;
  amount: string;
  status: string;
  ageHours: number;
  slaHours: number;
}) {
  return dispatchIdempotentNotification({
    userId: null,
    type: "ADMIN_ALERT_PAYOUT_SLA_BREACH",
    referenceId: `payout-sla:${params.payoutId}:${params.status}`,
    subject: `[Admin Alert] Payout SLA breach (${params.status}, ${params.ageHours}h): INR ${params.amount}`,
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
