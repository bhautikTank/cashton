export const OTP_LENGTH = 6;
export const RESEND_COOLDOWN_SECONDS = 30;
export const MAX_OTP_ATTEMPTS = 5;

export type IdentifierKind = "phone" | "email";

export type ParsedIdentifier =
  | { kind: "phone"; normalized: string; digits: string }
  | { kind: "email"; normalized: string };

const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i;

/**
 * Normalizes an Indian mobile number input (drops optional +91/91 prefix, spaces, hyphens).
 * Returns the 10-digit string if valid, or null otherwise.
 */
export function parseIndianMobile(raw: string): { normalized: string; digits: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || /[a-zA-Z@]/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (!INDIAN_MOBILE_RE.test(digits)) return null;
  return { normalized: `+91${digits}`, digits };
}

/**
 * Normalizes and validates an email address.
 * Returns lowercase trimmed email if valid, or null otherwise.
 */
export function parseEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

/**
 * Automatically identifies whether the entered value is a valid Indian mobile number or email address.
 */
export function detectIdentifier(raw: string): ParsedIdentifier | null {
  const mobile = parseIndianMobile(raw);
  if (mobile) {
    return { kind: "phone", normalized: mobile.normalized, digits: mobile.digits };
  }
  const email = parseEmail(raw);
  if (email) {
    return { kind: "email", normalized: email };
  }
  return null;
}

/**
 * Masks a phone number or email for display on the OTP verification screen.
 * Examples:
 * - "+919876543210" -> "+91 XXXXXX3210"
 * - "mohit@gmail.com" -> "m****@gmail.com"
 */
export function maskDestination(identifier: ParsedIdentifier): string {
  if (identifier.kind === "phone") {
    const last4 = identifier.digits.slice(-4);
    return `+91 XXXXXX${last4}`;
  }
  const [local, domain] = identifier.normalized.split("@");
  if (!local || !domain) return identifier.normalized;
  const visible = local.slice(0, 1);
  const stars = "*".repeat(Math.max(4, Math.min(8, local.length - 1)));
  return `${visible}${stars}@${domain}`;
}

export function isValidOtp(otp: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(otp);
}

export function sanitizeOtpDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, OTP_LENGTH);
}
