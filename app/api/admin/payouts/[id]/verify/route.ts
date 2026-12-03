import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { verifyPayout } from "@/src/modules/payout/payout.service";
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
    const result = await verifyPayout(payoutId, authResult.data.profile.id);
    return NextResponse.json({
      success: true,
      message: `Payout ${payoutId} marked as VERIFIED`,
      data: result,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutVerifyAPI] ${payoutId}:`,
      "Failed to verify payout"
    );
  }
}
