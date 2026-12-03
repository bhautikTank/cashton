import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  AuthServiceError,
  OTP_ATTEMPTS_COOKIE,
  getAuthenticatedSession,
  isLikelyNewUser,
  isPhoneVerifiedForUser,
  setAuthSessionCookies,
  verifySupabaseOtp,
} from "@/lib/auth/supabase";
import { MAX_OTP_ATTEMPTS, detectIdentifier, isValidOtp, parseIndianMobile } from "@/lib/auth/validation";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      identifier?: string;
      otp?: string;
      mode?: "login" | "link_phone";
    };

    const mode = body.mode === "link_phone" ? "link_phone" : "login";
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    const rawIdentifier = typeof body.identifier === "string" ? body.identifier : "";

    if (!isValidOtp(otp)) {
      return NextResponse.json({ error: "Enter the complete 6-digit OTP.", code: "INVALID_OTP_FORMAT" }, { status: 400 });
    }

    const store = await cookies();
    const attempts = Number(store.get(OTP_ATTEMPTS_COOKIE)?.value ?? "0");
    if (attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        {
          error: "Too many incorrect OTP attempts. Please request a new OTP.",
          code: "OTP_ATTEMPTS_EXCEEDED",
        },
        { status: 429 },
      );
    }

    if (mode === "link_phone") {
      const currentSession = await getAuthenticatedSession();
      if (!currentSession) {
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

      try {
        const verifiedSession = await verifySupabaseOtp({
          type: "phone_change",
          destination: mobile.normalized,
          token: otp,
          accessToken: currentSession.accessToken,
        });

        await setAuthSessionCookies(verifiedSession);
        const res = NextResponse.json({
          ok: true,
          user: {
            id: verifiedSession.user.id,
            email: verifiedSession.user.email ?? null,
            phone: verifiedSession.user.phone ?? mobile.normalized,
          },
          isNewUser: false,
          requiresPhoneVerification: false,
        });
        res.cookies.delete(OTP_ATTEMPTS_COOKIE);
        return res;
      } catch (err) {
        const nextAttempts = attempts + 1;
        const status = err instanceof AuthServiceError ? err.status : 400;
        const message = err instanceof AuthServiceError ? err.message : "Invalid OTP.";
        const res = NextResponse.json(
          { error: message, code: err instanceof AuthServiceError ? err.code : "OTP_VERIFY_FAILED" },
          { status },
        );
        res.cookies.set(OTP_ATTEMPTS_COOKIE, String(nextAttempts), {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 600,
        });
        return res;
      }
    }

    const parsed = detectIdentifier(rawIdentifier);
    if (!parsed) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Indian mobile number or email address.", code: "INVALID_IDENTIFIER" },
        { status: 400 },
      );
    }

    try {
      const session = await verifySupabaseOtp({
        type: parsed.kind === "phone" ? "sms" : "email",
        destination: parsed.normalized,
        token: otp,
      });

      await setAuthSessionCookies(session);
      const res = NextResponse.json({
        ok: true,
        user: {
          id: session.user.id,
          email: session.user.email ?? null,
          phone: session.user.phone ?? null,
        },
        isNewUser: isLikelyNewUser(session.user),
        requiresPhoneVerification: parsed.kind === "email" ? false : !isPhoneVerifiedForUser(session.user),
      });
      res.cookies.delete(OTP_ATTEMPTS_COOKIE);
      return res;
    } catch (err) {
      const nextAttempts = attempts + 1;
      const status = err instanceof AuthServiceError ? err.status : 400;
      const message = err instanceof AuthServiceError ? err.message : "Invalid OTP.";
      const res = NextResponse.json(
        { error: message, code: err instanceof AuthServiceError ? err.code : "OTP_VERIFY_FAILED" },
        { status },
      );
      res.cookies.set(OTP_ATTEMPTS_COOKIE, String(nextAttempts), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      });
      return res;
    }
  } catch (error) {
    if (error instanceof AuthServiceError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Unable to verify OTP right now. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
