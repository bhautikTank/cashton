import { permanentRedirect } from "next/navigation";

import { ROUTES } from "@/config/navigation";

/**
 * Old legacy Help URL (from before the Get Help page moved to /gethelp).
 * Permanently redirects (308) to the Get Help page.
 */
export default function LegacyWalletHelpPage() {
  permanentRedirect(ROUTES.help);
}
