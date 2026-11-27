import crypto from "crypto";
import type {
  AffiliateNetworkAdapter,
  NormalizedConversionPayload,
  VerificationResult,
  WebhookHeaders,
} from "./types";
import {
  extractClickIdFromText,
  normalizeHeaders,
  getQueryParam,
  parseWebhookBodyRecord,
  extractRequiredExternalTransactionId,
  parseMonetaryAmountField,
  parseAndMapRequiredStatus,
  parseOptionalCurrencyField,
  parseOptionalDateField,
} from "./types";
import { AffiliateProvider, ConversionStatus } from "@/src/generated/prisma/client";

export const GENERIC_STATUS_MAP: Record<string, ConversionStatus> = {
  pending: "PENDING",
  confirmed: "CONFIRMED",
  paid: "CONFIRMED",
  completed: "CONFIRMED",
  success: "CONFIRMED",
  approved: "APPROVED",
  cancelled: "REJECTED",
  rejected: "REJECTED",
  declined: "REJECTED",
  reversed: "REVERSED",
  refunded: "REVERSED",
} as const;

function safeEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export class GenericAdapter implements AffiliateNetworkAdapter {
  readonly provider: AffiliateProvider = "GENERIC";

  verifyWebhook(
    headers: WebhookHeaders,
    rawBody: string,
    queryParams?: Record<string, string> | URLSearchParams
  ): VerificationResult {
    const normalized = normalizeHeaders(headers);
    const expectedSecret = process.env.GENERIC_WEBHOOK_SECRET;

    const signature =
      normalized["x-generic-signature"] ||
      normalized["x-affiliate-signature"] ||
      getQueryParam(queryParams, "signature");

    const token =
      normalized["x-generic-token"] ||
      normalized["x-affiliate-token"] ||
      normalized["x-webhook-secret"] ||
      normalized["authorization"]?.replace(/^Bearer\s+/i, "") ||
      getQueryParam(queryParams, "token") ||
      getQueryParam(queryParams, "secret");

    if (!expectedSecret) {
      return { valid: false, error: "GENERIC_WEBHOOK_SECRET is not configured" };
    }

    if (signature) {
      const computedHmac = crypto
        .createHmac("sha256", expectedSecret)
        .update(rawBody || "")
        .digest("hex");
      if (safeEqual(signature, computedHmac)) {
        return { valid: true };
      }
    }

    if (token && safeEqual(token, expectedSecret)) {
      return { valid: true };
    }

    return { valid: false, error: "Invalid webhook signature or token" };
  }

  extractClickId(
    payload: unknown,
    queryParams?: Record<string, string> | URLSearchParams
  ): string | null {
    if (payload && typeof payload === "object") {
      const obj = payload as Record<string, unknown>;
      for (const k of ["clickId", "subId", "subid", "subid1", "aff_sub", "extParam2"]) {
        if (typeof obj[k] === "string") {
          const found = extractClickIdFromText(obj[k] as string);
          if (found) return found;
        }
      }
    }

    if (queryParams) {
      for (const k of ["clickId", "subId", "subid", "subid1", "aff_sub"]) {
        const val = getQueryParam(queryParams, k);
        if (val) {
          const found = extractClickIdFromText(val);
          if (found) return found;
        }
      }
    }

    return null;
  }

  mapStatus(rawStatus?: string): ConversionStatus {
    if (!rawStatus) return "PENDING";
    const s = rawStatus.toLowerCase().trim();
    return GENERIC_STATUS_MAP[s] || "PENDING";
  }

  parsePayload(
    rawBody: string | Record<string, unknown>,
    queryParams?: Record<string, string> | URLSearchParams
  ): NormalizedConversionPayload {
    const body = parseWebhookBodyRecord(rawBody, { allowFormEncoded: false });

    const externalTransactionId = extractRequiredExternalTransactionId(
      [
        body.externalTransactionId,
        body.transactionId,
        body.orderId,
        body.id,
        getQueryParam(queryParams, "externalTransactionId"),
        getQueryParam(queryParams, "transactionId"),
        getQueryParam(queryParams, "orderId"),
        getQueryParam(queryParams, "id"),
      ],
      "externalTransactionId"
    );

    const clickId = this.extractClickId(body, queryParams);

    const orderAmount = parseMonetaryAmountField(
      [
        body.orderAmount,
        body.amount,
        getQueryParam(queryParams, "orderAmount"),
        getQueryParam(queryParams, "amount"),
      ],
      "orderAmount"
    );

    const commissionAmount = parseMonetaryAmountField(
      [
        body.commissionAmount,
        body.commission,
        getQueryParam(queryParams, "commissionAmount"),
        getQueryParam(queryParams, "commission"),
      ],
      "commissionAmount"
    );

    const status = parseAndMapRequiredStatus(
      [body.status, getQueryParam(queryParams, "status")],
      GENERIC_STATUS_MAP,
      "Generic"
    );

    const convertedAt = parseOptionalDateField([
      body.convertedAt,
      body.createdAt,
      getQueryParam(queryParams, "convertedAt"),
    ]);

    const currency = parseOptionalCurrencyField([
      body.currency,
      getQueryParam(queryParams, "currency"),
    ]);

    return {
      provider: "GENERIC",
      externalTransactionId,
      clickId,
      orderAmount,
      commissionAmount,
      currency,
      status,
      convertedAt,
      rawPayload:
        Object.keys(body).length > 0
          ? body
          : queryParams instanceof URLSearchParams
          ? Object.fromEntries(queryParams.entries())
          : (queryParams as Record<string, unknown>) || {},
      notes: typeof body.notes === "string" ? body.notes.slice(0, 500) : undefined,
    };
  }
}
