"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { ROUTES, prefetchFor } from "@/config/navigation";
import { getWalletSection } from "@/config/wallet";
import {
  RESEND_COOLDOWN_SECONDS,
  detectIdentifier,
  isValidOtp,
  maskDestination,
  parseIndianMobile,
  type ParsedIdentifier,
} from "@/lib/auth/validation";
import OtpInputs from "./OtpInputs";

type FlowStep = "identifier" | "verify-phone" | "otp";
type OtpMode = "login" | "link_phone";

const PRIVACY_HREF = getWalletSection("privacy-policy")?.href ?? ROUTES.privacy;
const FRIENDLY_UNAVAILABLE_ERROR = "We're unable to process your request right now. Please try again shortly.";

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function getIdentifierValidationError(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (detectIdentifier(trimmed)) return null;
  if (/[a-zA-Z@]/.test(trimmed)) {
    return "Enter a valid email address, like name@example.com.";
  }
  return "Enter a valid 10-digit Indian mobile number (with or without +91).";
}

interface LoginSignupFlowProps {
  initialStep?: "identifier" | "verify-phone";
  initialError?: string | null;
  authenticatedEmail?: string | null;
  nextPath?: string;
}

export default function LoginSignupFlow({
  initialStep = "identifier",
  initialError = null,
  authenticatedEmail = null,
  nextPath = "/",
}: LoginSignupFlowProps) {
  const router = useRouter();
  const [step, setStep] = useState<FlowStep>(initialStep);
  const [otpMode, setOtpMode] = useState<OtpMode>(initialStep === "verify-phone" ? "link_phone" : "login");
  const [rawInput, setRawInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [activeTarget, setActiveTarget] = useState<ParsedIdentifier | null>(null);
  const [otp, setOtp] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const parsedIdentifier = detectIdentifier(rawInput);
  const identifierError = getIdentifierValidationError(rawInput);

  const parsedPhone = parseIndianMobile(phoneInput);
  const phoneError =
    phoneInput.trim().length > 0 && !parsedPhone
      ? "Enter a valid 10-digit Indian mobile number (with or without +91)."
      : null;

  const sendOtpRequest = async (identifierValue: string, mode: OtpMode, target: ParsedIdentifier) => {
    setSending(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifierValue, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        cooldownSeconds?: number;
        retryAfterSeconds?: number;
      };

      if (!res.ok || !data.ok) {
        if (typeof data.retryAfterSeconds === "number") {
          setCooldown(data.retryAfterSeconds);
        }
        setError(res.status >= 500 ? FRIENDLY_UNAVAILABLE_ERROR : (data.error ?? FRIENDLY_UNAVAILABLE_ERROR));
        return;
      }

      setActiveTarget(target);
      setOtpMode(mode);
      setOtp("");
      setCooldown(data.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
      setStep("otp");
    } catch {
      setError(FRIENDLY_UNAVAILABLE_ERROR);
    } finally {
      setSending(false);
    }
  };

  const handleIdentifierSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!parsedIdentifier || sending) return;
    await sendOtpRequest(parsedIdentifier.normalized, "login", parsedIdentifier);
  };

  const handlePhoneSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!parsedPhone || sending) return;
    await sendOtpRequest(parsedPhone.normalized, "link_phone", {
      kind: "phone",
      normalized: parsedPhone.normalized,
      digits: parsedPhone.digits,
    });
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeTarget || !isValidOtp(otp) || verifying) return;

    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: activeTarget.normalized,
          otp,
          mode: otpMode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        requiresPhoneVerification?: boolean;
      };

      if (!res.ok || !data.ok) {
        setError(res.status >= 500 ? FRIENDLY_UNAVAILABLE_ERROR : (data.error ?? "Invalid or expired OTP. Please try again."));
        return;
      }

      if (data.requiresPhoneVerification) {
        setOtp("");
        setStep("verify-phone");
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError(FRIENDLY_UNAVAILABLE_ERROR);
    } finally {
      setVerifying(false);
    }
  };

  const handleResendOtp = async () => {
    if (!activeTarget || cooldown > 0 || sending) return;
    await sendOtpRequest(activeTarget.normalized, otpMode, activeTarget);
  };

  const handleEditDestination = () => {
    setError(null);
    setOtp("");
    setStep(otpMode === "link_phone" ? "verify-phone" : "identifier");
  };

  const googleHref =
    nextPath !== "/" ? `/api/auth/google?next=${encodeURIComponent(nextPath)}` : "/api/auth/google";

  return (
    <div className="w-full max-w-[440px] rounded-3xl border border-brand-ink/10 bg-white p-6 shadow-[0_12px_32px_-16px_rgb(23_23_23/0.16)] sm:p-9">
      {/* Screen 1: Login / Signup (matching reference prototype layout) */}
      {step === "identifier" && (
        <div className="flex flex-col">
          <Link
            href={ROUTES.home}
            aria-label="Back to Home"
            className="-ml-2 inline-flex size-10 items-center justify-center rounded-full text-brand-ink transition-colors hover:bg-brand-section focus-visible:outline-2 focus-visible:outline-brand-ink"
          >
            <ArrowLeft aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </Link>

          <h1 className="mt-4 font-heading text-[28px] font-bold tracking-tight text-brand-ink sm:text-[32px]">
            Login or signup
          </h1>
          <p className="mt-1 text-sm text-brand-ink/75 sm:text-[15px]">We will send an OTP to verify</p>

          <form noValidate onSubmit={handleIdentifierSubmit} className="mt-7 flex flex-col">
            {/* Outlined input with label on top border */}
            <div>
              <div
                className={`relative flex h-14 items-center rounded-xl border bg-white px-4 transition-[border-color,box-shadow] ${
                  identifierError || error
                    ? "border-[#b42318] focus-within:ring-2 focus-within:ring-[#b42318]/15"
                    : "border-brand-ink/40 focus-within:border-brand-ink focus-within:ring-2 focus-within:ring-brand-ink/15"
                }`}
              >
                <label
                  htmlFor="auth-identifier"
                  className="absolute -top-2.5 left-3.5 bg-white px-1.5 text-xs font-medium text-brand-ink/75 sm:text-[13px]"
                >
                  Enter mobile number or email
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  autoComplete="username"
                  value={rawInput}
                  onChange={(e) => {
                    setRawInput(e.target.value);
                    if (error) setError(null);
                  }}
                  aria-invalid={identifierError || error ? true : undefined}
                  className="h-full min-w-0 flex-1 bg-transparent text-base text-brand-ink focus:outline-none"
                />
                {parsedIdentifier && (
                  <span className="ml-2 shrink-0 rounded-full bg-brand-section px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink">
                    {parsedIdentifier.kind === "phone" ? "Mobile OTP" : "Email OTP"}
                  </span>
                )}
              </div>
              {identifierError && (
                <p role="alert" className="mt-1.5 text-xs text-[#b42318]">
                  {identifierError}
                </p>
              )}
            </div>

            {/* Or divider */}
            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent to-brand-ink/15" />
              <span className="text-xs font-medium text-brand-ink/60">Or</span>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent to-brand-ink/15" />
            </div>

            {/* Continue with Google (centered label + circular G button) */}
            <div className="flex flex-col items-center gap-3">
              <span className="text-sm font-medium text-brand-ink">Continue with Google</span>
              <a
                href={googleHref}
                aria-label="Continue with Google"
                className="inline-flex size-12 items-center justify-center rounded-full border border-brand-ink/15 bg-white shadow-xs transition-colors hover:bg-brand-section/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
              >
                <GoogleIcon />
              </a>
            </div>

            {/* Terms & Privacy Policy */}
            <p className="mt-7 text-left text-xs leading-relaxed text-brand-ink/65 sm:text-[13px]">
              By continuing, you agree to TheCashton&apos;s{" "}
              <Link
                href={ROUTES.terms}
                prefetch={prefetchFor(ROUTES.terms)}
                className="font-semibold text-brand-ink underline underline-offset-2 hover:text-brand-ink/80"
              >
                terms &amp; conditions
              </Link>{" "}
              and{" "}
              <Link
                href={PRIVACY_HREF}
                prefetch={prefetchFor(PRIVACY_HREF)}
                className="font-semibold text-brand-ink underline underline-offset-2 hover:text-brand-ink/80"
              >
                privacy policy
              </Link>
              .
            </p>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-[#fde8e6] px-3.5 py-2.5 text-sm text-[#b42318]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!parsedIdentifier || sending}
              className="mt-6 inline-flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-lime px-6 text-base font-bold text-brand-ink transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {sending ? "Sending OTP…" : "Continue"}
            </button>
          </form>
        </div>
      )}

      {/* Google First-Time Phone Verification */}
      {step === "verify-phone" && (
        <div className="flex flex-col">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-brand-ink sm:text-[28px]">
            Enter your phone number
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-brand-ink/70 sm:text-[15px]">
            We will send an OTP to verify your mobile number.
          </p>
          {authenticatedEmail && (
            <p className="mt-2.5 rounded-xl bg-brand-section/70 px-3.5 py-2 text-xs text-brand-ink/80">
              Google account: <span className="font-semibold text-brand-ink">{authenticatedEmail}</span>
            </p>
          )}

          <form noValidate onSubmit={handlePhoneSubmit} className="mt-7 flex flex-col gap-4">
            <div>
              <label htmlFor="auth-google-phone" className="sr-only">
                Mobile number
              </label>
              <div
                className={`flex items-center overflow-hidden rounded-xl border bg-white focus-within:ring-2 ${
                  phoneError || error
                    ? "border-[#b42318] focus-within:ring-[#b42318]/15"
                    : "border-brand-ink/25 focus-within:border-brand-ink focus-within:ring-brand-ink/15"
                }`}
              >
                <span className="border-r border-brand-ink/15 bg-brand-section/50 px-3.5 py-3.5 text-sm font-semibold text-brand-ink">
                  +91
                </span>
                <input
                  id="auth-google-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="Enter 10-digit mobile number"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    if (error) setError(null);
                  }}
                  aria-invalid={phoneError || error ? true : undefined}
                  className="h-13 min-w-0 flex-1 bg-transparent px-3.5 text-base text-brand-ink placeholder:text-brand-ink/45 focus:outline-none"
                />
              </div>
              {phoneError && (
                <p role="alert" className="mt-1.5 text-xs text-[#b42318]">
                  {phoneError}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-[#fde8e6] px-3.5 py-2.5 text-sm text-[#b42318]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!parsedPhone || sending}
              className="mt-1 inline-flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-lime px-6 text-base font-bold text-brand-ink transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {sending ? "Sending OTP…" : "Continue"}
            </button>
          </form>
        </div>
      )}

      {/* Enter OTP Screen */}
      {step === "otp" && activeTarget && (
        <div className="flex flex-col">
          <button
            type="button"
            onClick={handleEditDestination}
            aria-label="Go back"
            className="-ml-2 inline-flex size-10 items-center justify-center rounded-full text-brand-ink transition-colors hover:bg-brand-section focus-visible:outline-2 focus-visible:outline-brand-ink"
          >
            <ArrowLeft aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>

          <h1 className="mt-3 font-heading text-2xl font-bold tracking-tight text-brand-ink sm:text-[28px]">
            Enter OTP
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-brand-ink/70 sm:text-[15px]">
            <span>OTP sent to {maskDestination(activeTarget)}</span>
            <button
              type="button"
              onClick={handleEditDestination}
              className="cursor-pointer font-semibold text-brand-ink underline underline-offset-2 hover:text-brand-ink/80 focus-visible:outline-2 focus-visible:outline-brand-ink"
            >
              Edit
            </button>
          </p>

          <form noValidate onSubmit={handleVerifyOtp} className="mt-7 flex flex-col gap-5">
            <OtpInputs value={otp} onChange={setOtp} disabled={verifying} hasError={Boolean(error)} />

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-brand-ink/65">Haven&apos;t received the OTP?</span>
              {cooldown > 0 ? (
                <span className="font-semibold text-brand-ink/65">Resend in {cooldown}s</span>
              ) : (
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={sending}
                  className="cursor-pointer font-semibold text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-4 hover:text-brand-ink/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? "Sending…" : "Resend OTP"}
                </button>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-[#fde8e6] px-3.5 py-2.5 text-sm text-[#b42318]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!isValidOtp(otp) || verifying}
              className="mt-1 inline-flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-lime px-6 text-base font-bold text-brand-ink transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifying && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {verifying ? "Verifying…" : "Verify OTP"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
