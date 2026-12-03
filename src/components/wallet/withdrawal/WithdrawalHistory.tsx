import { WithdrawalProgress, WithdrawalStatusBadge } from "./WithdrawalStatus";
import { UNSUCCESSFUL_STATUSES, WITHDRAWAL_STATUS_INFO, formatDate, formatINR, sortWithdrawals, type WithdrawalRecord } from "./withdrawal";

interface WithdrawalHistoryProps {
  withdrawals: readonly WithdrawalRecord[];
  /** "full": Payment History (every detail and progress). "compact": recent requests on My Earnings. */
  variant?: "full" | "compact";
  /** Show only the newest N requests. */
  limit?: number;
}

/** List of withdrawal requests, newest first. Account numbers are always shown masked. */
export default function WithdrawalHistory({ withdrawals, variant = "full", limit }: WithdrawalHistoryProps) {
  const records = sortWithdrawals(withdrawals).slice(0, limit);

  if (variant === "compact") {
    return (
      <ul className="divide-y divide-brand-ink/10">
        {records.map((record) => (
          <li key={record.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="font-heading text-base font-semibold text-brand-ink">{formatINR(record.amount)}</p>
              <p className="mt-0.5 text-xs text-brand-ink/65 sm:text-sm">
                Requested {formatDate(record.requestedAt)} · <span className="tracking-wide">{record.bankAccountMasked}</span>
              </p>
            </div>
            <WithdrawalStatusBadge status={record.status} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="@container divide-y divide-brand-ink/10">
      {records.map((record) => {
        const info = WITHDRAWAL_STATUS_INFO[record.status];
        return (
          <li key={record.id} className="py-5 first:pt-1 last:pb-1">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-brand-ink/60">Withdrawal amount</p>
                <p className="mt-0.5 font-heading text-xl font-bold text-brand-ink sm:text-[22px]">{formatINR(record.amount)}</p>
              </div>
              <WithdrawalStatusBadge status={record.status} />
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm @3xl:grid-cols-4">
              <div>
                <dt className="text-xs font-medium text-brand-ink/60">Request date</dt>
                <dd className="mt-0.5 font-medium text-brand-ink">{formatDate(record.requestedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-brand-ink/60">Bank account</dt>
                <dd className="mt-0.5 font-medium text-brand-ink">
                  {record.bankName ? `${record.bankName} · ` : ""}
                  <span className="tracking-wide">{record.bankAccountMasked}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-brand-ink/60">UTR / reference</dt>
                <dd className={`mt-0.5 font-medium break-all ${record.utr ? "text-brand-ink" : "text-brand-ink/65"}`}>
                  {record.utr ?? (UNSUCCESSFUL_STATUSES.has(record.status) ? "Not available" : "Not available yet")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-brand-ink/60">Completed on</dt>
                <dd className={`mt-0.5 font-medium ${record.completedAt ? "text-brand-ink" : "text-brand-ink/65"}`}>
                  {record.completedAt ? formatDate(record.completedAt) : record.status === "completed" ? "Not available" : "Not completed"}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex flex-col gap-3 rounded-xl bg-brand-section/45 px-4 py-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
              <p className="text-sm leading-relaxed text-brand-ink/75">
                {info.description}
                {record.statusNote ? <span className="mt-1 block text-brand-ink/70">Note: {record.statusNote}</span> : null}
              </p>
              <WithdrawalProgress status={record.status} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
