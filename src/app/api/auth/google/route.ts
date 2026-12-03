import { NextResponse } from "next/server";

import { AuthServiceError, GENERIC_AUTH_ERROR, buildGoogleOAuthUrl } from "@/lib/auth/supabase";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const nextPath = searchParams.get("next");
  const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";

  try {
    const callbackUrl = new URL("/auth/callback", origin);
    if (safeNext !== "/") {
      callbackUrl.searchParams.set("next", safeNext);
    }
    const oauthUrl = buildGoogleOAuthUrl(callbackUrl.toString());
    return NextResponse.redirect(oauthUrl);
  } catch (error) {
    console.error("[auth] Google OAuth initiation failed:", error instanceof Error ? error.message : "unknown");
    const message = error instanceof AuthServiceError ? error.message : GENERIC_AUTH_ERROR;
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", message);
    return NextResponse.redirect(loginUrl);
  }
}
