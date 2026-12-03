import { NextResponse } from "next/server";
import { requireFinanceChecker } from "@/src/lib/auth/rbac";
import { adminConfirmPayoutSchema } from "@/src/lib/validations/payout.schema";
import { confirmPayout } from "@/src/modules/payout/payout.service";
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

  const parsed = adminConfirmPayoutSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid confirmation payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await confirmPayout(payoutId, authResult.data.profile.id, parsed.data.utr);
    return NextResponse.json({
      success: true,
      message: `Payout ${payoutId} confirmed with UTR ${result.utr}`,
      data: result,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutConfirmAPI] ${payoutId}:`,
      "Failed to confirm payout"
    );
  }
}
