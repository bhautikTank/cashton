import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  POLICY_EFFECTIVE_DATE,
  POLICY_META,
  POLICY_SECTIONS,
  POLICY_TITLE,
  POLICY_VERSION,
  type PolicyBlock,
  type PolicyRun,
} from "./content";

const runsText = (runs: readonly PolicyRun[]) => runs.map((run) => run.v).join("");
const blockText = (block: PolicyBlock): string[] => {
  switch (block.type) {
    case "p":
      return [runsText(block.runs)];
    case "h3":
      return [block.text];
    case "ul":
    case "ol":
      return block.items.map(runsText);
    case "table":
      return [...block.header, ...block.rows.flatMap((row) => row.map(runsText))];
  }
};
const allText = [
  POLICY_TITLE,
  ...POLICY_META.map(runsText),
  ...POLICY_SECTIONS.flatMap((section) => [section.title, ...section.blocks.flatMap(blockText)]),
].join("\n");
const subheadings = POLICY_SECTIONS.flatMap((section) =>
  section.blocks.flatMap((block) => (block.type === "h3" ? [block.text] : [])),
);
const allRuns = POLICY_SECTIONS.flatMap((section) =>
  section.blocks.flatMap((block): PolicyRun[] => {
    if (block.type === "p") return [...block.runs];
    if (block.type === "ul" || block.type === "ol") return block.items.flat();
    if (block.type === "table") return block.rows.flat(2);
    return [];
  }),
);

describe("Privacy Policy content (Version 2.3)", () => {
  it("is Version 2.3 with the approved heading and effective date", () => {
    assert.equal(POLICY_VERSION, "2.3");
    assert.equal(POLICY_TITLE, "Privacy Policy – TheCashton");
    assert.equal(runsText(POLICY_META[0]), "Effective Date: 1 December 2026");
    assert.equal(POLICY_EFFECTIVE_DATE.label, "1 December 2026");
    assert.equal(POLICY_EFFECTIVE_DATE.iso, "2026-12-01");
  });

  it("has all 16 sections, in order, with the approved titles", () => {
    assert.deepEqual(
      POLICY_SECTIONS.map((section) => `${section.number}. ${section.title}`),
      [
        "1. Introduction",
        "2. Definitions",
        "3. Why This Privacy Policy?",
        "4. General",
        "5. Collection and Handling of Personal Information",
        "6. Privacy Statements",
        "7. Our Use of Your Information",
        "8. Sharing and Disclosure of Personal Information",
        "9. Confidentiality and Security",
        "10. Retention of Personal Data",
        "11. Your Privacy Rights",
        "12. Children’s and Minors’ Privacy",
        "13. Consent to This Privacy Policy",
        "14. Cookies and Affiliate Tracking",
        "15. Amendments or Changes to the Privacy Policy",
        "16. Address for Privacy Questions and Grievance Redressal",
      ],
    );
  });

  it("keeps the subsection headings of Sections 5–9, 11 and 14 in order", () => {
    assert.equal(subheadings.length, 46);
    assert.equal(subheadings[0], "5.1 Personal and account information");
    assert.equal(subheadings.at(-1), "14.7 Managing Cookies");
    const numbers = subheadings.map((heading) => heading.split(" ")[0]);
    const sorted = [...numbers].sort((a, b) => {
      const [a1, a2] = a.split(".").map(Number);
      const [b1, b2] = b.split(".").map(Number);
      return a1 - b1 || a2 - b2;
    });
    assert.deepEqual(numbers, sorted);
  });

  it("has the cashback status table with Pending, Approved and Paid only", () => {
    const tables = POLICY_SECTIONS.flatMap((section) => section.blocks.filter((block) => block.type === "table"));
    assert.equal(tables.length, 1);
    const [table] = tables;
    assert.ok(table.type === "table");
    assert.deepEqual(table.header, ["Status", "Meaning"]);
    assert.deepEqual(table.rows.map((row) => runsText(row[0])), ["Pending", "Approved", "Paid"]);
    assert.ok(table.rows.every((row) => row.length === 2));
  });

  it("contains no internal review material or placeholders", () => {
    assert.doesNotMatch(allText, /internal review|pending confirmation|\[|\]|change log|placeholder|to be completed/i);
    assert.doesNotMatch(allText, /private limited|CIN\b|terms and conditions/i);
    assert.doesNotMatch(allText, /\*\*|<|>/);
  });

  it("names no Grievance Officer or other unconfirmed person", () => {
    const section16 = POLICY_SECTIONS[15].blocks.flatMap(blockText).join("\n");
    assert.match(section16, /Grievance Officer at contact@astonmediaww\.com/);
    assert.doesNotMatch(section16, /\bName:|\bDesignation:/);
  });

  it("links only the approved website and email addresses", () => {
    const hrefs = new Set(allRuns.flatMap((run) => (run.t === "link" ? [run.href] : [])));
    assert.deepEqual([...hrefs].sort(), ["https://astonmediaww.com", "https://thecashton.com", "mailto:contact@astonmediaww.com"]);
  });
});
