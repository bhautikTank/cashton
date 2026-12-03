/**
 * Account Settings: frontend-only demo helpers.
 *
 * DEMO ONLY. There is no backend yet: nothing here reads or saves a real account,
 * and no OTP is generated, sent or checked. Replace DEMO_ACCOUNT with the signed-in
 * user's details and the demo verify step with server-side verification when the
 * backend is built.
 */

/** Sample details shown until real account data is available. */
export const DEMO_ACCOUNT = {
  fullName: "Demo User",
  email: "demo.user@example.com",
  /** 10-digit Indian mobile number, without the +91 prefix. */
  phone: "9876543210",
} as const;

/** Seconds before "Resend code" becomes available again. */
export const RESEND_COOLDOWN_SECONDS = 30;

export const OTP_LENGTH = 6;

/** Keeps digits only, up to 6. */
export const normalizeOtp = (raw: string) => raw.replace(/\D/g, "").slice(0, OTP_LENGTH);

export const isCompleteOtp = (otp: string) => new RegExp(`^\\d{${OTP_LENGTH}}$`).test(otp);

/* ---------- Full name ---------- */

export const normalizeName = (raw: string) => raw.trim().replace(/\s+/g, " ");

export function validateName(name: string, current: string): string | null {
  if (!name) return "Enter your full name.";
  if (name.length < 2) return "Name must be at least 2 characters.";
  if (name.length > 50) return "Name can be up to 50 characters.";
  if (!/^\p{L}[\p{L}\p{M} .'-]*$/u.test(name)) return "Use letters, spaces, apostrophes, hyphens and full stops only.";
  if (name === current) return "This is already your name.";
  return null;
}

/* ---------- Email ---------- */

export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

export function validateEmail(email: string, current: string): string | null {
  if (!email) return "Enter your new email address.";
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(email))
    return "Enter a valid email address, like name@example.com.";
  if (email === current.toLowerCase()) return "This is already your email address.";
  return null;
}

/* ---------- Phone (India, +91) ---------- */

/** Digits only; drops a pasted +91 / 91 country code; max 10 digits. */
export function normalizePhone(raw: string) {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
  return digits.slice(0, 10);
}

export function validatePhone(phone: string, current: string): string | null {
  if (!phone) return "Enter your new mobile number.";
  if (!/^[6-9]\d{9}$/.test(phone)) return "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.";
  if (phone === current) return "This is already your phone number.";
  return null;
}

export const formatPhone = (phone: string) => (phone ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : "");

/* ---------- Shared styles ---------- */

const buttonBase =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-bold whitespace-nowrap text-brand-ink transition-[filter,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink disabled:cursor-not-allowed disabled:opacity-60";

export const ui = {
  /** Column of fields: same width as the reference layout. */
  column: "w-full max-w-[450px]",
  /** Outlined field box; the label sits on its top border. */
  box: "relative flex min-h-[72px] items-center gap-3 rounded-xl border bg-white px-5 transition-[border-color,box-shadow] duration-150 sm:min-h-[80px]",
  boxIdle: "border-brand-ink/15",
  boxEditing: "border-brand-ink/40 focus-within:border-brand-ink focus-within:ring-2 focus-within:ring-brand-ink/10",
  boxError: "border-[#b42318] focus-within:ring-2 focus-within:ring-[#b42318]/15",
  /** Label on the top border of the box (rendered as the field's heading). */
  boxLabel: "absolute -top-2.5 left-4 bg-white px-1.5 font-sans text-sm leading-5 font-normal text-brand-ink/70",
  value: "min-w-0 flex-1 text-base wrap-anywhere text-brand-ink sm:text-[17px]",
  /** Shown in place of a value that has been cleared. */
  empty: "text-brand-ink/50",
  /** Input inside a box: the box draws the border and focus ring. */
  boxInput:
    "h-12 min-w-0 flex-1 bg-transparent text-base text-brand-ink placeholder:text-brand-ink/45 focus:outline-none sm:text-[17px]",
  error: "mt-2 text-sm text-[#b42318]",
  help: "mt-2 text-sm text-brand-ink/65",
  primary: `${buttonBase} bg-brand-lime hover:brightness-95`,
  secondary: `${buttonBase} bg-brand-section hover:brightness-95`,
  /** Pencil icon button inside the box. */
  edit: "-mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-brand-ink transition-colors hover:bg-brand-section focus-visible:outline-2 focus-visible:outline-brand-ink",
  textButton:
    "inline-flex min-h-10 items-center rounded-sm text-[15px] font-semibold text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink disabled:cursor-not-allowed disabled:text-brand-ink/50 disabled:no-underline",
  notice: "flex items-start gap-2.5 rounded-xl bg-brand-section px-4 py-3 text-sm leading-relaxed text-brand-ink",
  demoBadge: "rounded-full bg-brand-ink px-2 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase",
} as const;
