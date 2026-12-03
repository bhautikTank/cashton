import { z } from "zod";
import { Decimal } from "@prisma/client/runtime/client";

const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const panStructureRegex = /^[A-Z]{5}\d{4}[A-Z]$/;

export const PAYOUT_REJECTION_REASONS = [
  "INVALID_IFSC",
  "NAME_MISMATCH",
  "ACCOUNT_NOT_FOUND",
  "PAN_INVALID",
  "PAN_NAME_MISMATCH",
  "DUPLICATE_ACCOUNT",
  "SUSPICIOUS_ACTIVITY",
  "BANK_TRANSFER_REJECTED",
  "COOLDOWN_ACTIVE",
  "OTHER",
] as const;

export const payoutRejectionReasonSchema = z.enum(PAYOUT_REJECTION_REASONS);

export const PAYOUT_STATUS_VALUES = [
  "PENDING",
  "PROCESSING",
  "PAID",
  "FAILED",
  "REJECTED",
  "PENDING_VERIFICATION",
  "UNDER_VERIFICATION",
  "VERIFIED",
  "APPROVED",
  "CONFIRMED",
] as const;

export const panSchema = z
  .string()
  .trim()
  .toUpperCase()
  .superRefine((val, ctx) => {
    if (!panStructureRegex.test(val)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "PAN must be 10 characters in valid format (e.g. ABCPE1234F)",
      });
      return;
    }
    if (val[3] !== "P") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only individual PAN cards are accepted (4th character must be 'P')",
      });
    }
  });

export const payoutDetailsSchema = z
  .object({
    payoutMethod: z.enum(["BANK", "UPI"]).default("BANK"),
    accountHolderName: z
      .string()
      .trim()
      .min(2, "Account holder name must be at least 2 characters")
      .max(100, "Account holder name must not exceed 100 characters")
      .optional()
      .nullable()
      .transform((v) => (v === "" ? null : v)),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/, "Bank account number must be between 9 and 18 digits")
      .optional()
      .nullable()
      .transform((v) => (v === "" ? null : v)),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(ifscRegex, "Invalid IFSC code format (e.g. HDFC0001234)")
      .optional()
      .nullable()
      .transform((v) => (v === "" ? null : v)),
    bankName: z
      .string()
      .trim()
      .max(100, "Bank name must not exceed 100 characters")
      .optional()
      .nullable()
      .transform((v) => (v === "" ? null : v)),
    pan: panSchema.optional().nullable(),
    upiId: z
      .string()
      .trim()
      .toLowerCase()
      .regex(upiRegex, "Invalid UPI ID format (e.g. username@okhdfcbank)")
      .optional()
      .nullable()
      .transform((v) => (v === "" ? null : v)),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.payoutMethod === "BANK") {
      if (!data.accountHolderName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accountHolderName"],
          message: "Account holder name is required for bank transfer",
        });
      }
      if (!data.accountNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accountNumber"],
          message: "Account number is required for bank transfer",
        });
      }
      if (!data.ifscCode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ifscCode"],
          message: "IFSC code is required for bank transfer",
        });
      }
      if (!data.pan) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["pan"],
          message: "PAN number is required for bank payout verification",
        });
      }
    } else if (data.payoutMethod === "UPI") {
      if (!data.upiId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["upiId"],
          message: "UPI ID is required for UPI payout",
        });
      }
    }
  });

export type PayoutDetailsInput = z.infer<typeof payoutDetailsSchema>;

export const MIN_WITHDRAWAL_AMOUNT = 250.0;
export const MAX_WITHDRAWAL_AMOUNT = 1000000.0;

export const withdrawalRequestSchema = z
  .object({
    amount: z
      .union([z.number(), z.string()])
      .superRefine((val, ctx) => {
        if (typeof val === "string") {
          const trimmed = val.trim();
          if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Amount must be a valid positive number with at most 2 decimal places",
            });
          }
        } else {
          if (!Number.isFinite(val)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Amount must be a finite number",
            });
            return;
          }
          try {
            const dec = new Decimal(String(val));
            if (!dec.isFinite() || dec.decimalPlaces() > 2) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Amount must have at most 2 decimal places",
              });
            }
          } catch {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Invalid monetary amount",
            });
          }
        }
      })
      .transform((val) => (typeof val === "string" ? Number(val.trim()) : val))
      .refine((val) => Number.isFinite(val) && val >= MIN_WITHDRAWAL_AMOUNT, {
        message: `Minimum withdrawal amount is ₹${MIN_WITHDRAWAL_AMOUNT.toFixed(2)}`,
      })
      .refine((val) => val <= MAX_WITHDRAWAL_AMOUNT, {
        message: `Maximum withdrawal amount is ₹${MAX_WITHDRAWAL_AMOUNT.toFixed(2)}`,
      }),
    payoutMethod: z.enum(["BANK", "UPI"]).optional(),
    idempotencyKey: z
      .string()
      .trim()
      .min(8, "Idempotency key must be at least 8 characters")
      .max(128, "Idempotency key must not exceed 128 characters"),
  })
  .strict();

export type WithdrawalRequestInput = z.infer<typeof withdrawalRequestSchema>;

export const adminPayoutDetailsRejectSchema = z
  .object({
    reasonCode: payoutRejectionReasonSchema,
    reasonDetails: z.string().trim().max(500).optional(),
  })
  .strict();

export type AdminPayoutDetailsRejectInput = z.infer<typeof adminPayoutDetailsRejectSchema>;

export const adminPayoutDetailsQuerySchema = z.object({
  status: z.enum(["PENDING", "VERIFIED", "REJECTED"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type AdminPayoutDetailsQueryInput = z.infer<typeof adminPayoutDetailsQuerySchema>;

export const adminApprovePayoutSchema = z.object({}).strict();

export type AdminApprovePayoutInput = z.infer<typeof adminApprovePayoutSchema>;

export const utrSchema = z
  .string()
  .trim()
  .min(6, "UTR must be at least 6 characters")
  .max(64, "UTR must not exceed 64 characters")
  .regex(/^[A-Za-z0-9\-_]+$/, "UTR must contain only alphanumeric characters, hyphens, or underscores");

export const adminConfirmPayoutSchema = z
  .object({
    utr: utrSchema,
  })
  .strict();

export type AdminConfirmPayoutInput = z.infer<typeof adminConfirmPayoutSchema>;

export const adminCompletePayoutSchema = z
  .object({
    providerReference: utrSchema,
  })
  .strict();

export type AdminCompletePayoutInput = z.infer<typeof adminCompletePayoutSchema>;

export const adminRejectPayoutSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Rejection reason is required")
      .max(500),
    reasonCode: payoutRejectionReasonSchema.optional(),
  })
  .strict();

export type AdminRejectPayoutInput = z.infer<typeof adminRejectPayoutSchema>;

export const adminFailPayoutSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Failure reason is required")
      .max(500),
    reasonCode: payoutRejectionReasonSchema.optional(),
  })
  .strict();

export type AdminFailPayoutInput = z.infer<typeof adminFailPayoutSchema>;

export const adminExportPayoutsSchema = z
  .object({
    payoutIds: z.array(z.string().uuid()).min(1).max(500).optional(),
    onlyUnexported: z.boolean().default(false),
    force: z.boolean().default(false),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export type AdminExportPayoutsInput = z.infer<typeof adminExportPayoutsSchema>;

export const payoutQuerySchema = z.object({
  status: z.enum(PAYOUT_STATUS_VALUES).optional(),
  userId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type PayoutQueryInput = z.infer<typeof payoutQuerySchema>;

export const payoutCallbackSchema = z
  .object({
    payoutId: z.string().uuid(),
    providerReferenceId: z.string().trim().min(1).max(128),
    status: z.enum(["SUCCESS", "FAILED", "REVERSED"]),
    failureReason: z.string().trim().max(500).optional(),
  })
  .strict();

export type PayoutCallbackInput = z.infer<typeof payoutCallbackSchema>;
