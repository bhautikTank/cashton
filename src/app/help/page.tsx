import { permanentRedirect } from "next/navigation";

import { ROUTES } from "@/config/navigation";

/**
 * Old Help URL. The Get Help page now lives at /gethelp (src/app/(wallet)/[section]),
 * so /help permanently redirects (308) there and existing links keep working.
 */
export default function LegacyHelpPage() {
  permanentRedirect(ROUTES.help);
}
