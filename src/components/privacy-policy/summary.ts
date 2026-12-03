/**
 * Page aids for the Privacy Policy page: the Quick Summary and the contact card.
 *
 * Every statement here is quoted word for word from the approved Version 2.3 policy text
 * (./content.ts); content.test.ts checks this. Do not paraphrase or add statements that are
 * not in the policy.
 */

export interface SummaryPoint {
  /** Exact sentence(s) from the policy. */
  quote: string;
  /** Where it comes from, e.g. "5.4" or "8". */
  section: string;
  /** Anchor to jump to: the subsection heading if it has one, otherwise its section. */
  target: string;
}

export const QUICK_SUMMARY: readonly SummaryPoint[] = [
  { quote: "We do not sell your Personal Information to third parties.", section: "8", target: "section-8" },
  { quote: "We do not request your bank information for ordinary browsing or coupon discovery.", section: "5.4", target: "section-5-4" },
  { quote: "We do not ask for internet banking passwords, ATM PINs or OTPs for cashback withdrawals.", section: "5.4", target: "section-5-4" },
  {
    quote:
      "Reading this Privacy Policy, or accessing or using the Platform, does not by itself amount to your consent to any Processing for which Applicable Law requires consent.",
    section: "13.1",
    target: "section-13",
  },
  {
    quote:
      "Cashback tracking is not guaranteed for every purchase, because it depends on the tracking conditions of the Participating Retailer and Affiliate Network.",
    section: "14.6",
    target: "section-14-6",
  },
  {
    quote:
      "You can manage, block or delete Cookies through your browser settings. However, certain Platform features and cashback tracking may then be affected.",
    section: "14.7",
    target: "section-14-7",
  },
];

/** Contact details for the contact card, exactly as given in Section 16 of the policy. */
export const PRIVACY_CONTACT = {
  email: "contact@astonmediaww.com",
  officeAddress: "Emaar Digital Greens, Tower B, Sector 61, Golf Course Extension Road, Gurugram, Haryana – 122011, India",
  companyWebsite: "https://astonmediaww.com",
  grievance:
    "Grievances relating to the Processing of Personal Information may be addressed to our Grievance Officer at contact@astonmediaww.com, or in writing at the office address in Section 16.1.",
} as const;

/** Anchor id for a subsection heading number such as "5.4" (→ "section-5-4"). */
export const anchorId = (section: string) => `section-${section.replace(".", "-")}`;
