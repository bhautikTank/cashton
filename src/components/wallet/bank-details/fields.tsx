import type { InputHTMLAttributes, ReactNode } from "react";
import { CheckCircle2, CircleMinus, Clock, Pencil, XCircle } from "lucide-react";

import { ui } from "../account-settings/demo";
import { STATUS_INFO, type StatusIcon, type VerificationStatus, type VerificationSummary } from "./bank";

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "id"> {
  id: string;
  label: string;
  error?: string;
  help?: string;
}

/** Outlined input with its label on the top border (same styled as Account Settings). */
export function TextField({ id, label, error, help, ...input }: TextFieldProps) {
  const describedBy = [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <div className={`${ui.box} ${error ? ui.boxError : ui.boxEditing}`}>
        <label htmlFor={id} className={ui.boxLabel}>
          {label}
        </label>
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={ui.boxInput}
          {...input}
        />
      </div>
      {error && (
        <p id={`${id}-error`} className={ui.error}>
          {error}
        </p>
      )}
      {help && !error && (
        <p id={`${id}-help`} className={ui.help}>
          {help}
        </p>
      )}
    </div>
  );
}

/** Muted text for an empty value (darker than ui.empty so it meets 4.5:1 contrast on white). */
export const EMPTY_TEXT = "text-brand-ink/65";

/** Read-only saved value in the same outlined box. */
export function SavedField({ label, value, empty = "Not added" }: { label: string; value: ReactNode; empty?: string }) {
  return (
    <div className={`${ui.box} ${ui.boxIdle}`}>
      <span className={ui.boxLabel}>{label}</span>
      <p className={ui.value}>{value || <span className={EMPTY_TEXT}>{empty}</span>}</p>
    </div>
  );
}

const STATUS_ICONS: Record<StatusIcon, typeof CheckCircle2> = {
  check: CheckCircle2,
  clock: Clock,
  x: XCircle,
  minus: CircleMinus,
};

export function StatusPill({ status, labelOverride }: { status: VerificationStatus; labelOverride?: string }) {
  const info = STATUS_INFO[status];
  const Icon = STATUS_ICONS[info.icon];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <Icon aria-hidden="true" className={`size-[18px] shrink-0 ${info.iconClass}`} strokeWidth={2.25} />
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${info.badge}`}>
        {labelOverride ?? info.label}
      </span>
    </span>
  );
}

interface StatusBadgeProps {
  status: VerificationStatus;
  /** Section-specific explanation text to display beside the badge. */
  explanation: string;
}

export function StatusBadge({ status, explanation }: StatusBadgeProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <StatusPill status={status} />
      <span className="text-sm text-brand-ink/60">{explanation}</span>
    </div>
  );
}

const SUMMARY_BORDER: Record<VerificationStatus, string> = {
  verified: "border-[#16a34a]/25 bg-[#dcfce7]/35",
  pending: "border-[#c47f00]/25 bg-[#fff1d6]/40",
  rejected: "border-[#b42318]/25 bg-[#fde8e6]/45",
  not_submitted: "border-brand-ink/10 bg-brand-section/50",
};

interface VerificationSummaryCardProps {
  summary: VerificationSummary;
  bankStatus: VerificationStatus;
  panStatus: VerificationStatus;
}

/** Overall verification & cashback eligibility summary card. */
export function VerificationSummaryCard({ summary, bankStatus, panStatus }: VerificationSummaryCardProps) {
  const eligibilityTone: VerificationStatus = summary.eligibilityStatus === "Eligible for Processing" ? "verified" : summary.tone;
  return (
    <section
      aria-labelledby="verification-summary-title"
      className={`w-full rounded-xl border px-4 py-4 text-sm text-brand-ink sm:px-5 ${SUMMARY_BORDER[summary.tone]}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="verification-summary-title" className="font-heading text-base font-semibold text-brand-ink">
            Verification Summary
          </h2>
          <StatusPill status={summary.tone} labelOverride={summary.overallStatus} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-brand-ink/65 uppercase">Cashback Payments:</span>
          <StatusPill status={eligibilityTone} labelOverride={summary.eligibilityStatus} />
        </div>
      </div>

      <p className="mt-2.5 text-sm leading-relaxed text-brand-ink/85">{summary.message}</p>

      {/* Each row puts its badge beside the label when the row is wide enough, otherwise directly below it,
          so both rows (always the same width) line up the same way at every screen size. */}
      <dl className="mt-3.5 grid gap-3 border-t border-brand-ink/10 pt-3.5 sm:grid-cols-2">
        <div className="@container flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg bg-white/80 px-3 py-2 border border-brand-ink/10">
          <dt className="min-w-0 basis-full text-xs font-semibold text-brand-ink/70 @[18.5rem]:flex-1 @[18.5rem]:basis-auto">Bank Account Verification</dt>
          <dd className="shrink-0 @[18.5rem]:ml-auto">
            <StatusPill status={bankStatus} />
          </dd>
        </div>
        <div className="@container flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg bg-white/80 px-3 py-2 border border-brand-ink/10">
          <dt className="min-w-0 basis-full text-xs font-semibold text-brand-ink/70 @[18.5rem]:flex-1 @[18.5rem]:basis-auto">PAN Card Verification</dt>
          <dd className="shrink-0 @[18.5rem]:ml-auto">
            <StatusPill status={panStatus} />
          </dd>
        </div>
      </dl>
    </section>
  );
}

interface SectionProps {
  id: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  status: VerificationStatus;
  /** Section-specific explanation shown beside the status badge. */
  explanation: string;
  /** Optional rejection reason provided by the verification/admin system. */
  rejectionReason?: string;
  /** Shown when details are saved: switches the section back to the form. */
  onEdit?: () => void;
  editLabel: string;
  /** Optional label for the explicit resubmit button shown when rejected and not editing. */
  resubmitLabel?: string;
  children: ReactNode;
  /** Override the outer section class (defaults to ui.column). */
  className?: string;
}

/** A settings section: heading, status badge, optional pencil, then its fields. */
export function DetailsSection({
  id,
  title,
  subtitle,
  icon,
  status,
  explanation,
  rejectionReason,
  onEdit,
  editLabel,
  resubmitLabel,
  children,
  className,
}: SectionProps) {
  const trimmedReason = rejectionReason?.trim();
  return (
    <section aria-labelledby={`${id}-title`} className={className ?? ui.column}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-section text-brand-ink">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-title`} className="font-heading text-lg font-semibold text-brand-ink">
            {title}
          </h2>
          <p className="mt-1 text-sm text-brand-ink/65">{subtitle}</p>
          <div className="mt-2.5">
            <StatusBadge status={status} explanation={explanation} />
          </div>
        </div>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={editLabel} className={`${ui.edit} mr-0`}>
            <Pencil aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>
        )}
      </div>

      {status === "rejected" && (trimmedReason || (onEdit && resubmitLabel)) && (
        <div className="mt-4 rounded-xl border border-[#b42318]/25 bg-[#fde8e6]/55 px-4 py-3 text-sm text-[#7a1b13]">
          {trimmedReason && (
            <p className="leading-relaxed">
              <span className="font-semibold">Reason: </span>
              {trimmedReason}
            </p>
          )}
          {onEdit && resubmitLabel && (
            <button
              type="button"
              onClick={onEdit}
              className={`${trimmedReason ? "mt-2.5" : ""} inline-flex h-9 items-center justify-center rounded-full bg-[#b42318] px-4 text-xs font-bold text-white transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318]`}
            >
              {resubmitLabel}
            </button>
          )}
        </div>
      )}

      <div className="mt-7 flex flex-col gap-7">{children}</div>
    </section>
  );
}
