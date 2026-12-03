/**
 * Bank-transfer payout workflow feature flags & operational thresholds.
 *
 * - ENABLE_LEGACY_UPI_PAYOUTS: explicit kill switch for deprecated UPI paths (default: off).
 * - PAYOUT_DETAILS_COOLDOWN_HOURS: cooldown window after bank/PAN updates before withdrawal/approval (default: 24h).
 * - PAYOUT_SLA_HOURS: IST business-hours SLA age threshold for open payout alerts via cron (default: 48h).
 * - PAYOUT_SLA_HOLIDAYS: optional comma-separated YYYY-MM-DD holiday dates (IST) excluded from SLA elapsed time.
 */

export function isLegacyUpiEnabled(): boolean {
  return process.env.ENABLE_LEGACY_UPI_PAYOUTS === "true";
}

export function getPayoutDetailsCooldownHours(): number {
  const raw = process.env.PAYOUT_DETAILS_COOLDOWN_HOURS?.trim();
  if (raw !== undefined && raw !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return 24;
}

export function getPayoutSlaHours(): number {
  const raw = process.env.PAYOUT_SLA_HOURS?.trim();
  if (raw !== undefined && raw !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 48;
}

/**
 * Parses configurable IST public/bank holidays (`YYYY-MM-DD`) excluded from SLA business-day calculations.
 * Starts empty unless configured via PAYOUT_SLA_HOLIDAYS so holidays are cleanly extendable without code deploys.
 */
export function getPayoutSlaHolidayDates(): ReadonlySet<string> {
  const raw = process.env.PAYOUT_SLA_HOLIDAYS?.trim();
  if (!raw) return new Set();
  const validDates = raw
    .split(",")
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  return new Set(validDates);
}
