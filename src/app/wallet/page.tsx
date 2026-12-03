import { permanentRedirect } from "next/navigation";

import { ROUTES } from "@/config/navigation";

/**
 * Legacy URL. Wallet sections now live at top-level URLs (src/app/(wallet)/[section]).
 * /wallet permanently redirects (308) to My Earnings, the same page the navbar Wallet button opens.
 */
export default function LegacyWalletPage() {
  permanentRedirect(ROUTES.wallet);
}
