import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  AuthServiceError,
  OTP_ATTEMPTS_COOKIE,
  OTP_COOLDOWN_COOKIE,
  getAuthenticatedSession,
  sendSupabaseOtp,
  sendSupabasePhoneLinkOtp,
} from "@/lib/auth/supabase";
import { RESEND_COOLDOWN_SECONDS, detectIdentifier, parseIndianMobile } from "@/lib/auth/validation";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      identifier?: string;
      mode?: "login" | "link_phone";
    };

    const mode = body.mode === "link_phone" ? "link_phone" : "login";
    const rawIdentifier = typeof body.identifier === "string" ? body.identifier : "";

    const store = await cookies();
    const cooldownUntilRaw = store.get(OTP_COOLDOWN_COOKIE)?.value;
    const cooldownUntil = cooldownUntilRaw ? Number(cooldownUntilRaw) : 0;
    const now = Date.now();
    if (cooldownUntil > now) {
      const remaining = Math.ceil((cooldownUntil - now) / 1000);
      return NextResponse.json(
        {
          error: `Please wait ${remaining}s before requesting another OTP.`,
          code: "RATE_LIMITED",
          retryAfterSeconds: remaining,
        },
        { status: 429 },
      );
    }

    if (mode === "link_phone") {
      const session = await getAuthenticatedSession();
      if (!session) {
        return NextResponse.json(
          { error: "Your Google session has expired. Please sign in with Google again.", code: "SESSION_REQUIRED" },
          { status: 401 },
        );
      }

      const mobile = parseIndianMobile(rawIdentifier);
      if (!mobile) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Indian mobile number.", code: "INVALID_PHONE" },
          { status: 400 },
        );
      }

      await sendSupabasePhoneLinkOtp(session.accessToken, mobile.normalized);

      const response = NextResponse.json({
        ok: true,
        kind: "phone" as const,
        destination: mobile.normalized,
        cooldownSeconds: RESEND_COOLDOWN_SECONDS,
      });
      response.cookies.set(OTP_COOLDOWN_COOKIE, String(now + RESEND_COOLDOWN_SECONDS * 1000), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: RESEND_COOLDOWN_SECONDS,
      });
      response.cookies.delete(OTP_ATTEMPTS_COOKIE);
      return response;
    }

    const parsed = detectIdentifier(rawIdentifier);
    if (!parsed) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Indian mobile number or email address.", code: "INVALID_IDENTIFIER" },
        { status: 400 },
      );
    }

    await sendSupabaseOtp(parsed.kind, parsed.normalized);

    const response = NextResponse.json({
      ok: true,
      kind: parsed.kind,
      destination: parsed.normalized,
      cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    });
    response.cookies.set(OTP_COOLDOWN_COOKIE, String(now + RESEND_COOLDOWN_SECONDS * 1000), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: RESEND_COOLDOWN_SECONDS,
    });
    response.cookies.delete(OTP_ATTEMPTS_COOKIE);
    return response;
  } catch (error) {
    if (error instanceof AuthServiceError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Unable to send OTP right now. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
