import { NextResponse } from "next/server";

import {
  AuthServiceError,
  GENERIC_AUTH_ERROR,
  exchangeSupabaseAuthCode,
  isPhoneVerifiedForUser,
  setAuthSessionCookies,
} from "@/lib/auth/supabase";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const nextParam = searchParams.get("next");
  const safeNext = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  const oauthError = searchParams.get("error_description") ?? searchParams.get("error");
  if (oauthError) {
    console.error("[auth] Google OAuth callback returned error:", oauthError);
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", GENERIC_AUTH_ERROR);
    return NextResponse.redirect(loginUrl);
  }

  const code = searchParams.get("code");
  if (!code) {
    const completeUrl = new URL("/auth/callback/complete", origin);
    if (safeNext !== "/") {
      completeUrl.searchParams.set("next", safeNext);
    }
    return NextResponse.redirect(completeUrl);
  }

  try {
    const session = await exchangeSupabaseAuthCode(code);
    await setAuthSessionCookies(session);

    if (!isPhoneVerifiedForUser(session.user)) {
      const verifyPhoneUrl = new URL("/login", origin);
      verifyPhoneUrl.searchParams.set("step", "verify-phone");
      if (safeNext !== "/") {
        verifyPhoneUrl.searchParams.set("next", safeNext);
      }
      return NextResponse.redirect(verifyPhoneUrl);
    }

    return NextResponse.redirect(new URL(safeNext, origin));
  } catch (error) {
    const message =
      error instanceof AuthServiceError
        ? error.message
        : "Google sign-in could not be completed. Please try again.";
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", message);
    return NextResponse.redirect(loginUrl);
  }
}
