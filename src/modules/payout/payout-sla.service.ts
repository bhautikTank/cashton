import { prisma } from "@/src/lib/prisma";
import { alertAdminPayoutSlaBreach } from "@/src/lib/notifications/notification.service";
import { getPayoutSlaHolidayDates, getPayoutSlaHours } from "./payout.config";
import type { PayoutStatus } from "@/src/generated/prisma/client";

const SLA_WATCHED_STATUSES: PayoutStatus[] = [
  "PENDING_VERIFICATION",
  "UNDER_VERIFICATION",
  "VERIFIED",
  "APPROVED",
  "PENDING",
  "PROCESSING",
];

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const SLA_SCAN_BATCH_SIZE = 100;

export interface PayoutSlaScanResult {
  slaHours: number;
  cutoffIso: string;
  scannedCount: number;
  breachedCount: number;
  alertedCount: number;
  alreadyAlertedCount: number;
  failedCount: number;
  breachedPayoutIds: string[];
}

function formatIstDateKey(istShiftedMs: number): string {
  const d = new Date(istShiftedMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Calculates elapsed IST (Asia/Kolkata, UTC+5:30) business hours between two instants.
 * Excludes Saturday/Sunday in IST and any configured YYYY-MM-DD dates in `holidays`.
 */
export function calculateIstBusinessHoursElapsed(
  start: Date,
  end: Date,
  holidays: ReadonlySet<string> = getPayoutSlaHolidayDates()
): number {
  const startIstMs = start.getTime() + IST_OFFSET_MS;
  const endIstMs = end.getTime() + IST_OFFSET_MS;
  if (endIstMs <= startIstMs) {
    return 0;
  }

  let dayStartMs = Math.floor(startIstMs / DAY_MS) * DAY_MS;
  let totalBusinessMs = 0;

  while (dayStartMs < endIstMs) {
    const dayEndMs = dayStartMs + DAY_MS;
    const istDay = new Date(dayStartMs).getUTCDay(); // 0 = Sun, 6 = Sat
    const isWeekend = istDay === 0 || istDay === 6;
    const isHoliday = holidays.has(formatIstDateKey(dayStartMs));

    if (!isWeekend && !isHoliday) {
      const overlapStart = Math.max(startIstMs, dayStartMs);
      const overlapEnd = Math.min(endIstMs, dayEndMs);
      if (overlapEnd > overlapStart) {
        totalBusinessMs += overlapEnd - overlapStart;
      }
    }

    dayStartMs = dayEndMs;
  }

  return totalBusinessMs / (3600 * 1000);
}

/**
 * Resolves the dedicated stage-entry timestamp so benign record updates
 * (e.g., CSV export bumping updatedAt) never reset an active SLA clock.
 */
export function resolvePayoutSlaStageEntryAt(payout: {
  status: PayoutStatus;
  createdAt: Date;
  verifiedAt: Date | null;
  approvedAt: Date | null;
  processedAt: Date | null;
}): Date {
  switch (payout.status) {
    case "APPROVED":
      return payout.approvedAt ?? payout.createdAt;
    case "PROCESSING":
      return payout.approvedAt ?? payout.processedAt ?? payout.createdAt;
    case "VERIFIED":
      return payout.verifiedAt ?? payout.createdAt;
    default:
      return payout.createdAt;
  }
}

/**
 * Scans ALL non-terminal payouts (paginating beyond 100 rows via cursor) whose
 * IST business-day elapsed time since stage entry exceeds PAYOUT_SLA_HOURS,
 * and sends idempotent admin SLA breach alerts via NotificationLog + Resend.
 */
export async function checkAndAlertPayoutSlaBreaches(options?: {
  now?: Date;
  slaHoursOverride?: number;
  holidaysOverride?: ReadonlySet<string>;
}): Promise<PayoutSlaScanResult> {
  const now = options?.now ?? new Date();
  const slaHours = options?.slaHoursOverride ?? getPayoutSlaHours();
  const holidays = options?.holidaysOverride ?? getPayoutSlaHolidayDates();
  const cutoff = new Date(now.getTime() - slaHours * 3600 * 1000);

  let scannedCount = 0;
  let breachedCount = 0;
  let alertedCount = 0;
  let alreadyAlertedCount = 0;
  let failedCount = 0;
  const breachedPayoutIds: string[] = [];

  let cursorId: string | undefined;

  while (true) {
    const batch = await prisma.payout.findMany({
      where: {
        status: { in: SLA_WATCHED_STATUSES },
        ...(cursorId ? { id: { gt: cursorId } } : {}),
      },
      orderBy: { id: "asc" },
      take: SLA_SCAN_BATCH_SIZE,
      select: {
        id: true,
        userId: true,
        amount: true,
        status: true,
        createdAt: true,
        verifiedAt: true,
        approvedAt: true,
        processedAt: true,
      },
    });

    if (batch.length === 0) {
      break;
    }

    scannedCount += batch.length;
    cursorId = batch[batch.length - 1].id;

    for (const payout of batch) {
      const stageEnteredAt = resolvePayoutSlaStageEntryAt(payout);
      const businessHoursElapsed = calculateIstBusinessHoursElapsed(
        stageEnteredAt,
        now,
        holidays
      );

      if (businessHoursElapsed < slaHours) {
        continue;
      }

      breachedCount += 1;
      breachedPayoutIds.push(payout.id);
      const ageHours = Math.floor(businessHoursElapsed);

      const res = await alertAdminPayoutSlaBreach({
        payoutId: payout.id,
        userId: payout.userId,
        amount: payout.amount.toFixed(2),
        status: payout.status,
        ageHours,
        slaHours,
      });

      if (res.skippedDuplicate) {
        alreadyAlertedCount += 1;
      } else if (res.delivered) {
        alertedCount += 1;
      } else {
        failedCount += 1;
      }
    }

    if (batch.length < SLA_SCAN_BATCH_SIZE) {
      break;
    }
  }

  return {
    slaHours,
    cutoffIso: cutoff.toISOString(),
    scannedCount,
    breachedCount,
    alertedCount,
    alreadyAlertedCount,
    failedCount,
    breachedPayoutIds,
  };
}
