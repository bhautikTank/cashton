import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  detectIdentifier,
  isValidOtp,
  maskDestination,
  parseEmail,
  parseIndianMobile,
  sanitizeOtpDigits,
} from "./validation";

describe("Auth identifier detection, masking, and OTP validation", () => {
  it("parses valid Indian mobile numbers in multiple formats", () => {
    assert.deepEqual(parseIndianMobile("9876543210"), { normalized: "+919876543210", digits: "9876543210" });
    assert.deepEqual(parseIndianMobile("+91 98765-43210"), { normalized: "+919876543210", digits: "9876543210" });
    assert.deepEqual(parseIndianMobile("09876543210"), { normalized: "+919876543210", digits: "9876543210" });
    assert.equal(parseIndianMobile("5876543210"), null);
    assert.equal(parseIndianMobile("98765"), null);
  });

  it("parses and normalizes valid email addresses", () => {
    assert.equal(parseEmail("  Mohit.User@Gmail.com "), "mohit.user@gmail.com");
    assert.equal(parseEmail("invalid-email"), null);
    assert.equal(parseEmail("user@domain"), null);
  });

  it("auto-detects phone vs email vs invalid", () => {
    const phone = detectIdentifier("9876543210");
    assert.equal(phone?.kind, "phone");
    assert.equal(phone?.normalized, "+919876543210");

    const email = detectIdentifier("hello@thecashton.com");
    assert.equal(email?.kind, "email");
    assert.equal(email?.normalized, "hello@thecashton.com");

    assert.equal(detectIdentifier("not valid"), null);
  });

  it("masks phone numbers and email addresses for the OTP screen", () => {
    const phone = detectIdentifier("9876543210");
    assert.ok(phone);
    assert.equal(maskDestination(phone), "+91 XXXXXX3210");

    const phoneWithPrefix = detectIdentifier("+919876543210");
    assert.ok(phoneWithPrefix);
    assert.equal(maskDestination(phoneWithPrefix), "+91 XXXXXX3210");

    const email = detectIdentifier("manisha@gmail.com");
    assert.ok(email);
    assert.equal(maskDestination(email), "m******@gmail.com");
  });

  it("validates and sanitizes 6-digit OTPs", () => {
    assert.equal(isValidOtp("123456"), true);
    assert.equal(isValidOtp("12345"), false);
    assert.equal(isValidOtp("12345a"), false);
    assert.equal(sanitizeOtpDigits("12-34 5678"), "123456");
  });
});
