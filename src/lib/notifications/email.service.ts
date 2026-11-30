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

export interface EmailSendResult {
  success: boolean;
  delivered: boolean;
  providerMessageId?: string;
  error?: string;
  skippedReason?: string;
}

export interface WelcomeEmailPayload {
  email: string;
  name: string | null;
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

/**
 * Thin Resend API wrapper.
 * Renders a transactional template, sends via Resend `/emails`, and never throws
 * into callers so notification errors cannot block or roll back financial operations.
 */
export async function send<T extends EmailTemplateName>(
  to: string | string[],
  subject: string,
  template: T,
  data: EmailTemplateDataMap[T]
): Promise<EmailSendResult> {
  try {
    const recipients = normalizeRecipients(to);
    if (recipients.length === 0) {
      const error = "No valid email recipients provided";
      console.warn(`[Notification Service] Skipping ${template}: ${error}`);
      return { success: false, delivered: false, error, skippedReason: "NO_RECIPIENTS" };
    }

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      if (process.env.NODE_ENV !== "test") {
        console.warn(
          `[Notification Service] Skipping ${template} to ${recipients.join(", ")} (RESEND_API_KEY is not configured).`
        );
      }
      return {
        success: false,
        delivered: false,
        error: "RESEND_API_KEY is not configured",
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
      const errMessage =
        parsedBody?.message ||
        parsedBody?.name ||
        `Resend API returned HTTP ${response.status}`;
      console.error(
        `[Notification Service] Resend delivery failed (${template}, status=${response.status}): ${errMessage}`
      );
      return {
        success: false,
        delivered: false,
        error: errMessage,
      };
    }

    return {
      success: true,
      delivered: true,
      providerMessageId: parsedBody?.id,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[Notification Service] Failed to send ${template} email:`, message);
    return {
      success: false,
      delivered: false,
      error: message,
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
