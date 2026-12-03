import { cookies } from "next/headers";

export const ACCESS_TOKEN_COOKIE = "tc_sb_access_token";
export const REFRESH_TOKEN_COOKIE = "tc_sb_refresh_token";
export const OTP_COOLDOWN_COOKIE = "tc_otp_cooldown";
export const OTP_ATTEMPTS_COOKIE = "tc_otp_attempts";

export interface SupabaseUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  email_confirmed_at?: string | null;
  phone_confirmed_at?: string | null;
  created_at?: string;
  last_sign_in_at?: string;
  app_metadata?: { provider?: string; providers?: string[] };
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseSession {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user: SupabaseUser;
}

export class AuthServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "AUTH_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const GENERIC_AUTH_ERROR = "We're unable to process your request right now. Please try again shortly.";

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    console.error("[auth] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
    throw new AuthServiceError(GENERIC_AUTH_ERROR, 503, "AUTH_NOT_CONFIGURED");
  }
  return { url, anonKey };
}

async function supabaseAuthFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: Record<string, unknown>;
    accessToken?: string;
  } = {},
): Promise<T> {
  const { url, anonKey } = getSupabaseConfig();
  const headers: Record<string, string> = {
    apikey: anonKey,
    "Content-Type": "application/json",
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${url}/auth/v1${path}`, {
      method: options.method ?? "POST",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    console.error(`[auth] Network error calling auth endpoint (${path}):`, err instanceof Error ? err.message : "unknown");
    throw new AuthServiceError(GENERIC_AUTH_ERROR, 502, "NETWORK_ERROR");
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const rawMsg =
      (typeof data.msg === "string" && data.msg) ||
      (typeof data.error_description === "string" && data.error_description) ||
      (typeof data.message === "string" && data.message) ||
      (typeof data.error === "string" && data.error) ||
      "Authentication request failed.";
    const code =
      (typeof data.error_code === "string" && data.error_code) ||
      (typeof data.error === "string" && data.error) ||
      "SUPABASE_ERROR";
    console.error(`[auth] Auth request failed (${path}, status=${res.status}, code=${code}): ${rawMsg}`);
    throw new AuthServiceError(mapSupabaseErrorMessage(rawMsg, code), res.status, code);
  }

  return data as T;
}

function mapSupabaseErrorMessage(raw: string, code: string): string {
  const lower = raw.toLowerCase();
  if (code === "otp_expired" || lower.includes("expired")) {
    return "This OTP has expired. Please request a new OTP.";
  }
  if (lower.includes("invalid") && (lower.includes("otp") || lower.includes("token"))) {
    return "Invalid OTP. Please check the 6-digit code and try again.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many OTP requests. Please wait a moment before trying again.";
  }
  return GENERIC_AUTH_ERROR;
}

export async function sendSupabaseOtp(
  kind: "phone" | "email",
  normalizedDestination: string,
): Promise<void> {
  const body =
    kind === "phone"
      ? { phone: normalizedDestination, create_user: true }
      : { email: normalizedDestination, create_user: true };

  await supabaseAuthFetch("/otp", { method: "POST", body });
}

export async function sendSupabasePhoneLinkOtp(
  accessToken: string,
  normalizedPhone: string,
): Promise<void> {
  await supabaseAuthFetch("/user", {
    method: "PUT",
    accessToken,
    body: { phone: normalizedPhone },
  });
}

export async function verifySupabaseOtp(params: {
  type: "sms" | "email" | "phone_change";
  destination: string;
  token: string;
  accessToken?: string;
}): Promise<SupabaseSession> {
  const body =
    params.type === "email"
      ? { type: "email", email: params.destination, token: params.token }
      : { type: params.type, phone: params.destination, token: params.token };

  return supabaseAuthFetch<SupabaseSession>("/verify", {
    method: "POST",
    body,
    accessToken: params.accessToken,
  });
}

export async function getSupabaseUser(accessToken: string): Promise<SupabaseUser> {
  return supabaseAuthFetch<SupabaseUser>("/user", {
    method: "GET",
    accessToken,
  });
}

export async function refreshSupabaseSession(refreshToken: string): Promise<SupabaseSession> {
  return supabaseAuthFetch<SupabaseSession>("/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export async function exchangeSupabaseAuthCode(authCode: string, codeVerifier?: string): Promise<SupabaseSession> {
  return supabaseAuthFetch<SupabaseSession>("/token?grant_type=pkce", {
    method: "POST",
    body: codeVerifier ? { auth_code: authCode, code_verifier: codeVerifier } : { auth_code: authCode },
  });
}

export function buildGoogleOAuthUrl(redirectTo: string): string {
  const { url } = getSupabaseConfig();
  const query = new URLSearchParams({
    provider: "google",
    redirect_to: redirectTo,
    prompt: "select_account",
  });
  return `${url}/auth/v1/authorize?${query.toString()}`;
}

export function isPhoneVerifiedForUser(user: SupabaseUser): boolean {
  return Boolean(user.phone && user.phone.trim().length > 0 && user.phone_confirmed_at);
}

export function isLikelyNewUser(user: SupabaseUser): boolean {
  if (!user.created_at || !user.last_sign_in_at) return false;
  const created = Date.parse(user.created_at);
  const lastSignIn = Date.parse(user.last_sign_in_at);
  if (Number.isNaN(created) || Number.isNaN(lastSignIn)) return false;
  return Math.abs(lastSignIn - created) < 15_000;
}

export async function setAuthSessionCookies(session: SupabaseSession): Promise<void> {
  const store = await cookies();
  const isProd = process.env.NODE_ENV === "production";
  const maxAge = session.expires_in && session.expires_in > 0 ? session.expires_in : 3600;

  store.set(ACCESS_TOKEN_COOKIE, session.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge,
  });

  if (session.refresh_token) {
    store.set(REFRESH_TOKEN_COOKIE, session.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
}

export async function clearAuthSessionCookies(): Promise<void> {
  const store = await cookies();
  store.delete(ACCESS_TOKEN_COOKIE);
  store.delete(REFRESH_TOKEN_COOKIE);
}

export async function getAuthenticatedSession(): Promise<{
  user: SupabaseUser;
  accessToken: string;
} | null> {
  const store = await cookies();
  const accessToken = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = store.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!accessToken && !refreshToken) return null;

  if (accessToken) {
    try {
      const user = await getSupabaseUser(accessToken);
      return { user, accessToken };
    } catch {
      // Fall through to refresh token if access token expired.
    }
  }

  if (refreshToken) {
    try {
      const refreshed = await refreshSupabaseSession(refreshToken);
      await setAuthSessionCookies(refreshed);
      return { user: refreshed.user, accessToken: refreshed.access_token };
    } catch {
      return null;
    }
  }

  return null;
}
