import { NextResponse } from "next/server";
import { requireFinanceChecker } from "@/src/lib/auth/rbac";
import { adminCompletePayoutSchema } from "@/src/lib/validations/payout.schema";
import { completePayout } from "@/src/modules/payout/payout.service";
import {
  handlePayoutRouteError,
  parseJsonBodySafe,
  validateUuidParam,
} from "@/src/modules/payout/payout-route.helpers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireFinanceChecker();
  if (!authResult.success) {
    return authResult.response;
  }

  const { id: payoutId } = await context.params;
  const badId = validateUuidParam(payoutId, "Payout");
  if (badId) return badId;

  const bodyRes = await parseJsonBodySafe(request);
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = adminCompletePayoutSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid completion payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await completePayout(
      payoutId,
      authResult.data.profile.id,
      parsed.data.providerReference
    );
    return NextResponse.json({
      success: true,
      message: `Payout ${payoutId} completed with reference ${parsed.data.providerReference}`,
      data: result,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutCompleteAPI] ${payoutId}:`,
      "Failed to complete payout"
    );
  }
}
