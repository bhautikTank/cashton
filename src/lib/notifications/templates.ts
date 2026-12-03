import type { NotificationType } from "@/src/generated/prisma/client";

export type EmailTemplateName = NotificationType;

export interface EmailTemplateDataMap {
  WELCOME: {
    name?: string | null;
  };
  CASHBACK_CONFIRMED: {
    name?: string | null;
    amount: string;
    cashbackId: string;
    merchantName?: string | null;
    heldUntil?: Date | string | null;
    debtOffset?: string | null;
  };
  CASHBACK_REJECTED: {
    name?: string | null;
    amount: string;
    cashbackId: string;
    reason?: string | null;
  };
  CASHBACK_REVERSED: {
    name?: string | null;
    amount: string;
    cashbackId: string;
    reason?: string | null;
    debtCreated?: string | null;
  };
  CASHBACK_HOLD_RELEASED: {
    name?: string | null;
    amount: string;
    cashbackId: string;
  };
  DEBT_CREATED: {
    name?: string | null;
    amount: string;
    debtId: string;
    reason?: string | null;
  };
  DEBT_RESOLVED: {
    name?: string | null;
    amount: string;
    debtId: string;
    status: "RECOVERED" | "WRITTEN_OFF";
  };
  WITHDRAWAL_REQUESTED: {
    name?: string | null;
    amount: string;
    payoutId: string;
    destinationMasked?: string | null;
  };
  WITHDRAWAL_APPROVED: {
    name?: string | null;
    amount: string;
    payoutId: string;
    destinationMasked?: string | null;
  };
  WITHDRAWAL_REJECTED: {
    name?: string | null;
    amount: string;
    payoutId: string;
    reason?: string | null;
  };
  WITHDRAWAL_COMPLETED: {
    name?: string | null;
    amount: string;
    payoutId: string;
    providerReference?: string | null;
  };
  WITHDRAWAL_FAILED: {
    name?: string | null;
    amount: string;
    payoutId: string;
    reason?: string | null;
  };
  ADMIN_ALERT_LARGE_WITHDRAWAL: {
    amount: string;
    payoutId: string;
    userId: string;
    payoutMethod: string;
    destinationMasked?: string | null;
    threshold: string;
  };
  ADMIN_ALERT_DEBT_CREATED: {
    amount: string;
    debtId: string;
    userId: string;
    originatingCashbackId?: string | null;
    reason?: string | null;
  };
  ADMIN_ALERT_UNMATCHED_CONVERSION: {
    conversionId: string;
    provider: string;
    externalTransactionId: string;
    orderAmount: string;
    commissionAmount: string;
    notes?: string | null;
  };
  ADMIN_ALERT_NEEDS_CAMPAIGN_RULE: {
    conversionId: string;
    provider: string;
    externalTransactionId: string;
    orderAmount: string;
    commissionAmount: string;
    notes?: string | null;
  };
  ADMIN_ALERT_PAYOUT_SLA_BREACH: {
    payoutId: string;
    userId: string;
    amount: string;
    status: string;
    ageHours: number;
    slaHours: number;
  };
  ADMIN_ALERT_TEST: {
    triggeredByEmail: string;
    environment: string;
    timestamp: string;
  };
}

export interface RenderedEmailTemplate {
  html: string;
  text: string;
}

function getAppBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL || "https://cashton.vercel.app";
  return raw.replace(/\/+$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().split("T")[0];
}

function renderLayout(params: {
  heading: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
  ctaLabel: string;
  ctaPath: string;
}): RenderedEmailTemplate {
  const baseUrl = getAppBaseUrl();
  const actionUrl = `${baseUrl}${params.ctaPath.startsWith("/") ? params.ctaPath : `/${params.ctaPath}`}`;

  const detailRowsHtml = params.details
    .map(
      (row) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#52525b;font-size:14px;">${escapeHtml(row.label)}</td><td style="padding:6px 0;color:#18181b;font-size:14px;font-weight:600;">${escapeHtml(row.value)}</td></tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;padding:24px;">
    <p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#71717a;">CashTon</p>
    <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#18181b;">${escapeHtml(params.heading)}</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#3f3f46;">${escapeHtml(params.summary)}</p>
    <table style="border-collapse:collapse;width:100%;margin:0 0 20px;">${detailRowsHtml}</table>
    <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:10px 16px;background-color:#18181b;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600;">${escapeHtml(params.ctaLabel)}</a>
  </div>
</body>
</html>`;

  const detailText = params.details.map((row) => `${row.label}: ${row.value}`).join("\n");
  const text = `${params.heading}\n\n${params.summary}\n\n${detailText}\n\n${params.ctaLabel}: ${actionUrl}`;

  return { html, text };
}

export function renderEmailTemplate<T extends EmailTemplateName>(
  template: T,
  data: EmailTemplateDataMap[T]
): RenderedEmailTemplate {
  switch (template) {
    case "WELCOME": {
      const d = data as EmailTemplateDataMap["WELCOME"];
      const greeting = d.name ? `Hi ${d.name}, your CashTon account is ready.` : "Your CashTon account is ready.";
      return renderLayout({
        heading: "Welcome to CashTon",
        summary: greeting,
        details: [{ label: "Status", value: "Account active" }],
        ctaLabel: "Open Dashboard",
        ctaPath: "/dashboard",
      });
    }

    case "CASHBACK_CONFIRMED": {
      const d = data as EmailTemplateDataMap["CASHBACK_CONFIRMED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Cashback ID", value: d.cashbackId },
      ];
      if (d.merchantName) details.push({ label: "Merchant", value: d.merchantName });
      if (d.debtOffset && Number(d.debtOffset) > 0) {
        details.push({ label: "Debt Offset", value: `INR ${d.debtOffset}` });
      }
      const holdDate = formatDate(d.heldUntil);
      if (holdDate) details.push({ label: "Hold Release Date", value: holdDate });
      return renderLayout({
        heading: "Cashback Confirmed",
        summary: `Cashback of INR ${d.amount} has been confirmed and credited to your CashTon wallet.`,
        details,
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "CASHBACK_REJECTED": {
      const d = data as EmailTemplateDataMap["CASHBACK_REJECTED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Cashback ID", value: d.cashbackId },
      ];
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Cashback Rejected",
        summary: `Cashback of INR ${d.amount} could not be approved.`,
        details,
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "CASHBACK_REVERSED": {
      const d = data as EmailTemplateDataMap["CASHBACK_REVERSED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Reversed Amount", value: `INR ${d.amount}` },
        { label: "Cashback ID", value: d.cashbackId },
      ];
      if (d.debtCreated && Number(d.debtCreated) > 0) {
        details.push({ label: "Debt Recorded", value: `INR ${d.debtCreated}` });
      }
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Cashback Reversed",
        summary: `Cashback of INR ${d.amount} was reversed by the merchant/network.`,
        details,
        ctaLabel: "Review Wallet",
        ctaPath: "/wallet",
      });
    }

    case "CASHBACK_HOLD_RELEASED": {
      const d = data as EmailTemplateDataMap["CASHBACK_HOLD_RELEASED"];
      return renderLayout({
        heading: "Cashback Released to Available Balance",
        summary: `Cashback of INR ${d.amount} has completed its hold period and is now available for withdrawal.`,
        details: [
          { label: "Released Amount", value: `INR ${d.amount}` },
          { label: "Cashback ID", value: d.cashbackId },
        ],
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "DEBT_CREATED": {
      const d = data as EmailTemplateDataMap["DEBT_CREATED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Debt Amount", value: `INR ${d.amount}` },
        { label: "Debt ID", value: d.debtId },
      ];
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Wallet Debt Balance Created",
        summary: `A cashback reversal left an uncovered balance of INR ${d.amount} on your wallet.`,
        details,
        ctaLabel: "View Debt Details",
        ctaPath: "/wallet",
      });
    }

    case "DEBT_RESOLVED": {
      const d = data as EmailTemplateDataMap["DEBT_RESOLVED"];
      return renderLayout({
        heading: "Wallet Debt Resolved",
        summary: `Your wallet debt record (${d.debtId}) has been marked ${d.status}.`,
        details: [
          { label: "Amount", value: `INR ${d.amount}` },
          { label: "Resolution", value: d.status },
          { label: "Debt ID", value: d.debtId },
        ],
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "WITHDRAWAL_REQUESTED": {
      const d = data as EmailTemplateDataMap["WITHDRAWAL_REQUESTED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Status", value: "PENDING" },
        { label: "Payout ID", value: d.payoutId },
      ];
      if (d.destinationMasked) details.push({ label: "Destination", value: d.destinationMasked });
      return renderLayout({
        heading: "Withdrawal Request Received",
        summary: `Your withdrawal request for INR ${d.amount} has been submitted for processing.`,
        details,
        ctaLabel: "Track Withdrawal",
        ctaPath: "/wallet",
      });
    }

    case "WITHDRAWAL_APPROVED": {
      const d = data as EmailTemplateDataMap["WITHDRAWAL_APPROVED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Status", value: "PROCESSING" },
        { label: "Payout ID", value: d.payoutId },
      ];
      if (d.destinationMasked) details.push({ label: "Destination", value: d.destinationMasked });
      return renderLayout({
        heading: "Withdrawal Approved",
        summary: `Your withdrawal of INR ${d.amount} has been approved and is now processing.`,
        details,
        ctaLabel: "Track Withdrawal",
        ctaPath: "/wallet",
      });
    }

    case "WITHDRAWAL_REJECTED": {
      const d = data as EmailTemplateDataMap["WITHDRAWAL_REJECTED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Refunded Amount", value: `INR ${d.amount}` },
        { label: "Status", value: "REJECTED" },
        { label: "Payout ID", value: d.payoutId },
      ];
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Withdrawal Rejected & Refunded",
        summary: `Your withdrawal request for INR ${d.amount} was rejected and the full amount has been returned to your available wallet balance.`,
        details,
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "WITHDRAWAL_COMPLETED": {
      const d = data as EmailTemplateDataMap["WITHDRAWAL_COMPLETED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Status", value: "PAID" },
        { label: "Payout ID", value: d.payoutId },
      ];
      if (d.providerReference) details.push({ label: "Reference", value: d.providerReference });
      return renderLayout({
        heading: "Withdrawal Completed",
        summary: `Your withdrawal of INR ${d.amount} has been paid out.`,
        details,
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "WITHDRAWAL_FAILED": {
      const d = data as EmailTemplateDataMap["WITHDRAWAL_FAILED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Refunded Amount", value: `INR ${d.amount}` },
        { label: "Status", value: "FAILED" },
        { label: "Payout ID", value: d.payoutId },
      ];
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Withdrawal Failed & Refunded",
        summary: `Your withdrawal of INR ${d.amount} failed at the payout provider and the funds have been refunded to your available balance.`,
        details,
        ctaLabel: "View Wallet",
        ctaPath: "/wallet",
      });
    }

    case "ADMIN_ALERT_LARGE_WITHDRAWAL": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_LARGE_WITHDRAWAL"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Amount", value: `INR ${d.amount}` },
        { label: "Alert Threshold", value: `INR ${d.threshold}` },
        { label: "Payout ID", value: d.payoutId },
        { label: "User ID", value: d.userId },
        { label: "Method", value: d.payoutMethod },
      ];
      if (d.destinationMasked) details.push({ label: "Destination", value: d.destinationMasked });
      return renderLayout({
        heading: "Admin Alert: Large Withdrawal Requested",
        summary: `A withdrawal request of INR ${d.amount} met or exceeded the INR ${d.threshold} reporting threshold.`,
        details,
        ctaLabel: "Open Admin Dashboard",
        ctaPath: "/dashboard",
      });
    }

    case "ADMIN_ALERT_DEBT_CREATED": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_DEBT_CREATED"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Debt Amount", value: `INR ${d.amount}` },
        { label: "Debt ID", value: d.debtId },
        { label: "User ID", value: d.userId },
      ];
      if (d.originatingCashbackId) {
        details.push({ label: "Cashback ID", value: d.originatingCashbackId });
      }
      if (d.reason) details.push({ label: "Reason", value: d.reason });
      return renderLayout({
        heading: "Admin Alert: Cashback Debt Created",
        summary: `A cashback reversal created an open wallet debt of INR ${d.amount}.`,
        details,
        ctaLabel: "Open Admin Dashboard",
        ctaPath: "/dashboard",
      });
    }

    case "ADMIN_ALERT_UNMATCHED_CONVERSION": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_UNMATCHED_CONVERSION"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Conversion ID", value: d.conversionId },
        { label: "Provider", value: d.provider },
        { label: "External Tx ID", value: d.externalTransactionId },
        { label: "Order Amount", value: d.orderAmount },
        { label: "Commission Amount", value: d.commissionAmount },
      ];
      if (d.notes) details.push({ label: "Notes", value: d.notes });
      return renderLayout({
        heading: "Admin Alert: Unmatched Conversion",
        summary: `Conversion ${d.externalTransactionId} (${d.provider}) landed as UNMATCHED and requires manual reconciliation.`,
        details,
        ctaLabel: "Review Conversions",
        ctaPath: "/dashboard",
      });
    }

    case "ADMIN_ALERT_NEEDS_CAMPAIGN_RULE": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_NEEDS_CAMPAIGN_RULE"];
      const details: Array<{ label: string; value: string }> = [
        { label: "Conversion ID", value: d.conversionId },
        { label: "Provider", value: d.provider },
        { label: "External Tx ID", value: d.externalTransactionId },
        { label: "Order Amount", value: d.orderAmount },
        { label: "Commission Amount", value: d.commissionAmount },
      ];
      if (d.notes) details.push({ label: "Notes", value: d.notes });
      return renderLayout({
        heading: "Admin Alert: Conversion Needs Campaign Rule",
        summary: `Conversion ${d.externalTransactionId} (${d.provider}) landed as NEEDS_CAMPAIGN_RULE and requires admin review.`,
        details,
        ctaLabel: "Review Conversions",
        ctaPath: "/dashboard",
      });
    }

    case "ADMIN_ALERT_PAYOUT_SLA_BREACH": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_PAYOUT_SLA_BREACH"];
      return renderLayout({
        heading: "Admin Alert: Payout SLA Breach",
        summary: `Payout ${d.payoutId} has remained in status ${d.status} for ${d.ageHours} hours (exceeding the ${d.slaHours}-hour SLA).`,
        details: [
          { label: "Payout ID", value: d.payoutId },
          { label: "User ID", value: d.userId },
          { label: "Amount", value: `INR ${d.amount}` },
          { label: "Current Status", value: d.status },
          { label: "Age (Hours)", value: String(d.ageHours) },
          { label: "SLA Threshold (Hours)", value: String(d.slaHours) },
        ],
        ctaLabel: "Review Payouts Queue",
        ctaPath: "/dashboard",
      });
    }

    case "ADMIN_ALERT_TEST": {
      const d = data as EmailTemplateDataMap["ADMIN_ALERT_TEST"];
      return renderLayout({
        heading: "CashTon Notification Test",
        summary: "End-to-end transactional email verification triggered from CashTon.",
        details: [
          { label: "Triggered By", value: d.triggeredByEmail },
          { label: "Environment", value: d.environment },
          { label: "Timestamp", value: d.timestamp },
        ],
        ctaLabel: "Open Dashboard",
        ctaPath: "/dashboard",
      });
    }
  }
}
