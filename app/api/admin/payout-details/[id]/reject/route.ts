import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { adminPayoutDetailsRejectSchema } from "@/src/lib/validations/payout.schema";
import { rejectPayoutDetails } from "@/src/modules/payout/payout.service";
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

  const { id } = await context.params;
  const badId = validateUuidParam(id, "PayoutDetails");
  if (badId) return badId;

  const bodyRes = await parseJsonBodySafe(request);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = adminPayoutDetailsRejectSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid payout details rejection payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const updated = await rejectPayoutDetails(id, authResult.data.profile.id, parsed.data);
    return NextResponse.json({
      success: true,
      message: `Payout details ${id} rejected (${parsed.data.reasonCode})`,
      data: updated,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutDetailsRejectAPI] ${id}:`,
      "Failed to reject payout details"
    );
  }
}
