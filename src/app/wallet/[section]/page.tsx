import { notFound, permanentRedirect } from "next/navigation";

import { WALLET_SECTIONS, getWalletSection } from "@/config/wallet";

/**
 * Legacy URLs. Wallet sections now live at top-level URLs (src/app/(wallet)/[section]).
 * Each /wallet/<slug> permanently redirects (308) to its current URL from WALLET_SECTIONS
 * (e.g. /wallet/bank-details → /bank-details), so old links and bookmarks keep working.
 */

// Only the sections in WALLET_SECTIONS exist; any other /wallet/<slug> shows the 404 page.
export const dynamicParams = false;

export function generateStaticParams() {
  return WALLET_SECTIONS.map(({ slug }) => ({ section: slug }));
}

export default async function LegacyWalletSectionPage({ params }: PageProps<"/wallet/[section]">) {
  const section = getWalletSection((await params).section);
  if (!section) notFound();
  permanentRedirect(section.href);
}
