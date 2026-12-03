import type { Metadata } from "next";
import { redirect } from "next/navigation";

import LoginSignupFlow from "@/components/auth/LoginSignupFlow";
import { getAuthenticatedSession, isPhoneVerifiedForUser } from "@/lib/auth/supabase";

export const metadata: Metadata = {
  title: "Login or Signup",
  description: "Sign in or create your TheCashton account using Mobile OTP, Email OTP, or Google.",
};

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const safeNext = params.next && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/";

  const session = await getAuthenticatedSession().catch(() => null);
  if (session) {
    if (isPhoneVerifiedForUser(session.user)) {
      redirect(safeNext);
    }
  }

  const initialStep =
    session && !isPhoneVerifiedForUser(session.user)
      ? "verify-phone"
      : params.step === "verify-phone" && session
        ? "verify-phone"
        : "identifier";

  return (
    <main id="main" className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      <LoginSignupFlow
        initialStep={initialStep}
        initialError={params.error ?? null}
        authenticatedEmail={session?.user.email ?? null}
        nextPath={safeNext}
      />
    </main>
  );
}
