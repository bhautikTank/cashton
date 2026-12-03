import { IndianRupee } from "lucide-react";

import WithdrawalHistory from "../withdrawal/WithdrawalHistory";
import type { WithdrawalRecord } from "../withdrawal/withdrawal";

export interface PaymentHistoryProps {
  /** Genuine withdrawal requests for the signed-in user. None exist yet (frontend only), so the default is empty. */
  withdrawals?: readonly WithdrawalRecord[];
}

/**
 * Payment History (frontend only): every withdrawal request and its status, from request to bank transfer.
 * Pending and Approved cashback stay on My Earnings. There is no withdrawal data yet, so the page
 * shows its empty state; no sample transactions, IDs, dates, amounts or bank details are shown.
 */
export default function PaymentHistory({ withdrawals = [] }: PaymentHistoryProps = {}) {
  return (
    // Same soft outer container + white card structure as My Earnings.
    <div className="rounded-2xl bg-brand-section/55 p-4 sm:p-6">
      {/* Plain container (not a <section>): the page's own section is already the "Payment History" landmark. */}
      <div className="rounded-2xl border border-brand-ink/10 bg-white p-5 sm:p-6">
        <div className="border-b border-brand-ink/10 pb-4">
          <h2 id="payment-history-title" className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">
            Payment History
          </h2>
          <p className="mt-1 text-sm text-brand-ink/70">Your withdrawal requests and their status</p>
        </div>

        {withdrawals.length > 0 ? (
          <div className="pt-4">
            <WithdrawalHistory withdrawals={withdrawals} />
          </div>
        ) : (
          /* Empty state */
          <div className="flex flex-col items-center px-2 py-12 text-center sm:py-16 lg:py-20">
            <EmptyStateIllustration />
            <h3 className="mt-6 font-heading text-xl font-semibold text-brand-ink sm:text-2xl">No Payment History Yet</h3>
            <p className="mt-3 max-w-[440px] text-[15px] leading-relaxed text-brand-ink/70 sm:text-base">
              When you request a withdrawal from My Earnings, it will appear here with its status, from review to bank
              transfer.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Decorative illustration: an empty statement with a rupee coin, in TheCashton's palette. */
function EmptyStateIllustration() {
  return (
    <div aria-hidden="true" className="relative h-[136px] w-[168px] sm:h-[160px] sm:w-[200px]">
      <svg viewBox="0 0 200 160" className="absolute inset-0 size-full" fill="none">
        <circle cx="100" cy="82" r="70" fill="#EDEFE8" />
        {/* statement card */}
        <rect x="56" y="30" width="84" height="102" rx="12" fill="#FFFFFF" stroke="#171717" strokeWidth="2.5" />
        <rect x="69" y="45" width="38" height="8" rx="4" fill="#171717" />
        <rect x="69" y="66" width="58" height="6" rx="3" fill="#171717" fillOpacity="0.14" />
        <rect x="69" y="81" width="46" height="6" rx="3" fill="#171717" fillOpacity="0.14" />
        <rect x="69" y="96" width="52" height="6" rx="3" fill="#171717" fillOpacity="0.14" />
        <rect x="69" y="111" width="30" height="6" rx="3" fill="#171717" fillOpacity="0.14" />
        {/* sparkles */}
        <path d="M40 46v10M35 51h10" stroke="#171717" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="160" cy="40" r="4" fill="#B7E445" />
        <circle cx="34" cy="112" r="3" fill="#171717" fillOpacity="0.25" />
      </svg>
      {/* rupee coin */}
      <span className="absolute right-[10%] bottom-[4%] flex size-[46px] items-center justify-center rounded-full border-[2.5px] border-brand-ink bg-brand-lime text-brand-ink sm:size-[54px]">
        <IndianRupee className="size-6 sm:size-7" strokeWidth={2.5} />
      </span>
    </div>
  );
}
