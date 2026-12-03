import { ROUTES } from "@/config/navigation";
import { getWalletSection } from "@/config/wallet";
import { ORDER_DETAILS_HREF } from "@/components/wallet/order-details/orders";

export interface FaqLink {
  label: string;
  href: string;
}

export interface Faq {
  /** Unique across all categories (used for accordion ids). */
  id: string;
  question: string;
  /** Answer paragraphs, shown in order. */
  answer: readonly string[];
  /** Optional link to a built page that helps with the question. */
  link?: FaqLink;
}

export type FaqCategoryId =
  | "how-it-works"
  | "cashback"
  | "payments"
  | "login"
  | "partner"
  | "other";

export interface FaqCategory {
  id: FaqCategoryId;
  title: string;
  faqs: readonly Faq[];
}

/** href of a wallet page (falls back to My Earnings if the slug is ever renamed). */
const walletPage = (slug: string) => getWalletSection(slug)?.href ?? ROUTES.wallet;

const MY_EARNINGS: FaqLink = { label: "Go to My Earnings", href: ROUTES.wallet };
const ORDER_DETAILS: FaqLink = { label: "View Order Details", href: ORDER_DETAILS_HREF };
const BANK_DETAILS: FaqLink = { label: "Go to Bank Details", href: walletPage("bank-details") };
const PAYMENT_HISTORY: FaqLink = { label: "View Payment History", href: walletPage("payment-history") };
const ACCOUNT_SETTINGS: FaqLink = { label: "Go to Account Settings", href: walletPage("account-settings") };

/** Help page FAQ categories, in display order. */
export const FAQ_CATEGORIES: readonly FaqCategory[] = [
  {
    id: "how-it-works",
    title: "How TheCashton Works",
    faqs: [
      {
        id: "what-is-thecashton",
        question: "What is TheCashton?",
        answer: [
          "TheCashton is a cashback and deals platform. You can discover stores, explore deals and coupons, shop online and earn cashback on eligible purchases.",
        ],
      },
      {
        id: "how-to-earn",
        question: "How do I earn cashback with TheCashton?",
        answer: [
          "Find a store or deal on TheCashton and click through to the store’s website. Complete your purchase in the same visit, and the store lets us know about your order.",
          "Your order then appears in your account and the cashback moves from Pending to Approved and Paid as the store confirms it.",
        ],
      },
      {
        id: "pay-more",
        question: "Do I pay more when I shop through TheCashton?",
        answer: [
          "No. Prices are set by the store, and you pay the store directly, just as you would if you visited it on your own.",
        ],
      },
      {
        id: "where-to-see-cashback",
        question: "Where can I see the cashback I’ve earned?",
        answer: ["Your total, pending, approved and paid cashback is shown on the My Earnings page in your wallet."],
        link: MY_EARNINGS,
      },
    ],
  },
  {
    id: "cashback",
    title: "Cashback Related",
    faqs: [
      {
        id: "when-cashback-shows",
        question: "When will my cashback show in my account?",
        answer: [
          "Your order details will appear within 72 hours of your purchase. You can follow every order and its cashback status on the Order Details page.",
        ],
        link: ORDER_DETAILS,
      },
      {
        id: "status-meaning",
        question: "What do Pending, Approved and Paid mean?",
        answer: [
          "Pending: your cashback is currently under review.",
          "Approved: your cashback has been approved and will be transferred to your verified bank account within 72 hours.",
          "Paid: your cashback has been successfully transferred to your bank account.",
        ],
      },
      {
        id: "why-pending",
        question: "Why is my cashback still Pending?",
        answer: [
          "Stores confirm an order only after its cancellation and return period has ended, so cashback stays Pending while the store reviews it.",
          "Cashback can also show as Approved or Paid only after your bank account and PAN card are both verified.",
        ],
      },
      {
        id: "cashback-cancelled",
        question: "Can my cashback be cancelled?",
        answer: [
          "Yes. If an order is cancelled, returned or exchanged, the store may not confirm it, and the cashback for that order won’t be paid.",
        ],
      },
      {
        id: "amount-different",
        question: "Why is my cashback amount different from what I expected?",
        answer: [
          "Cashback is calculated on the order value the store confirms. The amount can change if part of an order is returned or cancelled, or if some items aren’t eligible for cashback at that store.",
        ],
      },
    ],
  },
  {
    id: "payments",
    title: "Payment Related",
    faqs: [
      {
        id: "how-paid",
        question: "How will I receive my cashback?",
        answer: [
          "Approved cashback is transferred directly to your verified bank account. Payments are made by bank transfer only (NEFT / IMPS / RTGS).",
        ],
        link: BANK_DETAILS,
      },
      {
        id: "when-paid",
        question: "When is approved cashback paid?",
        answer: ["Approved cashback is transferred to your verified bank account within 72 hours."],
      },
      {
        id: "why-verify",
        question: "Why do I need to verify my bank account and PAN card?",
        answer: [
          "Both your bank account and your PAN card must be verified before any cashback can be approved or paid. You can add and update them on the Bank Details page.",
        ],
        link: BANK_DETAILS,
      },
      {
        id: "change-bank",
        question: "Can I change my bank account details?",
        answer: [
          "Yes. You can update your bank account details on the Bank Details page. Updated details need to be verified again before payments can be made to them.",
        ],
        link: BANK_DETAILS,
      },
      {
        id: "past-payments",
        question: "Where can I see my past payments?",
        answer: ["Every cashback payment made to your bank account is listed on the Payment History page."],
        link: PAYMENT_HISTORY,
      },
    ],
  },
  {
    id: "login",
    title: "Unable to Login?",
    faqs: [
      {
        id: "cant-login",
        question: "I can’t log in to my account. What should I check?",
        answer: [
          "Check that you’re using the email address or mobile number registered with TheCashton, and that your internet connection is working.",
          "If the problem continues, update your browser to the latest version, make sure cookies are allowed for TheCashton, and try again.",
        ],
      },
      {
        id: "no-otp",
        question: "I’m not receiving the OTP. What should I do?",
        answer: [
          "Check that your mobile number or email address is entered correctly, and look in your spam or junk folder for OTP emails.",
          "Wait a moment before requesting a new OTP, and always use the most recent one you received.",
        ],
      },
      {
        id: "change-contact",
        question: "Can I change the mobile number or email address on my account?",
        answer: [
          "Yes. You can update your mobile number and email address in Account Settings. Each change is confirmed with an OTP.",
        ],
        link: ACCOUNT_SETTINGS,
      },
    ],
  },
  {
    id: "partner",
    title: "Partner with Us",
    faqs: [
      {
        id: "who-can-partner",
        question: "Can my brand or online store partner with TheCashton?",
        answer: [
          "Yes. We work with brands and online stores to bring their deals, coupons and cashback offers to shoppers on TheCashton.",
        ],
      },
      {
        id: "partner-benefits",
        question: "What are the benefits of partnering with TheCashton?",
        answer: [
          "Your store is shown to shoppers who are actively looking for deals, and cashback gives them an extra reason to complete their purchase with you.",
        ],
      },
    ],
  },
  {
    id: "other",
    title: "Other Queries",
    faqs: [
      {
        id: "update-name",
        question: "How do I update my name?",
        answer: ["You can edit your full name in Account Settings and save your changes."],
        link: ACCOUNT_SETTINGS,
      },
      {
        id: "delete-account",
        question: "Can I delete my TheCashton account?",
        answer: ["Yes. You’ll find the Delete Account option at the bottom of Account Settings."],
        link: ACCOUNT_SETTINGS,
      },
      {
        id: "question-not-listed",
        question: "My question isn’t listed here. What should I do?",
        answer: [
          "Try searching with different keywords, or browse the categories on this page to find the closest answer.",
        ],
      },
    ],
  },
];

export const DEFAULT_FAQ_CATEGORY_ID: FaqCategoryId = FAQ_CATEGORIES[0].id;

export interface FaqSearchResult {
  category: FaqCategory;
  faq: Faq;
}

/** Lower-cases, folds accents and curly apostrophes, and collapses whitespace. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Searches every FAQ (question, answer and category title).
 * A question matches when it contains every word of the query, in any order.
 * An empty query returns no results.
 */
export function searchFaqs(
  query: string,
  categories: readonly FaqCategory[] = FAQ_CATEGORIES,
): FaqSearchResult[] {
  const words = normalizeSearchText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];

  const results: FaqSearchResult[] = [];
  for (const category of categories) {
    for (const faq of category.faqs) {
      const haystack = normalizeSearchText([faq.question, ...faq.answer, category.title].join(" "));
      if (words.every((word) => haystack.includes(word))) results.push({ category, faq });
    }
  }
  return results;
}

export const getFaqCategory = (id: string): FaqCategory | undefined =>
  FAQ_CATEGORIES.find((category) => category.id === id);
