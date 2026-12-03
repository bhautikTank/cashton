import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  EXPERIENCE_RATINGS,
  FEEDBACK_TOPICS,
  MESSAGE_MAX_LENGTH,
  MESSAGE_MIN_LENGTH,
  isValidEmail,
  submitFeedback,
  toSubmission,
  validateFeedback,
} from "./feedback";

const base = { rating: null, topic: null, message: "The cashback page is easy to use.", email: "" };

describe("feedback options", () => {
  it("has the five ratings in order", () => {
    assert.deepEqual(
      EXPERIENCE_RATINGS.map((rating) => rating.label),
      ["Very Poor", "Poor", "Average", "Good", "Excellent"],
    );
  });

  it("has the six topics in order", () => {
    assert.deepEqual(
      [...FEEDBACK_TOPICS],
      ["Website Experience", "Coupons & Deals", "Cashback & Wallet", "Payment & Withdrawals", "Account & Login", "Suggestions / Other"],
    );
  });
});

describe("validateFeedback", () => {
  it("accepts a message alone (rating, topic and email are optional)", () => {
    assert.deepEqual(validateFeedback(base), {});
  });

  it("requires a message of at least the minimum length, ignoring surrounding spaces", () => {
    assert.ok(validateFeedback({ ...base, message: "" }).message);
    assert.ok(validateFeedback({ ...base, message: "      " }).message);
    assert.ok(validateFeedback({ ...base, message: "x".repeat(MESSAGE_MIN_LENGTH - 1) }).message);
    assert.equal(validateFeedback({ ...base, message: `  ${"x".repeat(MESSAGE_MIN_LENGTH)}  ` }).message, undefined);
  });

  it("limits the message length", () => {
    assert.equal(validateFeedback({ ...base, message: "x".repeat(MESSAGE_MAX_LENGTH) }).message, undefined);
    assert.ok(validateFeedback({ ...base, message: "x".repeat(MESSAGE_MAX_LENGTH + 1) }).message);
  });

  it("validates the email only when one is given", () => {
    assert.equal(validateFeedback({ ...base, email: "   " }).email, undefined);
    assert.equal(validateFeedback({ ...base, email: "name@example.com" }).email, undefined);
    for (const bad of ["name", "name@", "name@example", "name @example.com", "@example.com"]) {
      assert.ok(validateFeedback({ ...base, email: bad }).email, bad);
    }
    assert.equal(isValidEmail(`${"a".repeat(250)}@x.com`), false);
  });
});

describe("submission", () => {
  it("trims the message and leaves out an empty email", () => {
    assert.deepEqual(toSubmission({ ...base, rating: 4, topic: "Coupons & Deals", message: "  Great deals!  ", email: " " }), {
      rating: 4,
      topic: "Coupons & Deals",
      message: "Great deals!",
    });
    assert.equal(toSubmission({ ...base, email: " a@b.co " }).email, "a@b.co");
  });

  it("is not connected to a backend yet, so it never reports success", async () => {
    assert.deepEqual(await submitFeedback(toSubmission(base)), { ok: false, reason: "not_connected" });
  });
});
