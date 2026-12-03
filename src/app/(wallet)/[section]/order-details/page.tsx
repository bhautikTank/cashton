import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import OrderDetails from "@/components/wallet/order-details/OrderDetails";
import { ROUTES } from "@/config/navigation";
import { getWalletSection } from "@/config/wallet";

// /my-earnings/order-details. It sits under the shared [section] segment (which already serves /my-earnings);
// for any other section (e.g. /help/order-details) this page shows the 404 page.
const PARENT_SLUG = "my-earnings";

// Pre-render only /my-earnings/order-details; every other /<section>/order-details is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ section: PARENT_SLUG }];
}

export const metadata: Metadata = {
  title: "Order Details",
  description: "Your purchases through TheCashton and their cashback status.",
};

const crumbLinkClass =
  "rounded-sm transition-colors hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-ink";

export default async function OrderDetailsPage({ params }: PageProps<"/[section]/order-details">) {
  const { section: slug } = await params;
  const parent = getWalletSection(slug);
  if (!parent || parent.slug !== PARENT_SLUG) notFound();

  return (
    <main id="main" className="flex-1">
      <div className="mx-auto w-full max-w-[1920px] px-4 pb-12 sm:px-6 lg:pr-[89px] lg:pb-16 lg:pl-[73px]">
        {/* Same breadcrumb styling as the other wallet pages */}
        <nav aria-label="Breadcrumb" className="py-3 text-[15px]">
          <ol className="flex flex-wrap items-center gap-x-2 text-brand-ink/65">
            <li>
              <Link href={ROUTES.home} className={crumbLinkClass}>
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href={parent.href} className={crumbLinkClass}>
                {parent.label}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-brand-ink">
              Order Details
            </li>
          </ol>
        </nav>

        {/* No Wallet sidebar on this page: the content uses the full width (same wrapper as the full-width wallet pages) */}
        <div className="mt-1">
          <section
            aria-labelledby="order-details-title"
            className="rounded-2xl border border-brand-ink/10 bg-white px-4 py-8 sm:px-10 sm:py-12 lg:px-[90px] lg:py-[60px]"
          >
            <h1 id="order-details-title" className="sr-only">
              Order Details
            </h1>
            <OrderDetails />
          </section>
        </div>
      </div>
    </main>
  );
}
