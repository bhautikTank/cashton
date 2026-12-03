"use client";

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";

import { OTP_LENGTH, sanitizeOtpDigits } from "@/lib/auth/validation";

interface OtpInputsProps {
  value: string;
  onChange: (nextOtp: string) => void;
  disabled?: boolean;
  hasError?: boolean;
}

/**
 * Six separate numeric OTP input boxes with auto-advance, paste support,
 * backspace navigation, and mobile `one-time-code` autofill.
 */
export default function OtpInputs({ value, onChange, disabled = false, hasError = false }: OtpInputsProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => value[idx] ?? "");

  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, []);

  const focusIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, idx));
    inputsRef.current[clamped]?.focus();
    inputsRef.current[clamped]?.select();
  };

  const handleDigitChange = (idx: number, raw: string) => {
    const cleaned = sanitizeOtpDigits(raw);
    if (!cleaned) {
      const next = [...digits];
      next[idx] = "";
      onChange(next.join(""));
      return;
    }

    if (cleaned.length > 1) {
      // Handle mobile OTP autofill or multi-character input
      const nextValue = cleaned.slice(0, OTP_LENGTH);
      onChange(nextValue);
      focusIndex(Math.min(OTP_LENGTH - 1, nextValue.length - 1));
      return;
    }

    const next = [...digits];
    next[idx] = cleaned;
    onChange(next.join(""));
    if (idx < OTP_LENGTH - 1) {
      focusIndex(idx + 1);
    }
  };

  const handleKeyDown = (idx: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = "";
        onChange(next.join(""));
      } else if (idx > 0) {
        event.preventDefault();
        const next = [...digits];
        next[idx - 1] = "";
        onChange(next.join(""));
        focusIndex(idx - 1);
      }
    } else if (event.key === "ArrowLeft" && idx > 0) {
      event.preventDefault();
      focusIndex(idx - 1);
    } else if (event.key === "ArrowRight" && idx < OTP_LENGTH - 1) {
      event.preventDefault();
      focusIndex(idx + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = sanitizeOtpDigits(event.clipboardData.getData("text"));
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted);
    focusIndex(Math.min(OTP_LENGTH - 1, pasted.length - 1));
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-3" role="group" aria-label="6-digit OTP">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={idx === 0 ? OTP_LENGTH : 1}
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          aria-label={`OTP digit ${idx + 1} of ${OTP_LENGTH}`}
          aria-invalid={hasError ? true : undefined}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-12 w-full rounded-xl border bg-white text-center font-heading text-lg font-bold text-brand-ink transition-[border-color,box-shadow] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:h-14 sm:text-xl ${
            hasError
              ? "border-[#b42318] focus:ring-2 focus:ring-[#b42318]/15"
              : "border-brand-ink/25 focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/15"
          }`}
        />
      ))}
    </div>
  );
}
