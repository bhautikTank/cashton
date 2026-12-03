import { Check, X } from "lucide-react";

import { WITHDRAWAL_STATUS_INFO, type WithdrawalStatus } from "./withdrawal";

/** Coloured label for a withdrawal status. */
export function WithdrawalStatusBadge({ status }: { status: WithdrawalStatus }) {
  const info = WITHDRAWAL_STATUS_INFO[status];
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${info.badge}`}>
      {info.label}
    </span>
  );
}

type StepState = "done" | "current" | "upcoming" | "failed";

const STEP_STATE_TEXT: Record<StepState, string> = {
  done: "done",
  current: "in progress",
  upcoming: "not started",
  failed: "unsuccessful",
};

/** Admin review, then bank transfer, then money received: approval is never shown as a completed transfer. */
function stepsFor(status: WithdrawalStatus): { label: string; state: StepState }[] {
  const review: StepState =
    status === "requested" || status === "pending_admin_approval" ? "current" : status === "rejected" ? "failed" : "done";
  const transfer: StepState =
    status === "processing"
      ? "current"
      : status === "completed"
        ? "done"
        : status === "transfer_failed"
          ? "failed"
          : "upcoming";
  const received: StepState = status === "completed" ? "done" : "upcoming";
  return [
    { label: "Admin review", state: review },
    { label: "Bank transfer", state: transfer },
    { label: "Money received", state: received },
  ];
}

/** Three-step progress for one withdrawal request. */
export function WithdrawalProgress({ status }: { status: WithdrawalStatus }) {
  const steps = stepsFor(status);
  return (
    <ol aria-label="Withdrawal progress" className="flex flex-col gap-1.5 text-xs @md:flex-row @md:items-center @md:gap-2">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-2">
          {index > 0 && (
            <span
              aria-hidden="true"
              className={`hidden h-px w-6 shrink-0 @md:block ${step.state === "upcoming" ? "bg-brand-ink/15" : "bg-brand-ink/40"}`}
            />
          )}
          <span
            aria-hidden="true"
            className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
              step.state === "done"
                ? "border-[#166534] bg-[#dcfce7] text-[#166534]"
                : step.state === "failed"
                  ? "border-[#b42318] bg-[#fde8e6] text-[#b42318]"
                  : step.state === "current"
                    ? "border-brand-ink bg-brand-lime"
                    : "border-brand-ink/20 bg-white"
            }`}
          >
            {step.state === "done" ? (
              <Check className="size-3" strokeWidth={3} />
            ) : step.state === "failed" ? (
              <X className="size-3" strokeWidth={3} />
            ) : step.state === "current" ? (
              <span className="size-1.5 rounded-full bg-brand-ink" />
            ) : null}
          </span>
          <span className={`whitespace-nowrap ${step.state === "upcoming" ? "text-brand-ink/65" : "font-medium text-brand-ink"}`}>
            {step.label}
            <span className="sr-only">: {STEP_STATE_TEXT[step.state]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
