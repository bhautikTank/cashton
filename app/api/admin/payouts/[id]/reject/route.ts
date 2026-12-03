import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { adminRejectPayoutSchema } from "@/src/lib/validations/payout.schema";
import { rejectPayout } from "@/src/modules/payout/payout.service";
import {
  handlePayoutRouteError,
  parseJsonBodySafe,
  validateUuidParam,
} from "@/src/modules/payout/payout-route.helpers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAdmin();
  if (!authResult.success) {
    return authResult.response;
  }

  const { id: payoutId } = await context.params;
  const badId = validateUuidParam(payoutId, "Payout");
  if (badId) return badId;

  const bodyRes = await parseJsonBodySafe(request);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = adminRejectPayoutSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid rejection payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await rejectPayout(
      payoutId,
      authResult.data.profile.id,
      parsed.data.reason,
      parsed.data.reasonCode
    );
    return NextResponse.json({
      success: true,
      message: `Payout ${payoutId} marked as REJECTED and funds refunded to user wallet`,
      data: result,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutRejectAPI] ${payoutId}:`,
      "Failed to reject payout"
    );
  }
}
