import { NextResponse } from "next/server";

import {
  AuthServiceError,
  getAuthenticatedSession,
  getSupabaseUser,
  isPhoneVerifiedForUser,
  setAuthSessionCookies,
} from "@/lib/auth/supabase";

export async function GET() {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ authenticated: false, user: null, requiresPhoneVerification: false });
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.user.id,
        email: session.user.email ?? null,
        phone: session.user.phone ?? null,
      },
      requiresPhoneVerification: !isPhoneVerifiedForUser(session.user),
    });
  } catch {
    return NextResponse.json({ authenticated: false, user: null, requiresPhoneVerification: false });
  }
}

/**
 * Accepts an OAuth access_token + refresh_token from the /auth/callback/complete
 * client handoff, verifies it server-side against Supabase /auth/v1/user, and
 * stores it in HttpOnly session cookies.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      accessToken?: string;
      refreshToken?: string;
      expiresIn?: number;
    };

    const accessToken = typeof body.accessToken === "string" ? body.accessToken.trim() : "";
    const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken.trim() : "";

    if (!accessToken) {
      return NextResponse.json({ error: "Missing access token." }, { status: 400 });
    }

    const user = await getSupabaseUser(accessToken);
    await setAuthSessionCookies({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: typeof body.expiresIn === "number" ? body.expiresIn : 3600,
      user,
    });

    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email ?? null,
        phone: user.phone ?? null,
      },
      requiresPhoneVerification: !isPhoneVerifiedForUser(user),
    });
  } catch (error) {
    if (error instanceof AuthServiceError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: "Unable to establish session." }, { status: 500 });
  }
}
