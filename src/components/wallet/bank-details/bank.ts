/**
 * Bank Details: frontend-only helpers (validation, masking, verification status).
 *
 * Nothing here talks to a server: details live in local React state, and no
 * verification request is ever made, so a status never becomes "Verified" or "Rejected" automatically.
 */

export interface BankAccountForm {
  holderName: string;
  bankName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  /** Optional. */
  branchName: string;
}

export interface PanForm {
  panNumber: string;
  nameOnPan: string;
  /** Optional PAN card image (kept in the browser only, never uploaded). */
  panImage: File | null;
}

export const EMPTY_BANK: BankAccountForm = {
  holderName: "",
  bankName: "",
  accountNumber: "",
  confirmAccountNumber: "",
  ifsc: "",
  branchName: "",
};

export const EMPTY_PAN: PanForm = { panNumber: "", nameOnPan: "", panImage: null };

export type FieldErrors = Partial<Record<keyof BankAccountForm | keyof PanForm, string>>;

/* ---------- Verification status ---------- */

export type VerificationStatus = "not_submitted" | "pending" | "verified" | "rejected";

/** Icon key — resolved to a Lucide icon in fields.tsx. */
export type StatusIcon = "check" | "clock" | "x" | "minus";

export const STATUS_INFO: Record<
  VerificationStatus,
  {
    label: string;
    /** Section-specific explanation shown beside the badge (bank account section). */
    bankExplanation: string;
    /** Section-specific explanation shown beside the badge (PAN card section). */
    panExplanation: string;
    badge: string;
    icon: StatusIcon;
    /** Tailwind colour class applied to the status icon. */
    iconClass: string;
  }
> = {
  not_submitted: {
    label: "Not Submitted",
    bankExplanation: "No bank details have been submitted yet.",
    panExplanation: "No PAN details have been submitted yet.",
    badge: "bg-brand-section text-brand-ink/80",
    icon: "minus",
    iconClass: "text-brand-ink/40",
  },
  pending: {
    label: "Verification Pending",
    bankExplanation: "Your bank details have been submitted and are awaiting verification.",
    panExplanation: "Your PAN details have been submitted and are awaiting verification.",
    badge: "bg-[#fff1d6] text-[#7a4a00]",
    icon: "clock",
    iconClass: "text-[#c47f00]",
  },
  verified: {
    label: "Verified",
    bankExplanation: "Your bank account details have been successfully verified.",
    panExplanation: "Your PAN details have been successfully verified.",
    badge: "bg-[#dcfce7] text-[#166534]",
    icon: "check",
    iconClass: "text-[#16a34a]",
  },
  rejected: {
    label: "Rejected",
    bankExplanation: "Your bank details could not be verified. Please update and resubmit them.",
    panExplanation: "Your PAN details could not be verified. Please update and resubmit them.",
    badge: "bg-[#fde8e6] text-[#b42318]",
    icon: "x",
    iconClass: "text-[#b42318]",
  },
};

export interface SectionVerificationState {
  status: VerificationStatus;
  /** Optional rejection reason provided by the verification/admin system. */
  rejectionReason?: string;
}

export interface VerificationSummary {
  overallStatus:
    | "Verification Complete"
    | "Verification Incomplete"
    | "Verification In Progress"
    | "Verification Failed"
    | "Details Required";
  eligibilityStatus: "Eligible for Processing" | "On Hold";
  message: string;
  tone: VerificationStatus;
}

/**
 * Computes the overall verification summary and cashback eligibility from the
 * independent Bank Account and PAN verification statuses.
 */
export function getVerificationSummary(
  bankStatus: VerificationStatus,
  panStatus: VerificationStatus,
): VerificationSummary {
  if (bankStatus === "verified" && panStatus === "verified") {
    return {
      overallStatus: "Verification Complete",
      eligibilityStatus: "Eligible for Processing",
      message:
        "Your bank account and PAN details have been successfully verified. You are now eligible to receive cashback payments, subject to applicable cashback conditions.",
      tone: "verified",
    };
  }

  if (bankStatus === "verified" && panStatus === "pending") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your bank account is verified. Your PAN verification is still pending. Cashback payments will remain on hold until both verifications are complete.",
      tone: "pending",
    };
  }

  if (bankStatus === "pending" && panStatus === "verified") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN is verified. Your bank account verification is still pending. Cashback payments will remain on hold until both verifications are complete.",
      tone: "pending",
    };
  }

  if (bankStatus === "verified" && panStatus === "rejected") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your bank account is verified, but your PAN verification was unsuccessful. Please correct and resubmit your PAN details.",
      tone: "rejected",
    };
  }

  if (bankStatus === "rejected" && panStatus === "verified") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN is verified, but your bank account verification was unsuccessful. Please correct and resubmit your bank details.",
      tone: "rejected",
    };
  }

  if (bankStatus === "verified" && panStatus === "not_submitted") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your bank account is verified. Please submit your PAN details to complete verification. Cashback payments will remain on hold until both verifications are complete.",
      tone: "pending",
    };
  }

  if (bankStatus === "not_submitted" && panStatus === "verified") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN is verified. Please submit your bank account details to complete verification. Cashback payments will remain on hold until both verifications are complete.",
      tone: "pending",
    };
  }

  if (bankStatus === "pending" && panStatus === "pending") {
    return {
      overallStatus: "Verification In Progress",
      eligibilityStatus: "On Hold",
      message: "Your bank and PAN details have been submitted and are awaiting verification.",
      tone: "pending",
    };
  }

  if (bankStatus === "rejected" && panStatus === "rejected") {
    return {
      overallStatus: "Verification Failed",
      eligibilityStatus: "On Hold",
      message: "Both your bank and PAN details could not be verified. Please correct the rejected details and resubmit them.",
      tone: "rejected",
    };
  }

  if (bankStatus === "not_submitted" && panStatus === "not_submitted") {
    return {
      overallStatus: "Details Required",
      eligibilityStatus: "On Hold",
      message: "Please submit your bank account and PAN details to receive cashback payments.",
      tone: "not_submitted",
    };
  }

  if (bankStatus === "pending" && panStatus === "rejected") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your bank details are awaiting verification, but your PAN verification was unsuccessful. Please correct and resubmit your PAN details.",
      tone: "rejected",
    };
  }

  if (bankStatus === "rejected" && panStatus === "pending") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN details are awaiting verification, but your bank account verification was unsuccessful. Please correct and resubmit your bank details.",
      tone: "rejected",
    };
  }

  if (bankStatus === "not_submitted" && panStatus === "pending") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN details are awaiting verification. Please submit your bank account details to complete verification.",
      tone: "pending",
    };
  }

  if (bankStatus === "pending" && panStatus === "not_submitted") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your bank details are awaiting verification. Please submit your PAN details to complete verification.",
      tone: "pending",
    };
  }

  if (bankStatus === "not_submitted" && panStatus === "rejected") {
    return {
      overallStatus: "Verification Incomplete",
      eligibilityStatus: "On Hold",
      message:
        "Your PAN verification was unsuccessful, and your bank details have not been submitted yet. Please submit your bank details and resubmit your PAN details.",
      tone: "rejected",
    };
  }

  // bankStatus === "rejected" && panStatus === "not_submitted"
  return {
    overallStatus: "Verification Incomplete",
    eligibilityStatus: "On Hold",
    message:
      "Your bank account verification was unsuccessful, and your PAN details have not been submitted yet. Please correct and resubmit your bank details and submit your PAN details.",
    tone: "rejected",
  };
}

/* ---------- Normalizing ---------- */

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");
export const digitsOnly = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);
export const upperAlnum = (value: string, max: number) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, max);

export const normalizeBank = (form: BankAccountForm): BankAccountForm => ({
  holderName: tidy(form.holderName),
  bankName: tidy(form.bankName),
  accountNumber: form.accountNumber,
  confirmAccountNumber: form.confirmAccountNumber,
  ifsc: form.ifsc.toUpperCase(),
  branchName: tidy(form.branchName),
});

export const normalizePan = (form: PanForm): PanForm => ({
  ...form,
  panNumber: form.panNumber.toUpperCase(),
  nameOnPan: tidy(form.nameOnPan),
});

/* ---------- Validation ---------- */

const PERSON_NAME = /^\p{L}[\p{L}\p{M} .'-]*$/u;
export const ACCOUNT_MIN = 9;
export const ACCOUNT_MAX = 18;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const PAN_IMAGE_TYPES = ["image/jpeg", "image/png"];
export const PAN_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export function validateBank(form: BankAccountForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.holderName) errors.holderName = "Enter the account holder\u2019s name.";
  else if (form.holderName.length < 2 || form.holderName.length > 100 || !PERSON_NAME.test(form.holderName))
    errors.holderName = "Use letters, spaces, apostrophes, hyphens and full stops only.";

  if (!form.bankName) errors.bankName = "Enter your bank\u2019s name.";
  else if (form.bankName.length < 2 || form.bankName.length > 100 || !/^[\p{L}\d][\p{L}\d .&()'-]*$/u.test(form.bankName))
    errors.bankName = "Enter a valid bank name.";

  if (!form.accountNumber) errors.accountNumber = "Enter your account number.";
  else if (form.accountNumber.length < ACCOUNT_MIN || form.accountNumber.length > ACCOUNT_MAX)
    errors.accountNumber = `Account numbers have ${ACCOUNT_MIN} to ${ACCOUNT_MAX} digits.`;

  if (!form.confirmAccountNumber) errors.confirmAccountNumber = "Re-enter your account number.";
  else if (form.confirmAccountNumber !== form.accountNumber) errors.confirmAccountNumber = "Account numbers don\u2019t match.";

  if (!form.ifsc) errors.ifsc = "Enter your branch\u2019s IFSC code.";
  else if (!IFSC_PATTERN.test(form.ifsc)) errors.ifsc = "Enter a valid 11-character IFSC code, like ABCD0123456.";

  if (form.branchName.length > 100) errors.branchName = "Branch name can be up to 100 characters.";
  return errors;
}

export function validatePan(form: PanForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.panNumber) errors.panNumber = "Enter your PAN.";
  else if (!PAN_PATTERN.test(form.panNumber)) errors.panNumber = "Enter a valid 10-character PAN, like ABCDE1234F.";

  if (!form.nameOnPan) errors.nameOnPan = "Enter your name exactly as it appears on your PAN card.";
  else if (form.nameOnPan.length < 2 || form.nameOnPan.length > 100 || !PERSON_NAME.test(form.nameOnPan))
    errors.nameOnPan = "Use letters, spaces, apostrophes, hyphens and full stops only.";
  return errors;
}

/** Problem with a chosen PAN image, or null if it's fine. */
export function checkPanImage(file: File): string | null {
  if (!PAN_IMAGE_TYPES.includes(file.type)) return "Upload a JPG or PNG image.";
  if (file.size > PAN_IMAGE_MAX_BYTES) return "The image must be 2 MB or smaller.";
  return null;
}

/* ---------- Masking ---------- */

/** "123456781234" \u2192 "XXXXXXXX1234": only the last four digits stay visible. */
export const maskAccountNumber = (accountNumber: string) =>
  "X".repeat(Math.max(0, accountNumber.length - 4)) + accountNumber.slice(-4);

/** "ABCDE1234F" \u2192 "ABCDE****F". */
export const maskPan = (pan: string) => `${pan.slice(0, 5)}****${pan.slice(9)}`;

export const formatFileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
