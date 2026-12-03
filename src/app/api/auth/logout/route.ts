import { NextResponse } from "next/server";

import { clearAuthSessionCookies } from "@/lib/auth/supabase";

export async function POST() {
  await clearAuthSessionCookies();
  return NextResponse.json({ ok: true });
}
