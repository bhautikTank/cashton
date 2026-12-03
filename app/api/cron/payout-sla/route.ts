import { NextResponse } from "next/server";
import crypto from "crypto";
import { checkAndAlertPayoutSlaBreaches } from "@/src/modules/payout/payout-sla.service";

/**
 * Scheduled Cron route to detect stuck open payouts exceeding PAYOUT_SLA_HOURS
 * and dispatch idempotent ADMIN_ALERT_PAYOUT_SLA_BREACH alerts via NotificationLog + Resend.
 *
 * Security:
 * - Fail-closed: returns 500 if CRON_SECRET is not configured on the server.
 * - Authenticated strictly via Authorization: Bearer <CRON_SECRET> header.
 * - Timing-safe comparison; query-string secrets are ignored/rejected.
 */
export async function POST(request: Request) {
  return handleCron(request);
}

export async function GET(request: Request) {
  return handleCron(request);
}

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.trim().length === 0) {
    return NextResponse.json(
      { success: false, message: "CRON_SECRET is not configured on server" },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return NextResponse.json(
      { success: false, message: "Unauthorized: Missing Bearer token in Authorization header" },
      { status: 401 }
    );
  }

  const token = authHeader.slice(7).trim();
  const tokenBuf = Buffer.from(token);
  const secretBuf = Buffer.from(cronSecret);

  if (
    tokenBuf.length !== secretBuf.length ||
    !crypto.timingSafeEqual(tokenBuf, secretBuf)
  ) {
    return NextResponse.json(
      { success: false, message: "Unauthorized cron execution" },
      { status: 401 }
    );
  }

  try {
    const result = await checkAndAlertPayoutSlaBreaches();
    return NextResponse.json({
      success: true,
      message: `Scanned ${result.scannedCount} payouts (${result.breachedCount} SLA breaches, ${result.alertedCount} alerted, ${result.alreadyAlertedCount} already alerted)`,
      data: result,
    });
  } catch (err: unknown) {
    console.error("[CronPayoutSla] Unhandled exception:", err instanceof Error ? err.message : "UnknownError");
    return NextResponse.json(
      { success: false, message: "Failed to run payout SLA check" },
      { status: 500 }
    );
  }
}
