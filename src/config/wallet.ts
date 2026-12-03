import {
  Banknote,
  CircleHelp,
  History,
  Landmark,
  MessageSquareText,
  ShieldCheck,
  UserCog,
  type LucideIcon,
} from "lucide-react";

export interface WalletSection {
  /** URL segment: /<slug> */
  slug: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** One-line summary shown under the section heading. */
  description: string;
  /**
   * true: Wallet account page, shown with the Wallet sidebar.
   * false: independent full-width page (no sidebar), still linked from the sidebar.
   */
  withSidebar: boolean;
}

/** Wallet sections are top-level pages: /<slug> (see src/app/(wallet)/[section]/page.tsx). */
const walletHref = (slug: string) => `/${slug}`;

/** Wallet sidebar items, in display order. Each one is a page at /<slug>. */
export const WALLET_SECTIONS: readonly WalletSection[] = [
  {
    slug: "account-settings",
    label: "Account Settings",
    href: walletHref("account-settings"),
    icon: UserCog,
    description: "Manage your profile, contact details and password.",
    withSidebar: true,
  },
  {
    slug: "bank-details",
    label: "Bank Details",
    href: walletHref("bank-details"),
    icon: Landmark,
    description: "Add the bank account where you’d like to receive your cashback.",
    withSidebar: true,
  },
  {
    slug: "my-earnings",
    label: "My Earnings",
    href: walletHref("my-earnings"),
    icon: Banknote,
    description: "See your total cashback and rewards, and what’s confirmed or pending.",
    withSidebar: true,
  },
  {
    slug: "payment-history",
    label: "Payment History",
    href: walletHref("payment-history"),
    icon: History,
    description: "Track every withdrawal you’ve made and its status.",
    withSidebar: true,
  },
  {
    slug: "gethelp",
    label: "Help",
    href: walletHref("gethelp"),
    icon: CircleHelp,
    description: "Find answers about cashback, payments and your account.",
    withSidebar: false,
  },
  {
    slug: "feedback",
    label: "Feedback",
    href: walletHref("feedback"),
    icon: MessageSquareText,
    description: "Tell us what’s working well and what we can do better.",
    withSidebar: false,
  },
  {
    slug: "privacy-policy",
    label: "Privacy Policy",
    href: walletHref("privacy-policy"),
    icon: ShieldCheck,
    description: "How TheCashton collects, uses and protects your information.",
    withSidebar: false,
  },
];

/** Fallback when no section matches the current page. */
export const DEFAULT_WALLET_SECTION = WALLET_SECTIONS[0];

export const getWalletSection = (slug: string): WalletSection | undefined =>
  WALLET_SECTIONS.find((section) => section.slug === slug);
