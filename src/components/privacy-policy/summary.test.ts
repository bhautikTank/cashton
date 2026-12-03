import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { POLICY_SECTIONS, type PolicyBlock, type PolicyRun } from "./content";
import { PRIVACY_CONTACT, QUICK_SUMMARY, anchorId } from "./summary";

const runsText = (runs: readonly PolicyRun[]) => runs.map((run) => run.v).join("");
const blockTexts = (block: PolicyBlock): string[] => {
  if (block.type === "p") return [runsText(block.runs)];
  if (block.type === "h3") return [block.text];
  if (block.type === "ul" || block.type === "ol") return block.items.map(runsText);
  return block.rows.flatMap((row) => row.map(runsText));
};
const sectionText = (number: number) => POLICY_SECTIONS[number - 1].blocks.flatMap(blockTexts).join("\n");

/** Every anchor the page renders: one per section, one per numbered subsection heading. */
const anchors = new Set([
  ...POLICY_SECTIONS.map((section) => `section-${section.number}`),
  ...POLICY_SECTIONS.flatMap((section) =>
    section.blocks.flatMap((block) => (block.type === "h3" ? [anchorId(block.text.split(" ")[0])] : [])),
  ),
]);

describe("Quick Summary", () => {
  it("quotes each point word for word from the section it cites", () => {
    for (const point of QUICK_SUMMARY) {
      const number = Number(point.section.split(".")[0]);
      assert.ok(sectionText(number).includes(point.quote), `${point.section}: ${point.quote}`);
      if (point.section.includes(".")) {
        const clause = POLICY_SECTIONS[number - 1].blocks
          .flatMap(blockTexts)
          .findIndex((text) => text.startsWith(`${point.section} `));
        assert.ok(clause >= 0, `clause ${point.section} exists`);
      }
    }
  });

  it("links every point to an anchor that exists on the page", () => {
    for (const point of QUICK_SUMMARY) assert.ok(anchors.has(point.target), point.target);
  });

  it("has unique anchors for all sections and subsections", () => {
    assert.equal(anchors.size, 16 + 46);
  });
});

describe("Contact box", () => {
  it("uses only details given in Section 16", () => {
    const section16 = sectionText(16);
    assert.ok(section16.includes(PRIVACY_CONTACT.grievance));
    assert.ok(section16.includes(PRIVACY_CONTACT.email));
    assert.ok(section16.includes(PRIVACY_CONTACT.officeAddress));
    assert.ok(section16.includes(PRIVACY_CONTACT.companyWebsite));
  });

  it("names no Grievance Officer or other unconfirmed details", () => {
    assert.doesNotMatch(JSON.stringify(PRIVACY_CONTACT), /\[|name:|designation|private limited|CIN/i);
  });
});
