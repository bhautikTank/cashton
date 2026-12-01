import {
  renderEmailTemplate,
  type EmailTemplateDataMap,
  type EmailTemplateName,
} from "./templates";

/**
 * Single sender config constant / env override.
 * Uses Resend's sandbox sender until a verified domain is configured in Phase 8.6+.
 */
export const DEFAULT_EMAIL_FROM =
  process.env.EMAIL_FROM ||
  process.env.RESEND_FROM_EMAIL ||
  "CashTon <onboarding@resend.dev>";

const DEFAULT_RESEND_API_BASE_URL = "https://api.resend.com";
const EMAIL_SEND_TIMEOUT_MS = 8000;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type EmailErrorCode =
  | "NO_RECIPIENTS"
  | "INVALID_RECIPIENT"
  | "MISSING_API_KEY"
  | "RATE_LIMITED"
  | "PROVIDER_SERVER_ERROR"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "AUTH_OR_CONFIG_ERROR"
  | "VALIDATION_ERROR"
  | "PROVIDER_ERROR";

export interface EmailSendResult {
  success: boolean;
  delivered: boolean;
  providerMessageId?: string;
  error?: string;
  errorCode?: EmailErrorCode;
  httpStatus?: number;
  retryable?: boolean;
  retryAfterSeconds?: number;
  skippedReason?: string;
}

export interface WelcomeEmailPayload {
  email: string;
  name: string | null;
}

export function redactSensitiveText(input: string): string {
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/\bre_[A-Za-z0-9_]+\b/g, "[REDACTED_KEY]")
    .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]");
}

function normalizeRecipients(to: string | string[]): string[] {
  const list = Array.isArray(to) ? to : [to];
  return Array.from(
    new Set(
      list
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0)
    )
  );
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(secs, 86400);
    }
    return undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const deltaSecs = Math.ceil((dateMs - Date.now()) / 1000);
    if (deltaSecs > 0) {
      return Math.min(deltaSecs, 86400);
    }
  }
  return undefined;
}

function classifyProviderFailure(params: {
  status: number;
  providerName?: string;
  providerMessage?: string;
  retryAfterHeader: string | null;
}): {
  errorCode: EmailErrorCode;
  retryable: boolean;
  retryAfterSeconds?: number;
  safeMessage: string;
} {
  const { status, providerName, providerMessage, retryAfterHeader } = params;
  const normalizedMsg = (providerMessage || "").toLowerCase();

  if (status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(retryAfterHeader);
    return {
      errorCode: "RATE_LIMITED",
      retryable: true,
      retryAfterSeconds,
      safeMessage: retryAfterSeconds
        ? `Provider rate limited (HTTP 429, retry after ${retryAfterSeconds}s)`
        : "Provider rate limited (HTTP 429)",
    };
  }

  if (status === 408 || status >= 500) {
    return {
      errorCode: "PROVIDER_SERVER_ERROR",
      retryable: true,
      safeMessage: `Provider transient error (HTTP ${status})`,
    };
  }

  if (status === 401 || status === 403) {
    return {
      errorCode: "AUTH_OR_CONFIG_ERROR",
      retryable: false,
      safeMessage: `Provider authorization/configuration error (HTTP ${status})`,
    };
  }

  if (status === 400 || status === 422) {
    const isRecipientIssue =
      normalizedMsg.includes("email") ||
      normalizedMsg.includes("recipient") ||
      normalizedMsg.includes("to") ||
      providerName === "invalid_to_address";

    return {
      errorCode: isRecipientIssue ? "INVALID_RECIPIENT" : "VALIDATION_ERROR",
      retryable: false,
      safeMessage: isRecipientIssue
        ? `Invalid recipient rejected by provider (HTTP ${status})`
        : `Provider validation rejected request (HTTP ${status})`,
    };
  }

  return {
    errorCode: "PROVIDER_ERROR",
    retryable: false,
    safeMessage: `Provider request failed (HTTP ${status})`,
  };
}

/**
 * Thin Resend API wrapper.
 * Renders a transactional template, sends via Resend `/emails`, logs sanitized metadata
 * without plaintext recipient addresses or secrets, and never throws into callers.
 */
export async function send<T extends EmailTemplateName>(
  to: string | string[],
  subject: string,
  template: T,
  data: EmailTemplateDataMap[T]
): Promise<EmailSendResult> {
  try {
    const rawRecipients = normalizeRecipients(to);
    if (rawRecipients.length === 0) {
      const error = "No valid email recipients provided";
      console.warn("[Notification Service] Notification skipped", {
        type: template,
        recipientCount: 0,
        errorCode: "NO_RECIPIENTS",
      });
      return {
        success: false,
        delivered: false,
        error,
        errorCode: "NO_RECIPIENTS",
        retryable: false,
        skippedReason: "NO_RECIPIENTS",
      };
    }

    const recipients = rawRecipients.filter((email) => BASIC_EMAIL_REGEX.test(email));
    if (recipients.length === 0) {
      const error = "Invalid recipient email address";
      console.warn("[Notification Service] Notification skipped", {
        type: template,
        recipientCount: rawRecipients.length,
        errorCode: "INVALID_RECIPIENT",
      });
      return {
        success: false,
        delivered: false,
        error,
        errorCode: "INVALID_RECIPIENT",
        retryable: false,
        skippedReason: "INVALID_RECIPIENT",
      };
    }

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[Notification Service] Notification skipped", {
          type: template,
          recipientCount: recipients.length,
          errorCode: "MISSING_API_KEY",
        });
      }
      return {
        success: false,
        delivered: false,
        error: "RESEND_API_KEY is not configured",
        errorCode: "MISSING_API_KEY",
        retryable: true,
        skippedReason: "MISSING_API_KEY",
      };
    }

    const { html, text } = renderEmailTemplate(template, data);
    const baseUrl = (process.env.RESEND_API_BASE_URL || DEFAULT_RESEND_API_BASE_URL).replace(/\/+$/, "");

    const response = await fetch(`${baseUrl}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: DEFAULT_EMAIL_FROM,
        to: recipients,
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(EMAIL_SEND_TIMEOUT_MS),
    });

    const rawBody = await response.text();
    let parsedBody: { id?: string; message?: string; name?: string } | null = null;
    try {
      parsedBody = rawBody ? (JSON.parse(rawBody) as { id?: string; message?: string; name?: string }) : null;
    } catch {
      parsedBody = null;
    }

    if (!response.ok) {
      const classified = classifyProviderFailure({
        status: response.status,
        providerName: parsedBody?.name,
        providerMessage: parsedBody?.message,
        retryAfterHeader: response.headers.get("retry-after"),
      });

      console.error("[Notification Service] Resend delivery failed", {
        type: template,
        recipientCount: recipients.length,
        httpStatus: response.status,
        errorCode: classified.errorCode,
        retryable: classified.retryable,
      });

      return {
        success: false,
        delivered: false,
        error: classified.safeMessage,
        errorCode: classified.errorCode,
        httpStatus: response.status,
        retryable: classified.retryable,
        retryAfterSeconds: classified.retryAfterSeconds,
      };
    }

    return {
      success: true,
      delivered: true,
      httpStatus: response.status,
      providerMessageId: parsedBody?.id,
    };
  } catch (error: unknown) {
    const errName = error instanceof Error ? error.name : "";
    const isTimeout = errName === "TimeoutError" || errName === "AbortError";
    const errorCode: EmailErrorCode = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";
    const safeError = isTimeout
      ? "Provider request timed out"
      : redactSensitiveText(error instanceof Error ? error.message : "Network delivery failure");

    console.error("[Notification Service] Delivery transport error", {
      type: template,
      errorCode,
      retryable: true,
    });

    return {
      success: false,
      delivered: false,
      error: safeError,
      errorCode,
      retryable: true,
    };
  }
}

export async function sendWelcomeEmail(
  payload: WelcomeEmailPayload
): Promise<EmailSendResult> {
  return send(payload.email, "Welcome to CashTon", "WELCOME", {
    name: payload.name,
  });
}
