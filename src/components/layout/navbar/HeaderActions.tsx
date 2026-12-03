"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Wallet } from "lucide-react";

import { ROUTES, prefetchFor } from "@/config/navigation";
import { logoutAndRefreshStatus, useAuthStatus } from "./useAuthStatus";

const pillBase =
  "inline-flex shrink-0 items-center justify-center gap-2.5 rounded-full font-semibold whitespace-nowrap text-brand-ink lg:font-bold transition-[filter,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";

interface ActionProps {
  className?: string;
  onNavigate?: () => void;
}

/**
 * Wallet pill, shown only to signed-in users (hidden while the session is being checked and when signed out).
 * `compact` hides the label on narrower desktop widths (label stays available to screen readers).
 */
export function WalletLink({ className = "", onNavigate, compact = false }: ActionProps & { compact?: boolean }) {
  const status = useAuthStatus();
  if (status !== "authenticated") return null;

  return (
    <Link
      href={ROUTES.wallet}
      prefetch={prefetchFor(ROUTES.wallet)}
      onClick={onNavigate}
      className={`${pillBase} bg-brand-section hover:brightness-95 ${className}`}
    >
      <Wallet aria-hidden="true" className="size-[22px] shrink-0" strokeWidth={2} />
      <span className={compact ? "sr-only xl:not-sr-only" : undefined}>Wallet</span>
    </Link>
  );
}

/** Login / Sign up when signed out, Logout when signed in; an invisible placeholder while the session is checked. */
export function AuthLink({ className = "", onNavigate }: ActionProps) {
  const router = useRouter();
  const status = useAuthStatus();

  const handleLogout = async () => {
    onNavigate?.();
    await logoutAndRefreshStatus();
    router.refresh();
  };

  if (status === "loading") {
    // Keeps the button's space so the header doesn't shift, without showing a possibly wrong button.
    return (
      <span aria-hidden="true" data-auth-placeholder="" className={`${pillBase} invisible ${className}`}>
        Login / Sign up
      </span>
    );
  }

  if (status === "authenticated") {
    return (
      <button
        type="button"
        onClick={handleLogout}
        className={`${pillBase} cursor-pointer bg-brand-section hover:brightness-95 ${className}`}
      >
        <LogOut aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2.25} />
        <span>Logout</span>
      </button>
    );
  }

  return (
    <Link
      href={ROUTES.login}
      prefetch={prefetchFor(ROUTES.login)}
      onClick={onNavigate}
      className={`${pillBase} bg-brand-lime hover:brightness-95 ${className}`}
    >
      Login / Sign up
    </Link>
  );
}
