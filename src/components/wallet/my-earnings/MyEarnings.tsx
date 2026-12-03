"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, CircleHelp, Info, ShoppingBag } from "lucide-react";

import {
  CASHBACK_STATUS_INFO,
  calculateEarningsTotals,
  formatCurrencyINR,
  isVerificationComplete,
  resolveEffectiveStatus,
  type CashbackEntry,
  type CashbackStatus,
  type VerificationGate,
} from "./earnings";
import { ORDER_DETAILS_HREF } from "../order-details/orders";
import WithdrawCashback, { RecentWithdrawals } from "../withdrawal/WithdrawCashback";
import { heldAmount, type PayoutAccount, type WithdrawalRecord, type WithdrawalSubmitter } from "../withdrawal/withdrawal";

type FilterOption = "all" | CashbackStatus;

export interface MyEarningsProps {
  /** Genuine cashback records for the signed-in user. None exist yet (frontend only), so the default is empty
   *  and the My Cashback section stays hidden. Never pass fabricated records. */
  initialEntries?: readonly CashbackEntry[];
  /**
   * Optional initial verification gate (defaults to Not Submitted for both Bank and PAN).
   * Never automatically marks Bank, PAN, or Cashback as Verified or Paid.
   */
  initialVerification?: VerificationGate;
  /** Genuine withdrawal requests for the signed-in user (none yet: frontend only). */
  initialWithdrawals?: readonly WithdrawalRecord[];
  /** The user's bank accounts from Bank Details, masked (none yet: frontend only). */
  payoutAccounts?: readonly PayoutAccount[];
  /** Where withdrawal requests are sent. Defaults to the real hook, which is not connected yet. */
  submitWithdrawal?: WithdrawalSubmitter;
}

/**
 * My Earnings (frontend only).
 * Matches the CashKaro My Earnings visual structure using TheCashton's palette and uploaded status icons.
 */
export default function MyEarnings({
  initialEntries = [],
  initialVerification = { bankStatus: "not_submitted", panStatus: "not_submitted" },
  initialWithdrawals = [],
  payoutAccounts = [],
  submitWithdrawal,
}: MyEarningsProps = {}) {
  const [entries] = useState<readonly CashbackEntry[]>(initialEntries);
  const [verification] = useState<VerificationGate>(initialVerification);
  const [filter, setFilter] = useState<FilterOption>("all");
  const [showPendingInfo, setShowPendingInfo] = useState(false);
  const [withdrawals, setWithdrawals] = useState<readonly WithdrawalRecord[]>(initialWithdrawals);

  const totals = calculateEarningsTotals(entries, verification);
  /** Genuine purchase/cashback records exist (none yet: frontend only, never demo data). */
  const hasOrders = entries.length > 0;
  const verified = isVerificationComplete(verification);
  /** Settled cashback the user can withdraw now: approved cashback minus amounts held by open requests. */
  const withdrawableBalance = Math.max(0, totals.availableCashback - heldAmount(withdrawals));

  const visibleEntries = entries.filter((entry) => {
    if (filter === "all") return true;
    return resolveEffectiveStatus(entry, verification).status === filter;
  });

  const filterTabs: { id: FilterOption; label: string; count: number }[] = [
    { id: "all", label: "All", count: entries.length },
    { id: "pending", label: "Pending", count: totals.pendingCount },
    { id: "approved", label: "Approved", count: totals.approvedCount },
    { id: "paid", label: "Paid", count: totals.paidCount },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* CashKaro-style Soft Outer Container */}
      <div className="flex flex-col gap-5 rounded-2xl bg-brand-section/55 p-4 sm:p-6">
        {/* 1. Withdraw Cashback: balance, verification, rules and the request form */}
        <WithdrawCashback
          availableBalance={withdrawableBalance}
          verified={verified}
          accounts={payoutAccounts}
          onRequested={(withdrawal) => setWithdrawals((current) => [withdrawal, ...current])}
          submit={submitWithdrawal}
        />

        {/* 2. Three Cashback Status Cards in exact order: 1. Pending, 2. Approved, 3. Paid */}
        <section aria-label="Cashback status summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {/* 1. Pending Card */}
          <div className="flex flex-col items-center justify-between rounded-2xl border border-brand-ink/10 bg-white px-5 py-7 text-center">
            <div className="flex flex-col items-center">
              <Image
                src={CASHBACK_STATUS_INFO.pending.iconSrc}
                alt="Pending"
                width={192}
                height={192}
                unoptimized
                className="size-48 object-contain"
              />
              <p className="mt-2 text-sm font-medium text-brand-ink/75">{CASHBACK_STATUS_INFO.pending.label}</p>
              <p className="mt-1 font-heading text-2xl font-bold text-brand-ink">
                {formatCurrencyINR(totals.pendingAmount)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPendingInfo((prev) => !prev)}
              aria-expanded={showPendingInfo}
              className="mt-5 inline-flex h-11 min-w-[156px] items-center justify-center rounded-full border border-brand-ink/25 bg-white px-6 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
            >
              Know Why?
            </button>
          </div>

          {/* 2. Approved Card */}
          <div className="flex flex-col items-center justify-between rounded-2xl border border-brand-ink/10 bg-white px-5 py-7 text-center">
            <div className="flex flex-col items-center">
              <Image
                src={CASHBACK_STATUS_INFO.approved.iconSrc}
                alt="Approved"
                width={192}
                height={192}
                unoptimized
                className="size-48 object-contain"
              />
              <p className="mt-2 text-sm font-medium text-brand-ink/75">{CASHBACK_STATUS_INFO.approved.label}</p>
              <p className="mt-1 font-heading text-2xl font-bold text-brand-ink">
                {formatCurrencyINR(totals.availableCashback)}
              </p>
            </div>
            {verified ? (
              <button
                type="button"
                onClick={() => setFilter("approved")}
                className="mt-5 inline-flex h-11 min-w-[156px] items-center justify-center rounded-full border border-brand-ink/25 bg-white px-6 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
              >
                View Approved
              </button>
            ) : (
              <Link
                href="/bank-details"
                className="mt-5 inline-flex h-11 min-w-[156px] items-center justify-center rounded-full border border-brand-ink/25 bg-white px-6 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
              >
                Verify Details
              </Link>
            )}
          </div>

          {/* 3. Paid Card */}
          <div className="flex flex-col items-center justify-between rounded-2xl border border-brand-ink/10 bg-white px-5 py-7 text-center">
            <div className="flex flex-col items-center">
              <Image
                src={CASHBACK_STATUS_INFO.paid.iconSrc}
                alt="Paid"
                width={192}
                height={192}
                unoptimized
                className="size-48 object-contain"
              />
              <p className="mt-2 text-sm font-medium text-brand-ink/75">{CASHBACK_STATUS_INFO.paid.label}</p>
              <p className="mt-1 font-heading text-2xl font-bold text-brand-ink">
                {formatCurrencyINR(totals.paidAmount)}
              </p>
            </div>
            <Link
              href="/payment-history"
              className="mt-5 inline-flex h-11 min-w-[156px] items-center justify-center rounded-full border border-brand-ink/25 bg-white px-6 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
            >
              Payment History
            </Link>
          </div>
        </section>

        {(showPendingInfo || !verified) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#c47f00]/25 bg-[#fff1d6]/70 px-4 py-3 text-sm leading-relaxed text-[#7a4a00]">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
            <p>
              {!verified
                ? "Both Bank Account and PAN Card verification must be completed before cashback can be approved or paid. "
                : `${CASHBACK_STATUS_INFO.pending.supportingText} `}
              {!verified && (
                <Link href="/bank-details" className="font-semibold underline underline-offset-4 hover:text-brand-ink">
                  Review Bank Details
                </Link>
              )}
            </p>
          </div>
        )}

        {/* Recent withdrawals (newest first) */}
        <RecentWithdrawals withdrawals={withdrawals} />

        {/* 3. Order Details & Get Help Action Cards (always shown) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            href={ORDER_DETAILS_HREF}
            className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-brand-ink/10 bg-white px-5 py-4 text-left transition-colors hover:bg-brand-section/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
          >
            <span className="flex items-center gap-3.5 text-sm font-semibold text-brand-ink sm:text-[15px]">
              <ShoppingBag aria-hidden="true" className="size-5 shrink-0 text-brand-ink/75" strokeWidth={2} />
              Order Details
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-brand-ink/50" strokeWidth={2.25} />
          </Link>

          <Link
            href="/gethelp"
            className="flex items-center justify-between gap-4 rounded-2xl border border-brand-ink/10 bg-white px-5 py-4 transition-colors hover:bg-brand-section/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
          >
            <span className="flex items-center gap-3.5 text-sm font-semibold text-brand-ink sm:text-[15px]">
              <CircleHelp aria-hidden="true" className="size-5 shrink-0 text-brand-ink/75" strokeWidth={2} />
              Get Help
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-brand-ink/50" strokeWidth={2.25} />
          </Link>
        </div>

        {/* 4. My Cashback Entries Card: shown only when genuine cashback records exist */}
        {hasOrders && (
          <section aria-labelledby="my-cashback-title" className="flex flex-col gap-4 rounded-2xl border border-brand-ink/10 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="my-cashback-title" className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">
                  My Cashback
                </h2>
              </div>

              {entries.length > 0 && (
                <div role="tablist" aria-label="Filter cashback by status" className="flex flex-wrap items-center gap-1.5">
                  {filterTabs.map((tab) => {
                    const selected = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setFilter(tab.id)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink ${
                          selected
                            ? "bg-brand-ink text-white"
                            : "bg-brand-section/70 text-brand-ink/80 hover:bg-brand-section hover:text-brand-ink"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                            selected ? "bg-white/20 text-white" : "bg-white text-brand-ink/70"
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
        )}
          </div>

          {visibleEntries.length === 0 ? (
            <div className="rounded-xl border border-brand-ink/10 bg-brand-section/40 px-6 py-10 text-center">
              <p className="text-sm text-brand-ink/70">No cashback entries match this status filter.</p>
            </div>
          ) : (
            <ul className="divide-y divide-brand-ink/10">
              {visibleEntries.map((entry) => {
                const effective = resolveEffectiveStatus(entry, verification);
                const statusInfo = CASHBACK_STATUS_INFO[effective.status];

                return (
                  <li key={entry.id} className="py-4 first:pt-1 last:pb-1">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1.85fr)_auto] md:items-center md:gap-6">
                      {/* Merchant & Dates */}
                      <div className="flex items-start gap-3.5">
                        <span
                          aria-hidden="true"
                          className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-section font-heading text-sm font-bold text-brand-ink"
                        >
                          {entry.merchantInitials}
                        </span>
                        <div className="min-w-0">
                          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-base font-semibold text-brand-ink sm:text-[17px]">
                            {entry.merchantName}
                          </h3>
                          <p className="mt-1 text-xs text-brand-ink/65 sm:text-sm">
                            Purchase Date: {entry.purchaseDate}
                          </p>
                          {effective.status === "paid" && effective.paymentDate && (
                            <p className="mt-0.5 text-xs font-medium text-[#166534] sm:text-sm">
                              Payment Date: {effective.paymentDate}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Large Uploaded PNG Status Icon + Badge + Message (plain white background, unoptimized for sharpness) */}
                      <div className="flex items-center gap-3.5 border-t border-brand-ink/10 pt-3 md:border-t-0 md:pt-0">
                        <Image
                          src={statusInfo.iconSrc}
                          alt=""
                          width={84}
                          height={84}
                          unoptimized
                          className="size-[84px] shrink-0 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${statusInfo.badge}`}
                          >
                            {statusInfo.label}
                          </span>
                          <p className="mt-1.5 text-sm leading-relaxed text-brand-ink/70">{effective.supportingText}</p>
                        </div>
                      </div>

                      {/* Cashback Amount */}
                      <div className="flex items-baseline justify-between gap-2 border-t border-brand-ink/10 pt-3 md:block md:border-t-0 md:pt-0 md:text-right">
                        <span className="text-xs font-medium text-brand-ink/60 md:sr-only">Cashback Amount</span>
                        <span className="font-heading text-xl font-bold text-brand-ink sm:text-[22px]">
                          {formatCurrencyINR(effective.amount)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        )}
      </div>
    </div>
  );
}
