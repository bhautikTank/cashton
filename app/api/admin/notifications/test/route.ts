import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { sendAdminTestAlert } from "@/src/lib/notifications/notification.service";

/**
 * Admin-only endpoint to verify transactional email delivery end-to-end.
 * Never accepts arbitrary recipient addresses from the request body:
 * always sends strictly to ADMIN_ALERT_EMAILS or the authenticated admin's own email.
 */
export async function POST() {
  try {
    const authResult = await requireAdmin();
    if (!authResult.success) {
      return authResult.response;
    }

    const adminEmail = authResult.data.profile.email;
    const referenceId = `admin-test-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    const result = await sendAdminTestAlert({
      triggeredByEmail: adminEmail,
      referenceId,
    });

    return NextResponse.json(
      {
        success: result.delivered,
        delivered: result.delivered,
        recipients: result.recipients,
        notificationLogId: result.notificationLogId ?? null,
        providerMessageId: result.providerMessageId ?? null,
        error: result.error ?? null,
      },
      { status: result.delivered ? 200 : 502 }
    );
  } catch (error: unknown) {
    const digest = (error as { digest?: string })?.digest;
    if (
      digest === "HANGING_PROMISE_REJECTION" ||
      digest?.includes("DYNAMIC") ||
      digest?.includes("PRERENDER")
    ) {
      throw error;
    }

    console.error("[Admin Notification Test] Unexpected error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to trigger test notification" },
      { status: 500 }
    );
  }
}
