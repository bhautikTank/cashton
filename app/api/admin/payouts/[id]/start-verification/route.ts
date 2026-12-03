import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { startPayoutVerification } from "@/src/modules/payout/payout.service";
import {
  handlePayoutRouteError,
  validateUuidParam,
} from "@/src/modules/payout/payout-route.helpers";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAdmin();
  if (!authResult.success) {
    return authResult.response;
  }

  const { id: payoutId } = await context.params;
  const badId = validateUuidParam(payoutId, "Payout");
  if (badId) return badId;

  try {
    const result = await startPayoutVerification(payoutId, authResult.data.profile.id);
    return NextResponse.json({
      success: true,
      message: `Payout ${payoutId} moved to UNDER_VERIFICATION`,
      data: result,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutStartVerificationAPI] ${payoutId}:`,
      "Failed to start payout verification"
    );
  }
}
