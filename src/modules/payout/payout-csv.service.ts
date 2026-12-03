import crypto from "crypto";
import { stringify } from "csv-stringify/sync";

export interface PayoutCsvRow {
  payoutId: string;
  batchCode: string;
  fullName: string;
  email: string;
  phone: string;
  bankAccountNumber: string;
  ifscCode: string;
  bankName: string;
  pan: string;
  amount: string;
  currency: string;
  approvedAt: string;
}

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const STRICT_BANK_ACCT_REGEX = /^\d{9,18}$/;
const STRICT_IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const STRICT_PAN_REGEX = /^[A-Z]{3}P[A-Z]\d{4}[A-Z]$/;

/**
 * Neutralizes spreadsheet DDE/formula injection and normalizes newlines in free-text fields.
 */
export function sanitizeCsvText(value: string | null | undefined): string {
  if (!value) return "";
  const cleaned = value.replace(/[\r\n]+/g, " ").trim();
  if (FORMULA_PREFIX_REGEX.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

/**
 * Forces Excel/Sheets to preserve identifier strings (long account numbers, leading zeros, IFSC, PAN)
 * as literal text (`="001234..."`) instead of coercing into scientific notation or stripping leading zeros.
 * Validates against strict character whitelists first so arbitrary formula characters cannot enter.
 */
export function formatStrictExcelText(
  value: string,
  pattern: RegExp,
  fieldLabel: string
): string {
  const normalized = value.trim();
  if (!pattern.test(normalized)) {
    throw new Error(`Invalid ${fieldLabel} format encountered during CSV export`);
  }
  return `="${normalized}"`;
}

/**
 * Generates RFC-4180 compliant, UTF-8 BOM CSV output via `csv-stringify/sync`
 * with explicit column casting so bank account numbers and IFSC codes remain exact text.
 */
export function generatePayoutExportCsv(rows: PayoutCsvRow[]): {
  csv: string;
  sha256: string;
} {
  const columns = [
    { key: "payoutId", header: "Payout ID" },
    { key: "batchCode", header: "Export Batch ID" },
    { key: "fullName", header: "Full Name" },
    { key: "email", header: "Email" },
    { key: "phone", header: "Phone" },
    { key: "bankAccountNumber", header: "Bank Account Number" },
    { key: "ifscCode", header: "IFSC Code" },
    { key: "bankName", header: "Bank Name" },
    { key: "pan", header: "PAN" },
    { key: "amount", header: "Amount (INR)" },
    { key: "currency", header: "Currency" },
    { key: "approvedAt", header: "Approved At (UTC)" },
  ];

  const records = rows.map((r) => ({
    payoutId: sanitizeCsvText(r.payoutId),
    batchCode: sanitizeCsvText(r.batchCode),
    fullName: sanitizeCsvText(r.fullName),
    email: sanitizeCsvText(r.email),
    phone: sanitizeCsvText(r.phone),
    bankAccountNumber: formatStrictExcelText(
      r.bankAccountNumber,
      STRICT_BANK_ACCT_REGEX,
      "Bank Account Number"
    ),
    ifscCode: formatStrictExcelText(r.ifscCode.toUpperCase(), STRICT_IFSC_REGEX, "IFSC Code"),
    bankName: sanitizeCsvText(r.bankName),
    pan: formatStrictExcelText(r.pan.toUpperCase(), STRICT_PAN_REGEX, "PAN"),
    amount: r.amount,
    currency: sanitizeCsvText(r.currency),
    approvedAt: sanitizeCsvText(r.approvedAt),
  }));

  const csv = stringify(records, {
    header: true,
    bom: true,
    quoted: true,
    columns,
    record_delimiter: "\r\n",
  });

  const sha256 = crypto.createHash("sha256").update(csv, "utf8").digest("hex");

  return { csv, sha256 };
}
