import { NextResponse } from "next/server";
import { requireAdmin } from "@/src/lib/auth/rbac";
import { adminPayoutDetailsQuerySchema } from "@/src/lib/validations/payout.schema";
import { listPayoutDetailsForAdmin } from "@/src/modules/payout/payout.service";
import { handlePayoutRouteError } from "@/src/modules/payout/payout-route.helpers";

export async function GET(request: Request) {
  const authResult = await requireAdmin();
  if (!authResult.success) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = adminPayoutDetailsQuerySchema.safeParse({
    status: searchParams.get("status") || undefined,
    page: searchParams.get("page") || undefined,
    limit: searchParams.get("limit") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid query parameters",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await listPayoutDetailsForAdmin(parsed.data);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return handlePayoutRouteError(err, "[AdminPayoutDetailsAPI]", "Failed to list payout details");
  }
}
