import crypto from "crypto";
import { Prisma } from "@/src/generated/prisma/client";
import { AffiliateProvider, ConversionStatus } from "@/src/generated/prisma/client";
import { ConversionServiceError } from "../errors";

export interface NormalizedConversionPayload {
  provider: AffiliateProvider;
  externalTransactionId: string;
  clickId?: string | null;
  orderAmount: Prisma.Decimal | number | string;
  commissionAmount: Prisma.Decimal | number | string;
  currency?: string;
  status: ConversionStatus;
  convertedAt?: Date;
  rawPayload?: unknown;
  notes?: string;
}

export interface VerificationResult {
  valid: boolean;
  error?: string;
}

export type WebhookHeaders = Record<string, string | string[] | undefined> | Headers;

export interface AffiliateNetworkAdapter {
  provider: AffiliateProvider;

  verifyWebhook(
    headers: WebhookHeaders,
    rawBody: string,
    queryParams?: Record<string, string> | URLSearchParams
  ): Promise<VerificationResult> | VerificationResult;

  parsePayload(
    rawBody: string | Record<string, unknown>,
    queryParams?: Record<string, string> | URLSearchParams
  ): Promise<NormalizedConversionPayload> | NormalizedConversionPayload;

  extractClickId(
    payload: unknown,
    queryParams?: Record<string, string> | URLSearchParams
  ): string | null;
}

/**
 * Timing-safe string comparison to prevent timing side-channel attacks on webhook secrets.
 */
export function safeEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Extracts a CashTon clickId from any string or composite affiliate parameter.
 * Handles Flipkart and affiliate composite parameters (e.g. 543212_136_{tid}_source)
 * by accurately extracting the 48-hex CSPRNG token without consuming trailing delimiters.
 */
export function extractClickIdFromText(text?: string | null): string | null {
  if (!text || typeof text !== "string") return null;

  // Match standard CashTon 48-hex CSPRNG clickId (clk_[a-f0-9]{48})
  const hexMatch = text.match(/clk_[a-f0-9]{48}/i);
  if (hexMatch) return hexMatch[0];

  // Fallback to bounded alphanumeric token
  const match = text.match(/clk_[a-zA-Z0-9]{20,64}/);
  return match ? match[0] : null;
}

/**
 * Normalizes headers from Next.js Headers or raw dictionary to lowercase key-value map.
 */
export function normalizeHeaders(headers: WebhookHeaders): Record<string, string> {
  const result: Record<string, string> = {};
  if (headers instanceof Headers) {
    headers.forEach((val, key) => {
      result[key.toLowerCase()] = val;
    });
  } else if (typeof headers === "object" && headers !== null) {
    for (const [key, val] of Object.entries(headers)) {
      if (typeof val === "string") {
        result[key.toLowerCase()] = val;
      } else if (Array.isArray(val) && val.length > 0 && typeof val[0] === "string") {
        result[key.toLowerCase()] = val[0];
      }
    }
  }
  return result;
}

/**
 * Helper to safely extract query param value regardless of URLSearchParams or plain object.
 */
export function getQueryParam(
  queryParams: Record<string, string> | URLSearchParams | undefined,
  key: string
): string | undefined {
  if (!queryParams) return undefined;
  if (queryParams instanceof URLSearchParams) {
    const val = queryParams.get(key);
    return val !== null ? val : undefined;
  }
  return queryParams[key];
}

/**
 * Helper to parse URL-encoded form data into a key-value record.
 */
export function parseFormEncoded(body: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!body || typeof body !== "string") return result;
  const params = new URLSearchParams(body);
  params.forEach((val, key) => {
    result[key] = val;
  });
  return result;
}

/**
 * Parses an incoming webhook request body into a plain key-value object.
 * Throws ConversionServiceError (400) for malformed JSON, arrays, primitives, or invalid payloads.
 */
export function parseWebhookBodyRecord(
  rawBody: string | Record<string, unknown>,
  options: { allowFormEncoded: boolean }
): Record<string, unknown> {
  if (typeof rawBody === "object") {
    if (rawBody === null || Array.isArray(rawBody)) {
      throw new ConversionServiceError(
        "Invalid conversion payload: JSON object expected",
        "INVALID_PAYLOAD",
        400
      );
    }
    return rawBody;
  }

  if (typeof rawBody !== "string") {
    throw new ConversionServiceError(
      "Invalid conversion payload format",
      "INVALID_PAYLOAD",
      400
    );
  }

  const trimmed = rawBody.trim();
  if (trimmed.length === 0) {
    return {};
  }

  const looksLikeJson =
    !options.allowFormEncoded || trimmed.startsWith("{") || trimmed.startsWith("[");

  if (looksLikeJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ConversionServiceError(
        "Malformed JSON conversion payload",
        "MALFORMED_PAYLOAD",
        400
      );
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ConversionServiceError(
        "Invalid conversion payload: JSON object expected",
        "INVALID_PAYLOAD",
        400
      );
    }

    return parsed as Record<string, unknown>;
  }

  if (!trimmed.includes("=")) {
    throw new ConversionServiceError(
      "Malformed form-encoded conversion payload",
      "MALFORMED_PAYLOAD",
      400
    );
  }

  return parseFormEncoded(trimmed);
}

/**
 * Validates and extracts a required externalTransactionId from candidate fields.
 * Rejects missing, empty, non-string, or oversized values with HTTP 400.
 */
export function extractRequiredExternalTransactionId(
  candidates: unknown[],
  fieldHint: string
): string {
  for (const val of candidates) {
    if (val === undefined || val === null) {
      continue;
    }
    if (typeof val !== "string") {
      throw new ConversionServiceError(
        `Invalid ${fieldHint} type: expected non-empty string`,
        "INVALID_PAYLOAD",
        400
      );
    }
    const trimmed = val.trim();
    if (trimmed.length === 0) {
      throw new ConversionServiceError(
        `Missing or empty ${fieldHint}`,
        "MISSING_EXTERNAL_TRANSACTION_ID",
        400
      );
    }
    if (trimmed.length > 255) {
      throw new ConversionServiceError(
        `${fieldHint} exceeds maximum allowed length (255)`,
        "INVALID_PAYLOAD",
        400
      );
    }
    return trimmed;
  }

  throw new ConversionServiceError(
    `Missing ${fieldHint}`,
    "MISSING_EXTERNAL_TRANSACTION_ID",
    400
  );
}

/**
 * Validates and extracts a non-negative finite monetary value string.
 * Defaults to "0" only when all candidates are omitted/null.
 */
export function parseMonetaryAmountField(
  candidates: unknown[],
  fieldName: string
): string {
  for (const val of candidates) {
    if (val === undefined || val === null) {
      continue;
    }
    if (typeof val !== "string" && typeof val !== "number") {
      throw new ConversionServiceError(
        `Invalid type for ${fieldName}: expected numeric string or number`,
        "INVALID_AMOUNTS",
        400
      );
    }
    if (typeof val === "number" && !Number.isFinite(val)) {
      throw new ConversionServiceError(
        `Invalid ${fieldName}: must be a finite number`,
        "INVALID_AMOUNTS",
        400
      );
    }
    const str = String(val).trim();
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(str)) {
      throw new ConversionServiceError(
        `Invalid monetary format for ${fieldName}`,
        "INVALID_AMOUNTS",
        400
      );
    }
    const dec = new Prisma.Decimal(str);
    if (!dec.isFinite() || dec.lessThan(0)) {
      throw new ConversionServiceError(
        `${fieldName} must be a finite non-negative number`,
        "INVALID_AMOUNTS",
        400
      );
    }
    return str;
  }

  return "0";
}

/**
 * Validates and maps a required raw status value using an adapter's explicit lookup table.
 */
export function parseAndMapRequiredStatus(
  candidates: unknown[],
  statusMap: Record<string, ConversionStatus>,
  providerLabel: string
): ConversionStatus {
  for (const val of candidates) {
    if (val === undefined || val === null) {
      continue;
    }
    if (typeof val !== "string" || val.trim().length === 0) {
      throw new ConversionServiceError(
        `Invalid ${providerLabel} conversion status`,
        "INVALID_STATUS",
        400
      );
    }
    const normalized = val.toLowerCase().trim();
    const mapped = statusMap[normalized];
    if (!mapped) {
      throw new ConversionServiceError(
        `Unsupported ${providerLabel} conversion status: ${val.trim()}`,
        "INVALID_STATUS",
        400
      );
    }
    return mapped;
  }

  throw new ConversionServiceError(
    `Missing ${providerLabel} conversion status`,
    "INVALID_STATUS",
    400
  );
}

/**
 * Validates an optional currency field (3-letter ISO code), defaulting to INR when omitted.
 */
export function parseOptionalCurrencyField(candidates: unknown[]): string {
  for (const val of candidates) {
    if (val === undefined || val === null) {
      continue;
    }
    if (typeof val !== "string" || !/^[A-Za-z]{3}$/.test(val.trim())) {
      throw new ConversionServiceError(
        "Invalid currency code (expected 3-letter ISO currency code)",
        "INVALID_CURRENCY",
        400
      );
    }
    return val.trim().toUpperCase();
  }
  return "INR";
}

/**
 * Validates an optional conversion timestamp, defaulting to current UTC time when omitted.
 */
export function parseOptionalDateField(candidates: unknown[]): Date {
  for (const val of candidates) {
    if (val === undefined || val === null) {
      continue;
    }
    if (
      typeof val !== "string" &&
      typeof val !== "number" &&
      !(val instanceof Date)
    ) {
      throw new ConversionServiceError(
        "Invalid conversion timestamp type",
        "INVALID_DATE",
        400
      );
    }
    if (typeof val === "string" && val.trim().length === 0) {
      throw new ConversionServiceError(
        "Invalid conversion timestamp",
        "INVALID_DATE",
        400
      );
    }
    const parsed = new Date(val);
    if (isNaN(parsed.getTime())) {
      throw new ConversionServiceError(
        "Invalid conversion timestamp",
        "INVALID_DATE",
        400
      );
    }
    return parsed;
  }
  return new Date();
}
