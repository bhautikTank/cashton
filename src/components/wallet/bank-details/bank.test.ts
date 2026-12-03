import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { getVerificationSummary, STATUS_INFO } from "./bank";

describe("getVerificationSummary", () => {
  it("handles Verified + Verified", () => {
    const summary = getVerificationSummary("verified", "verified");
    assert.equal(summary.overallStatus, "Verification Complete");
    assert.equal(summary.eligibilityStatus, "Eligible for Processing");
    assert.equal(summary.tone, "verified");
    assert.equal(
      summary.message,
      "Your bank account and PAN details have been successfully verified. You are now eligible to receive cashback payments, subject to applicable cashback conditions.",
    );
  });

  it("handles Bank Verified + PAN Pending", () => {
    const summary = getVerificationSummary("verified", "pending");
    assert.equal(summary.overallStatus, "Verification Incomplete");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "pending");
    assert.equal(
      summary.message,
      "Your bank account is verified. Your PAN verification is still pending. Cashback payments will remain on hold until both verifications are complete.",
    );
  });

  it("handles PAN Verified + Bank Pending", () => {
    const summary = getVerificationSummary("pending", "verified");
    assert.equal(summary.overallStatus, "Verification Incomplete");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "pending");
    assert.equal(
      summary.message,
      "Your PAN is verified. Your bank account verification is still pending. Cashback payments will remain on hold until both verifications are complete.",
    );
  });

  it("handles Bank Verified + PAN Rejected", () => {
    const summary = getVerificationSummary("verified", "rejected");
    assert.equal(summary.overallStatus, "Verification Incomplete");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "rejected");
    assert.equal(
      summary.message,
      "Your bank account is verified, but your PAN verification was unsuccessful. Please correct and resubmit your PAN details.",
    );
  });

  it("handles PAN Verified + Bank Rejected", () => {
    const summary = getVerificationSummary("rejected", "verified");
    assert.equal(summary.overallStatus, "Verification Incomplete");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "rejected");
    assert.equal(
      summary.message,
      "Your PAN is verified, but your bank account verification was unsuccessful. Please correct and resubmit your bank details.",
    );
  });

  it("handles Pending + Pending", () => {
    const summary = getVerificationSummary("pending", "pending");
    assert.equal(summary.overallStatus, "Verification In Progress");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "pending");
    assert.equal(summary.message, "Your bank and PAN details have been submitted and are awaiting verification.");
  });

  it("handles Rejected + Rejected", () => {
    const summary = getVerificationSummary("rejected", "rejected");
    assert.equal(summary.overallStatus, "Verification Failed");
    assert.equal(summary.eligibilityStatus, "On Hold");
    assert.equal(summary.tone, "rejected");
    assert.equal(
      summary.message,
      "Both your bank and PAN details could not be verified. Please correct the rejected details and resubmit them.",
    );
  });

  it("handles Pending + Rejected and Rejected + Pending", () => {
    const pendingRejected = getVerificationSummary("pending", "rejected");
    assert.equal(pendingRejected.overallStatus, "Verification Incomplete");
    assert.equal(pendingRejected.eligibilityStatus, "On Hold");
    assert.equal(pendingRejected.tone, "rejected");
    assert.match(pendingRejected.message, /bank details are awaiting verification.*PAN verification was unsuccessful/);

    const rejectedPending = getVerificationSummary("rejected", "pending");
    assert.equal(rejectedPending.overallStatus, "Verification Incomplete");
    assert.equal(rejectedPending.eligibilityStatus, "On Hold");
    assert.equal(rejectedPending.tone, "rejected");
    assert.match(rejectedPending.message, /PAN details are awaiting verification.*bank account verification was unsuccessful/);
  });

  it("handles Not Submitted combinations", () => {
    const bothNotSubmitted = getVerificationSummary("not_submitted", "not_submitted");
    assert.equal(bothNotSubmitted.overallStatus, "Details Required");
    assert.equal(bothNotSubmitted.eligibilityStatus, "On Hold");
    assert.equal(bothNotSubmitted.tone, "not_submitted");
    assert.equal(
      bothNotSubmitted.message,
      "Please submit your bank account and PAN details to receive cashback payments.",
    );

    const notSubmittedPending = getVerificationSummary("not_submitted", "pending");
    assert.equal(notSubmittedPending.overallStatus, "Verification Incomplete");
    assert.equal(notSubmittedPending.eligibilityStatus, "On Hold");

    const pendingNotSubmitted = getVerificationSummary("pending", "not_submitted");
    assert.equal(pendingNotSubmitted.overallStatus, "Verification Incomplete");
    assert.equal(pendingNotSubmitted.eligibilityStatus, "On Hold");

    const verifiedNotSubmitted = getVerificationSummary("verified", "not_submitted");
    assert.equal(verifiedNotSubmitted.overallStatus, "Verification Incomplete");
    assert.equal(verifiedNotSubmitted.eligibilityStatus, "On Hold");

    const notSubmittedVerified = getVerificationSummary("not_submitted", "verified");
    assert.equal(notSubmittedVerified.overallStatus, "Verification Incomplete");
    assert.equal(notSubmittedVerified.eligibilityStatus, "On Hold");

    const rejectedNotSubmitted = getVerificationSummary("rejected", "not_submitted");
    assert.equal(rejectedNotSubmitted.overallStatus, "Verification Incomplete");
    assert.equal(rejectedNotSubmitted.eligibilityStatus, "On Hold");

    const notSubmittedRejected = getVerificationSummary("not_submitted", "rejected");
    assert.equal(notSubmittedRejected.overallStatus, "Verification Incomplete");
    assert.equal(notSubmittedRejected.eligibilityStatus, "On Hold");
  });

  it("preserves exact section-level status copy", () => {
    assert.equal(STATUS_INFO.not_submitted.bankExplanation, "No bank details have been submitted yet.");
    assert.equal(STATUS_INFO.not_submitted.panExplanation, "No PAN details have been submitted yet.");
    assert.equal(STATUS_INFO.verified.bankExplanation, "Your bank account details have been successfully verified.");
    assert.equal(STATUS_INFO.verified.panExplanation, "Your PAN details have been successfully verified.");
  });
});
