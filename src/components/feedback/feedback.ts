/**
 * Feedback form: options, validation and the submission hook.
 *
 * There is no backend yet (no API route, database or email service in this project),
 * so `submitFeedback` reports "not_connected" and nothing is sent or stored.
 * When a real endpoint exists, implement it here: return { ok: true } ONLY after the
 * feedback has been saved, so the form never shows a success message that isn't true.
 */

export const EXPERIENCE_RATINGS = [
  { value: 1, label: "Very Poor", emoji: "😞" },
  { value: 2, label: "Poor", emoji: "🙁" },
  { value: 3, label: "Average", emoji: "😐" },
  { value: 4, label: "Good", emoji: "🙂" },
  { value: 5, label: "Excellent", emoji: "😄" },
] as const;

export type ExperienceRating = (typeof EXPERIENCE_RATINGS)[number]["value"];

export const FEEDBACK_TOPICS = [
  "Website Experience",
  "Coupons & Deals",
  "Cashback & Wallet",
  "Payment & Withdrawals",
  "Account & Login",
  "Suggestions / Other",
] as const;

export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];

export const MESSAGE_MIN_LENGTH = 10;
export const MESSAGE_MAX_LENGTH = 1000;
export const EMAIL_MAX_LENGTH = 254;

export interface FeedbackInput {
  rating: ExperienceRating | null;
  topic: FeedbackTopic | null;
  message: string;
  email: string;
}

/** What would be sent to a backend: trimmed, with an empty email left out. */
export interface FeedbackSubmission {
  rating: ExperienceRating | null;
  topic: FeedbackTopic | null;
  message: string;
  email?: string;
}

export type FeedbackErrors = Partial<Record<"message" | "email", string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email);
}

/** Validates the form. Rating and topic are optional; the message is required; the email is optional. */
export function validateFeedback(input: FeedbackInput): FeedbackErrors {
  const errors: FeedbackErrors = {};
  const message = input.message.trim();
  if (!message) errors.message = "Please tell us a little about your feedback.";
  else if (message.length < MESSAGE_MIN_LENGTH)
    errors.message = `Please write at least ${MESSAGE_MIN_LENGTH} characters.`;
  else if (message.length > MESSAGE_MAX_LENGTH)
    errors.message = `Please keep your feedback to ${MESSAGE_MAX_LENGTH} characters or fewer.`;

  const email = input.email.trim();
  if (email && !isValidEmail(email)) errors.email = "Please enter a valid email address, or leave it blank.";
  return errors;
}

export function toSubmission(input: FeedbackInput): FeedbackSubmission {
  const email = input.email.trim();
  return {
    rating: input.rating,
    topic: input.topic,
    message: input.message.trim(),
    ...(email ? { email } : {}),
  };
}

export type FeedbackResult = { ok: true } | { ok: false; reason: "not_connected" | "failed" };

export type FeedbackSubmitter = (submission: FeedbackSubmission) => Promise<FeedbackResult>;

/** No feedback backend exists yet: nothing is sent or stored. */
export const submitFeedback: FeedbackSubmitter = async () => ({ ok: false, reason: "not_connected" });
