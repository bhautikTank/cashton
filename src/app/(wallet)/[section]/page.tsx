import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";

import FeedbackPage from "@/components/feedback/FeedbackPage";
import HelpCenter from "@/components/help/HelpCenter";
import PrivacyPolicy from "@/components/privacy-policy/PrivacyPolicy";
import AccountSettings from "@/components/wallet/account-settings/AccountSettings";
import BankDetails from "@/components/wallet/bank-details/BankDetails";
import MyEarnings from "@/components/wallet/my-earnings/MyEarnings";
import PaymentHistory from "@/components/wallet/payment-history/PaymentHistory";
import WalletSidebar from "@/components/wallet/WalletSidebar";
import { ROUTES } from "@/config/navigation";
import { WALLET_SECTIONS, getWalletSection } from "@/config/wallet";

// Wallet sections are top-level URLs (/my-earnings, /gethelp, …). The (wallet) folder is a route group,
// so it adds nothing to the URL. Only the slugs in WALLET_SECTIONS exist; any other /<slug> shows the 404 page.
export const dynamicParams = false;

export function generateStaticParams() {
  return WALLET_SECTIONS.map(({ slug }) => ({ section: slug }));
}

export async function generateMetadata({ params }: PageProps<"/[section]">): Promise<Metadata> {
  const section = getWalletSection((await params).section);
  if (!section) return {};
  // The Help page is titled "Get Help".
  return { title: section.slug === "gethelp" ? "Get Help" : section.label, description: section.description };
}

const crumbLinkClass =
  "rounded-sm transition-colors hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-ink";

/**
 * Wallet section page. The layout depends on the route (section.withSidebar in config/wallet.ts):
 * - account pages (Account Settings, Bank Details, My Earnings, Payment History):
 *   breadcrumb, Wallet sidebar on the left, section content on the right;
 * - Help, Feedback, Privacy Policy: independent full-width pages without the sidebar.
 * Account Settings and Bank Details show their (frontend-only) settings forms in a plain white panel;
 * Help shows the Get Help page (FAQ search, categories and questions, src/components/help);
 * Privacy Policy shows the full policy (src/components/privacy-policy);
 * Feedback shows the feedback form (src/components/feedback);
 * the other sections are placeholders until they're built.
 */
export default async function WalletSectionPage({ params }: PageProps<"/[section]">) {
  const section = getWalletSection((await params).section);
  if (!section) notFound();
  const Icon = section.icon;
  const isHelp = section.slug === "gethelp";
  // Breadcrumb: Home / <page>. Account Settings is shown as "Settings".
  // Get Help: Home / Get Help / Frequently Asked Questions.
  const crumbLabel = section.slug === "account-settings" ? "Settings" : section.label;
  const panel =
    section.slug === "account-settings" ? (
      <AccountSettings />
    ) : section.slug === "bank-details" ? (
      <BankDetails />
    ) : section.slug === "my-earnings" ? (
      <MyEarnings />
    ) : section.slug === "payment-history" ? (
      <PaymentHistory />
    ) : null;

  const content = isHelp ? (
    // Get Help: its own heading, search and FAQ layout.
    <HelpCenter />
  ) : section.slug === "feedback" ? (
    // Feedback: its own heading and form.
    <FeedbackPage />
  ) : section.slug === "privacy-policy" ? (
    // Privacy Policy: its own heading, effective date and sections.
    <PrivacyPolicy />
  ) : panel ? (
    // Settings pages: one plain white panel with the form (page heading kept for screen readers).
    <section
      aria-labelledby="wallet-section-title"
      className="rounded-2xl border border-brand-ink/10 bg-white px-4 py-8 sm:px-10 sm:py-12 lg:px-[90px] lg:py-[60px]"
    >
      <h1 id="wallet-section-title" className="sr-only">
        {section.label}
      </h1>
      {panel}
    </section>
  ) : (
    <section aria-labelledby="wallet-section-title" className="rounded-2xl bg-brand-section p-4 sm:p-6">
      <div className="rounded-2xl border border-brand-ink/10 bg-white px-6 py-8 sm:px-8 sm:py-10">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-lime text-brand-ink">
            <Icon aria-hidden="true" className="size-[22px]" strokeWidth={2} />
          </span>
          <h1 id="wallet-section-title" className="font-heading text-2xl font-semibold text-brand-ink sm:text-[28px]">
            {section.label}
          </h1>
        </div>
        <p className="mt-4 max-w-[560px] text-base leading-relaxed text-brand-ink/70 sm:text-[17px]">
          {section.description}
        </p>
        <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand-section px-4 py-2 text-sm font-semibold text-brand-ink">
          <Clock aria-hidden="true" className="size-4" strokeWidth={2.25} />
          This section is coming soon.
        </p>
      </div>
    </section>
  );

  return (
    <main id="main" className="flex-1">
      <div className="mx-auto w-full max-w-[1920px] px-4 pb-12 sm:px-6 lg:pr-[89px] lg:pb-16 lg:pl-[73px]">
        <nav aria-label="Breadcrumb" className="py-3 text-[15px]">
          <ol className="flex flex-wrap items-center gap-x-2 text-brand-ink/65">
            <li>
              <Link href={ROUTES.home} className={crumbLinkClass}>
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            {isHelp ? (
              <>
                <li>
                  <Link href={section.href} className={crumbLinkClass}>
                    Get Help
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="font-medium text-brand-ink">
                  Frequently Asked Questions
                </li>
              </>
            ) : (
              <li aria-current="page" className="font-medium text-brand-ink">
                {crumbLabel}
              </li>
            )}
          </ol>
        </nav>

        {section.withSidebar ? (
          <div className="mt-1 grid gap-4 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-[22px] xl:grid-cols-[355px_minmax(0,1fr)]">
            <WalletSidebar activeHref={section.href} />
            {content}
          </div>
        ) : (
          <div className="mt-1">{content}</div>
        )}
      </div>
    </main>
  );
}
