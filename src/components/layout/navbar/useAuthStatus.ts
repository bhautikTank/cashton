"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/**
 * Navbar sign-in status, shared by the desktop header and the mobile menu.
 *
 * It reads the existing Supabase session through `/api/auth/session` (HttpOnly cookies, checked on the server);
 * it is not a separate authentication system. "loading" lasts until the first answer arrives, so the navbar
 * never shows Wallet or Login / Sign up before it knows which one is right.
 */
export type AuthStatus = "loading" | "authenticated" | "guest";

let status: AuthStatus = "loading";
let inFlight: Promise<void> | null = null;
/** Bumped on logout so an answer that was already on its way can't show the user as signed in again. */
let generation = 0;
/** True while logout is clearing the cookies: no session checks then, so the old session can't reappear. */
let loggingOut = false;
const listeners = new Set<() => void>();

function setStatus(next: AuthStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => status;
/** Server render and hydration always start as "loading" (the session is only known in the browser). */
const getServerSnapshot = (): AuthStatus => "loading";

/** Asks the server for the current session. Calls made while one is already running share it. */
export function refreshAuthStatus(): Promise<void> {
  if (loggingOut) return Promise.resolve();
  if (inFlight) return inFlight;
  const requestGeneration = generation;
  inFlight = fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" })
    .then((res) => (res.ok ? (res.json() as Promise<{ authenticated?: boolean }>) : { authenticated: false }))
    .then((data) => {
      if (requestGeneration === generation) setStatus(data.authenticated ? "authenticated" : "guest");
    })
    .catch(() => {
      if (requestGeneration === generation) setStatus("guest");
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Logout: hide signed-in items at once, then clear the session cookies on the server. */
export async function logoutAndRefreshStatus(): Promise<void> {
  generation += 1;
  inFlight = null;
  loggingOut = true;
  setStatus("guest");
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => null);
  } finally {
    loggingOut = false;
  }
  await refreshAuthStatus(); // confirm with the server (stays "guest" once the cookies are cleared)
}

/**
 * Current sign-in status. Re-checks the session on every page change (login finishes with a navigation)
 * and when the tab becomes visible again (e.g. after signing out in another tab).
 */
export function useAuthStatus(): AuthStatus {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();

  useEffect(() => {
    void refreshAuthStatus();
  }, [pathname]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshAuthStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return current;
}
