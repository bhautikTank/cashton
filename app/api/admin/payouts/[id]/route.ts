import { NextResponse } from "next/server";
import { requirePayoutOps } from "@/src/lib/auth/rbac";
import { getPayoutById } from "@/src/modules/payout/payout.service";
import {
  handlePayoutRouteError,
  validateUuidParam,
} from "@/src/modules/payout/payout-route.helpers";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requirePayoutOps();
  if (!authResult.success) {
    return authResult.response;
  }

  const { id } = await context.params;
  const badId = validateUuidParam(id, "Payout");
  if (badId) return badId;

  try {
    const payout = await getPayoutById(id, authResult.data.profile.id, true);
    if (!payout) {
      return NextResponse.json({ success: false, message: "Payout not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: payout });
  } catch (err) {
    return handlePayoutRouteError(err, `[AdminPayoutDetailAPI] ${id}:`, "Failed to fetch payout");
  }
}
