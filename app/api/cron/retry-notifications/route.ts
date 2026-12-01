import { NextResponse } from "next/server";
import crypto from "crypto";
import { retryFailedNotifications } from "@/src/lib/notifications/notification.service";

/**
 * Scheduled Cron route to retry transient failed notifications.
 *
 * Security:
 * - Fail-closed: returns 500 if CRON_SECRET is not configured on the server.
 * - Authenticated strictly via Authorization: Bearer <CRON_SECRET> header.
 * - Timing-safe comparison to prevent timing side-channel attacks.
 * - Query-string secrets are ignored/rejected; response contains aggregate counts only.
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

  const url = new URL(request.url);
  const batchParam = url.searchParams.get("batchSize");
  const parsedBatch = batchParam ? Number.parseInt(batchParam, 10) : undefined;
  const batchSize =
    parsedBatch && Number.isFinite(parsedBatch) && parsedBatch > 0
      ? Math.min(parsedBatch, 100)
      : undefined;

  try {
    const result = await retryFailedNotifications({ batchSize });
    return NextResponse.json({
      success: true,
      message: `Processed ${result.processed} notification retries (${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped)`,
      data: result,
    });
  } catch (err: unknown) {
    console.error("[CronRetryNotifications] Unhandled exception", {
      error: err instanceof Error ? err.name : "UnknownError",
    });
    return NextResponse.json(
      { success: false, message: "Failed to retry notifications" },
      { status: 500 }
    );
  }
}
