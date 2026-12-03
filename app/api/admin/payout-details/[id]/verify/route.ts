import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { verifyPayoutDetails } from "@/src/modules/payout/payout.service";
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

  const { id } = await context.params;
  const badId = validateUuidParam(id, "PayoutDetails");
  if (badId) return badId;

  try {
    const updated = await verifyPayoutDetails(id, authResult.data.profile.id);
    return NextResponse.json({
      success: true,
      message: `Payout details ${id} verified`,
      data: updated,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutDetailsVerifyAPI] ${id}:`,
      "Failed to verify payout details"
    );
  }
}
