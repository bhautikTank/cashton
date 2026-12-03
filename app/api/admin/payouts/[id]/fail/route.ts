import { NextResponse } from "next/server";
import { requireFinanceChecker } from "@/src/lib/auth/rbac";
import { adminFailPayoutSchema } from "@/src/lib/validations/payout.schema";
import { failPayout } from "@/src/modules/payout/payout.service";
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

  const parsed = adminFailPayoutSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid payout failure payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await failPayout(
      payoutId,
      authResult.data.profile.id,
      parsed.data.reason,
      parsed.data.reasonCode
    );
    return NextResponse.json({
      success: true,
      message: result.isDuplicate
        ? `Payout ${payoutId} failure already processed (idempotent response)`
        : `Payout ${payoutId} marked as FAILED and funds restored atomically`,
      isDuplicate: result.isDuplicate,
      data: result.payout,
    });
  } catch (err) {
    return handlePayoutRouteError(
      err,
      `[AdminPayoutFailAPI] ${payoutId}:`,
      "Failed to process payout failure"
    );
  }
}
