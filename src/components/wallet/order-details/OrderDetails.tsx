"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { ROUTES, prefetchFor } from "@/config/navigation";
import {
  CASHBACK_STATUS_INFO,
  formatCurrencyINR,
  resolveEffectiveStatus,
  type CashbackEntry,
  type CashbackStatus,
  type VerificationGate,
} from "../my-earnings/earnings";

type FilterOption = "all" | CashbackStatus;

export interface OrderDetailsProps {
  /**
   * Genuine order/cashback records for the signed-in user. None exist yet, 
   * so the default is empty and the page shows its empty state. Never pass fabricated records.
   */
  orders?: readonly CashbackEntry[];
  /** Bank + PAN verification gate used by the existing Pending / Approved / Paid logic. */
  verification?: VerificationGate;
}

/**
 * Order Details
 * Same structure as Payment History: soft outer container with a white card. Lists genuine orders with their 
 * cashback status; with no orders it shows an empty state. No sample orders, dates or amounts are ever shown.
 */
export default function OrderDetails({
  orders = [],
  verification = { bankStatus: "not_submitted", panStatus: "not_submitted" },
}: OrderDetailsProps) {
  const [filter, setFilter] = useState<FilterOption>("all");

  const resolved = orders.map((order) => ({ order, effective: resolveEffectiveStatus(order, verification) }));
  const visible = resolved.filter(({ effective }) => filter === "all" || effective.status === filter);
  const count = (status: CashbackStatus) => resolved.filter(({ effective }) => effective.status === status).length;
  const tabs: { id: FilterOption; label: string; count: number }[] = [
    { id: "all", label: "All", count: orders.length },
    { id: "pending", label: "Pending", count: count("pending") },
    { id: "approved", label: "Approved", count: count("approved") },
    { id: "paid", label: "Paid", count: count("paid") },
  ];

  return (
    <div className="rounded-2xl bg-brand-section/55 p-4 sm:p-6">
      <div className="rounded-2xl border border-brand-ink/10 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-ink/10 pb-4">
          <div>
            <h2 className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">Order Details</h2>
            <p className="mt-1 text-sm text-brand-ink/70">Your shopping activity, all in one place.</p>
          </div>

          {orders.length > 0 && (
            <div role="tablist" aria-label="Filter orders by cashback status" className="flex flex-wrap items-center gap-1.5">
              {tabs.map((tab) => {
                const selected = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink ${
                      selected ? "bg-brand-ink text-white" : "bg-brand-section/70 text-brand-ink/80 hover:bg-brand-section hover:text-brand-ink"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${selected ? "bg-white/20 text-white" : "bg-white text-brand-ink/70"}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {orders.length === 0 ? (
          /* Empty state */
          <div className="flex flex-col items-center px-2 py-12 text-center sm:py-16 lg:py-20">
            <EmptyOrdersIllustration />
            <h3 className="mt-6 font-heading text-xl font-semibold text-brand-ink sm:text-2xl">No Orders Yet</h3>
            <p className="mt-3 max-w-[460px] text-[15px] leading-relaxed text-brand-ink/70 sm:text-base">
              Shop through TheCashton and track all your orders right here. Your order details will appear within 72 hours.
            </p>
            <Link
              href={ROUTES.home}
              prefetch={prefetchFor(ROUTES.home)}
              className="mt-7 inline-flex h-12 w-full max-w-[320px] items-center justify-center gap-2 rounded-full bg-brand-lime px-7 text-[15px] font-bold text-brand-ink transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink"
            >
              See Best Deals
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={2.25} />
            </Link>
          </div>
        ) : visible.length === 0 ? (
          <p className="mt-5 rounded-xl border border-brand-ink/10 bg-brand-section/40 px-6 py-10 text-center text-sm text-brand-ink/70">
            No orders match this status filter.
          </p>
        ) : (
          <ul className="divide-y divide-brand-ink/10">
            {visible.map(({ order, effective }) => {
              const status = CASHBACK_STATUS_INFO[effective.status];
              return (
                <li key={order.id} className="py-4 first:pt-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1.85fr)_auto] md:items-center md:gap-6">
                    <div className="flex items-start gap-3.5">
                      <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-section font-heading text-sm font-bold text-brand-ink">
                        {order.merchantInitials}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-heading text-base font-semibold text-brand-ink sm:text-[17px]">{order.merchantName}</h3>
                        <p className="mt-1 text-xs text-brand-ink/65 sm:text-sm">Purchase Date: {order.purchaseDate}</p>
                        {effective.status === "paid" && effective.paymentDate && (
                          <p className="mt-0.5 text-xs font-medium text-[#166534] sm:text-sm">Payment Date: {effective.paymentDate}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3.5 border-t border-brand-ink/10 pt-3 md:border-t-0 md:pt-0">
                      <Image src={status.iconSrc} alt="" width={56} height={56} unoptimized className="size-14 shrink-0 object-contain" />
                      <div className="min-w-0 flex-1">
                        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${status.badge}`}>{status.label}</span>
                        <p className="mt-1.5 text-sm leading-relaxed text-brand-ink/70">{effective.supportingText}</p>
                      </div>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 border-t border-brand-ink/10 pt-3 md:block md:border-t-0 md:pt-0 md:text-right">
                      <span className="text-xs font-medium text-brand-ink/60 md:sr-only">Cashback Amount</span>
                      <span className="font-heading text-xl font-bold text-brand-ink sm:text-[22px]">{formatCurrencyINR(effective.amount)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * Decorative illustration: the project's own asset public/images/Order-icon.png (1080×1080). It artwork is the
 * centred 510×510 circle; everything around it is fully transparent. The image is shown square (no stretching)
 * and the box is just larger than the circle, so only invisible padding is clipped: never the artwork.
 * Visible circle: 160px on phones, 200px from the sm breakpoint up.
 */
function EmptyOrdersIllustration() {
  return (
    <div aria-hidden="true" className="relative size-[176px] overflow-hidden sm:size-[216px]">
      <Image
        src="/images/Order-icon.png"
        alt=""
        width={1080}
        height={1080}
        unoptimized
        className="absolute top-1/2 left-1/2 size-[339px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain sm:size-[424px]"
      />
    </div>
  );
}
