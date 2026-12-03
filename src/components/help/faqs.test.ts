import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { FAQ_CATEGORIES, normalizeSearchText, searchFaqs } from "./faqs";

const allText = FAQ_CATEGORIES.flatMap((category) => [
  category.title,
  ...category.faqs.flatMap((faq) => [faq.question, ...faq.answer, faq.link?.label ?? ""]),
]).join("\n");

describe("FAQ content", () => {
  it("has exactly the six approved categories, in order", () => {
    assert.deepEqual(
      FAQ_CATEGORIES.map((category) => category.title),
      [
        "How TheCashton Works",
        "Cashback Related",
        "Payment Related",
        "Unable to Login?",
        "Partner with Us",
        "Other Queries",
      ],
    );
  });

  it("never mentions rewards or referrals", () => {
    assert.doesNotMatch(allText, /reward/i);
    assert.doesNotMatch(allText, /\brefer/i);
  });

  it("uses unique FAQ ids and gives every category at least one question", () => {
    const ids = FAQ_CATEGORIES.flatMap((category) => category.faqs.map((faq) => faq.id));
    assert.equal(new Set(ids).size, ids.length);
    for (const category of FAQ_CATEGORIES) assert.ok(category.faqs.length > 0, category.title);
  });

  it("links only to built internal pages", () => {
    const built = new Set(["/my-earnings", "/my-earnings/order-details", "/bank-details", "/payment-history", "/account-settings"]);
    for (const category of FAQ_CATEGORIES) {
      for (const faq of category.faqs) {
        if (faq.link) assert.ok(built.has(faq.link.href), `${faq.id} → ${faq.link.href}`);
      }
    }
  });
});

describe("searchFaqs", () => {
  it("returns nothing for an empty or blank query", () => {
    assert.deepEqual(searchFaqs(""), []);
    assert.deepEqual(searchFaqs("   "), []);
  });

  it("matches questions and answers case-insensitively, across categories", () => {
    const ids = searchFaqs("OTP").map((result) => result.faq.id);
    assert.ok(ids.includes("no-otp"));
    assert.ok(ids.includes("change-contact"));
  });

  it("requires every word, in any order", () => {
    const ids = searchFaqs("pan bank verify").map((result) => result.faq.id);
    assert.ok(ids.includes("why-verify"));
    assert.deepEqual(searchFaqs("otp neft"), []);
  });

  it("treats straight and curly apostrophes alike", () => {
    assert.ok(searchFaqs("can't log in").some((result) => result.faq.id === "cant-login"));
    assert.equal(normalizeSearchText("  Isn’t   SHOWING "), "isn't showing");
  });

  it("returns the category with each result", () => {
    const [first] = searchFaqs("partner");
    assert.equal(first.category.id, "partner");
  });

  it("no longer has a Missing Cashback category", () => {
    assert.ok(!FAQ_CATEGORIES.some((category) => /missing cashback/i.test(category.title)));
  });

  it("returns an empty list when nothing matches", () => {
    assert.deepEqual(searchFaqs("zzqxj"), []);
  });
});
