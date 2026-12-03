"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CircleCheck, Info, Pencil } from "lucide-react";

import { OTP_LENGTH, RESEND_COOLDOWN_SECONDS, isCompleteOtp, normalizeOtp, ui } from "./demo";

type Mode = "view" | "edit" | "verify";

interface VerifiedContactCardProps {
  title: string;
  /** Lower-case noun used in messages, e.g. "email address" or "phone number". */
  noun: string;
  /** How the code would be delivered, e.g. "email" or "SMS". */
  channel: string;
  value: string;
  onVerified: (value: string) => void;
  /** Tells the page whether this field is being edited or verified (Save Changes waits for it). */
  onEditingChange?: (editing: boolean) => void;
  inputLabel: string;
  inputType: "email" | "tel";
  autoComplete: string;
  inputMode: "email" | "numeric";
  /** Omit for inputs that are normalized as you type (phone), so pasted "+91 …" isn’t cut off. */
  maxLength?: number;
  placeholder: string;
  /** Fixed text shown before the input, e.g. "+91". */
  prefix?: string;
  normalize: (raw: string) => string;
  validate: (value: string, current: string) => string | null;
  format: (value: string) => string;
}

/**
 * Email / phone card: view → Edit → Send OTP → enter 6-digit code → Verify.
 *
 * DEMO ONLY: no code is generated, sent or checked, and nothing is saved.
 * "Verify" accepts any 6 digits and only updates local state, and every step says so on screen.
 */
export default function VerifiedContactCard({
  title,
  noun,
  channel,
  value,
  onVerified,
  onEditingChange,
  inputLabel,
  inputType,
  autoComplete,
  inputMode,
  maxLength,
  placeholder,
  prefix,
  normalize,
  validate,
  format,
}: VerifiedContactCardProps) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  /** When the resend cooldown ends (ms timestamp). The countdown is derived from it, so it stays accurate even if timers are throttled. */
  const cooldownEnd = useRef(0);
  const [resent, setResent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const otpRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<Mode | null>(null);

  // Resend cooldown: while it runs, recompute the seconds left from the end time.
  const coolingDown = secondsLeft > 0;
  useEffect(() => {
    if (!coolingDown) return;
    const timer = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((cooldownEnd.current - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [coolingDown]);

  const startCooldown = () => {
    cooldownEnd.current = Date.now() + RESEND_COOLDOWN_SECONDS * 1000;
    setSecondsLeft(RESEND_COOLDOWN_SECONDS);
  };

  // Move focus to the main control of the new step.
  useEffect(() => {
    const target =
      focusAfter.current === "edit" ? inputRef.current : focusAfter.current === "verify" ? otpRef.current : focusAfter.current === "view" ? editRef.current : null;
    target?.focus();
    focusAfter.current = null;
  }, [mode]);

  const go = (next: Mode) => {
    focusAfter.current = next;
    setMode(next);
    onEditingChange?.(next !== "view");
  };

  const startEdit = (initial = "") => {
    setDraft(initial);
    setError(null);
    setNotice(null);
    go("edit");
  };

  const cancel = () => {
    setError(null);
    setOtp("");
    setOtpError(null);
    setSecondsLeft(0);
    go("view");
  };

  const sendOtp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = normalize(draft);
    const problem = validate(next, value);
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    // DEMO: a real implementation would ask the server to send a code here.
    setPending(next);
    setOtp("");
    setOtpError(null);
    setResent(false);
    startCooldown();
    go("verify");
  };

  const resend = () => {
    if (secondsLeft > 0) return;
    // DEMO: nothing is sent.
    setOtp("");
    setOtpError(null);
    setResent(true);
    startCooldown();
    otpRef.current?.focus();
  };

  const verify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isCompleteOtp(otp)) {
      setOtpError(`Enter the ${OTP_LENGTH}-digit code.`);
      otpRef.current?.focus();
      return;
    }
    // DEMO: the code is NOT checked. Only the on-screen value changes.
    onVerified(pending);
    setOtp("");
    setSecondsLeft(0);
    setNotice(
      `Demo only: your ${noun} now shows ${format(pending)} in this preview. It wasn’t verified or saved, and will reset when you reload the page.`,
    );
    go("view");
  };

  const countdown = `0:${String(secondsLeft).padStart(2, "0")}`;

  const label = (
    <h2 id={`${id}-title`} className={ui.boxLabel}>
      {title}
    </h2>
  );

  return (
    <section aria-labelledby={`${id}-title`} className={ui.column}>
      {mode === "view" && (
        <div className={`${ui.box} ${ui.boxIdle}`}>
          {label}
          <p className={ui.value}>{value ? format(value) : <span className={ui.empty}>Not added</span>}</p>
          <button ref={editRef} type="button" onClick={() => startEdit()} aria-label={`Edit ${noun}`} className={ui.edit}>
            <Pencil aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>
        </div>
      )}

      {mode === "edit" && (
        <form noValidate onSubmit={sendOtp}>
          <div className={`${ui.box} ${error ? ui.boxError : ui.boxEditing}`}>
            {label}
            {prefix && (
              <span aria-hidden="true" className="shrink-0 text-base text-brand-ink/65 sm:text-[17px]">
                {prefix}
              </span>
            )}
            <input
              ref={inputRef}
              id={`${id}-input`}
              type={inputType}
              inputMode={inputMode}
              autoComplete={autoComplete}
              maxLength={maxLength}
              placeholder={placeholder}
              value={draft}
              onChange={(event) => {
                setDraft(inputType === "tel" ? normalize(event.target.value) : event.target.value);
                if (error) setError(null);
              }}
              aria-label={inputLabel}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
              className={ui.boxInput}
            />
          </div>
          {error && (
            <p id={`${id}-error`} role="alert" className={ui.error}>
              {error}
            </p>
          )}
          <p id={`${id}-help`} className={ui.help}>
            {prefix ? `Country code ${prefix}. ` : ""}We’ll ask you to verify it with a {OTP_LENGTH}-digit code sent by {channel}.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" className={ui.primary}>
              Send OTP
            </button>
            <button type="button" onClick={cancel} className={ui.secondary}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === "verify" && (
        <form noValidate onSubmit={verify}>
          <div className={`${ui.box} ${ui.boxIdle}`}>
            {label}
            <p className={ui.value}>{format(pending)}</p>
            <button type="button" onClick={() => startEdit(pending)} className={`${ui.textButton} shrink-0`}>
              Change<span className="sr-only"> {noun}</span>
            </button>
          </div>

          <p role="status" className={`${ui.notice} mt-4`}>
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
            <span>
              <span className={`${ui.demoBadge} mr-1.5`}>Demo</span>
              No code was sent to <strong className="font-semibold wrap-anywhere">{format(pending)}</strong>. Real {channel} verification isn’t connected yet, so
              enter any {OTP_LENGTH} digits to preview this step.
              {resent && " Resend was also a demo: no new code was sent."}
            </span>
          </p>

          <div className={`${ui.box} ${otpError ? ui.boxError : ui.boxEditing} mt-6`}>
            <label htmlFor={`${id}-otp`} className={ui.boxLabel}>
              Enter the {OTP_LENGTH}-digit code
            </label>
            <input
              ref={otpRef}
              id={`${id}-otp`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={OTP_LENGTH}
              value={otp}
              onChange={(event) => {
                setOtp(normalizeOtp(event.target.value));
                if (otpError) setOtpError(null);
              }}
              aria-invalid={otpError ? true : undefined}
              aria-describedby={otpError ? `${id}-otp-error` : undefined}
              className={`${ui.boxInput} text-lg font-semibold tracking-[0.4em] sm:text-lg`}
            />
          </div>
          {otpError && (
            <p id={`${id}-otp-error`} role="alert" className={ui.error}>
              {otpError}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 text-[15px]">
            <button type="button" onClick={resend} disabled={secondsLeft > 0} className={ui.textButton}>
              {secondsLeft > 0 ? (
                <span>
                  Resend code in <span className="tabular-nums">{countdown}</span>
                </span>
              ) : (
                "Resend code"
              )}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" className={ui.primary}>
              Verify OTP
            </button>
            <button type="button" onClick={cancel} className={ui.secondary}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {notice && mode === "view" && (
        <p role="status" className={`${ui.notice} mt-3`}>
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
          {notice}
        </p>
      )}
    </section>
  );
}
