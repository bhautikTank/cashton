"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function OAuthCallbackCompleteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    const params = new URLSearchParams(hash);
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token") ?? "";
    const expiresIn = Number(params.get("expires_in") ?? "3600");
    const hashError = params.get("error_description") ?? params.get("error");
    const nextParam = searchParams.get("next");
    const safeNext = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

    if (hashError) {
      queueMicrotask(() => setError(hashError));
      return;
    }

    if (!accessToken) {
      queueMicrotask(() => setError("Google sign-in could not be completed. Please try again."));
      return;
    }

    let cancelled = false;
    fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken, refreshToken, expiresIn }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          requiresPhoneVerification?: boolean;
          error?: string;
        };
        if (!res.ok || !data.authenticated) {
          throw new Error(data.error ?? "Unable to complete Google sign-in.");
        }
        if (cancelled) return;
        if (data.requiresPhoneVerification) {
          const target =
            safeNext !== "/"
              ? `/login?step=verify-phone&next=${encodeURIComponent(safeNext)}`
              : "/login?step=verify-phone";
          router.replace(target);
        } else {
          router.replace(safeNext);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to complete Google sign-in.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  return (
    <main id="main" className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-[440px] rounded-2xl border border-brand-ink/10 bg-white p-8 text-center">
        {error ? (
          <>
            <h1 className="font-heading text-xl font-semibold text-brand-ink">Sign-in could not be completed</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#b42318]">{error}</p>
            <Link
              href="/login"
              className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-brand-lime px-6 text-sm font-bold text-brand-ink transition-[filter] hover:brightness-95"
            >
              Back to Login
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-heading text-xl font-semibold text-brand-ink">Completing sign-in…</h1>
            <p className="mt-2 text-sm text-brand-ink/70">Please wait while we verify your Google account.</p>
          </>
        )}
      </div>
    </main>
  );
}

export default function OAuthCallbackCompletePage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="flex flex-1 items-center justify-center px-4 py-12">
          <div className="w-full max-w-[440px] rounded-2xl border border-brand-ink/10 bg-white p-8 text-center">
            <h1 className="font-heading text-xl font-semibold text-brand-ink">Completing sign-in…</h1>
          </div>
        </main>
      }
    >
      <OAuthCallbackCompleteContent />
    </Suspense>
  );
}
