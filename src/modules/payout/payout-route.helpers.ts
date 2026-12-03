import { NextResponse } from "next/server";
import { z } from "zod";
import { PayoutServiceError } from "./payout.service";

const uuidSchema = z.string().uuid();

export function validateUuidParam(id: string | undefined, label: string) {
  if (!id || !uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { success: false, message: `Valid ${label} UUID is required` },
      { status: 400 }
    );
  }
  return null;
}

export async function parseJsonBodySafe(
  request: Request,
  options: { allowEmpty?: boolean } = {}
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  const rawText = await request.text().catch(() => "");
  if (rawText.trim().length === 0) {
    if (options.allowEmpty) {
      return { ok: true, data: {} };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed };
}

export function handlePayoutRouteError(err: unknown, context: string, fallbackMessage: string) {
  if (err instanceof PayoutServiceError) {
    return NextResponse.json(
      { success: false, code: err.code, message: err.message },
      { status: err.statusCode }
    );
  }
  console.error(context, err instanceof Error ? err.message : "Unknown error");
  return NextResponse.json({ success: false, message: fallbackMessage }, { status: 500 });
}
