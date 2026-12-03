import { NextResponse } from "next/server";
import { requirePayoutOps } from "@/src/lib/auth/rbac";
import { adminExportPayoutsSchema } from "@/src/lib/validations/payout.schema";
import { exportApprovedPayoutsCsv } from "@/src/modules/payout/payout.service";
import {
  handlePayoutRouteError,
  parseJsonBodySafe,
} from "@/src/modules/payout/payout-route.helpers";

export async function POST(request: Request) {
  const authResult = await requirePayoutOps();
  if (!authResult.success) {
    return authResult.response;
  }

  const bodyRes = await parseJsonBodySafe(request, { allowEmpty: true });
  if (!bodyRes.ok) return bodyRes.response;

  const parsed = adminExportPayoutsSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid CSV export payload",
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await exportApprovedPayoutsCsv(authResult.data.profile.id, parsed.data);

    return new NextResponse(result.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cashton-payouts-${result.batchCode}.csv"`,
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Export-Batch-Id": result.batchCode,
        "X-Export-Log-Id": result.exportLogId,
        "X-Export-Row-Count": String(result.rowCount),
        "X-Export-Total-Amount": result.totalAmount,
        "X-Export-Checksum": result.checksum,
        "X-Export-Forced-Reexport": String(result.forcedReexport),
        "X-Export-Reexported-Count": String(result.reexportedCount),
      },
    });
  } catch (err) {
    return handlePayoutRouteError(err, "[AdminPayoutsExportAPI]:", "Failed to export payouts CSV");
  }
}
