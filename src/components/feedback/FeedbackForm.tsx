"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Info, Loader2 } from "lucide-react";

import {
  MESSAGE_MAX_LENGTH,
  submitFeedback,
  toSubmission,
  validateFeedback,
  type FeedbackErrors,
  type FeedbackSubmitter,
} from "./feedback";

type Status = "idle" | "submitting" | "success" | "not_connected" | "failed";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";

interface FeedbackFormProps {
  /** Where the feedback is sent. Defaults to the real submission hook (currently not connected). */
  submit?: FeedbackSubmitter;
}

/**
 * Simplified Feedback form: heading, subtitle, one large textarea and Submit Feedback button.
 * Success state is shown only when the submission hook confirms the feedback was saved.
 */
export default function FeedbackForm({ submit = submitFeedback }: FeedbackFormProps) {
  const id = useId();
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<FeedbackErrors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [successVisible, setSuccessVisible] = useState(false);

  const submitting = status === "submitting";

  useEffect(() => {
    if (status !== "success") return;
    const frame = window.requestAnimationFrame(() => setSuccessVisible(true));
    return () => window.cancelAnimationFrame(frame);
  }, [status]);

  const revalidate = (nextMessage: string) => {
    if (!errors.message) return;
    setErrors(validateFeedback({ rating: null, topic: null, message: nextMessage, email: "" }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const input = { rating: null, topic: null, message, email: "" };
    const found = validateFeedback(input);
    setErrors(found);
    if (found.message) {
      setStatus("idle");
      messageRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setStatus("submitting");
    let result: Awaited<ReturnType<FeedbackSubmitter>>;
    try {
      result = await submit(toSubmission(input));
    } catch {
      result = { ok: false, reason: "failed" };
    }
    submittingRef.current = false;
    setStatus(result.ok ? "success" : result.reason);
    requestAnimationFrame(() => statusRef.current?.focus());
  };

  if (status === "success") {
    return (
      <div
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={`flex flex-col items-center px-2 py-12 text-center transition-all duration-300 ease-out focus:outline-none sm:py-16 ${
          successVisible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
      >
        <span aria-hidden="true" className="text-6xl leading-none sm:text-7xl">
          😊
        </span>
        <h1 id="feedback-title" className="mt-6 font-heading text-[28px] font-semibold text-brand-ink sm:text-[34px]">
          Thank You!
        </h1>
        <p className="mt-3 max-w-[440px] text-[15px] leading-relaxed text-brand-ink/70 sm:text-base">
          Your feedback means a lot to us. Thanks for helping us improve TheCashton!
        </p>
      </div>
    );
  }

  const messageError = errors.message;
  const messageErrorId = `${id}-message-error`;

  return (
    <div className="transition-opacity duration-200 ease-out">
      <h1 id="feedback-title" className="font-heading text-[28px] font-semibold text-brand-ink sm:text-[34px]">
        We&rsquo;d Love Your Feedback!
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-brand-ink/70 sm:text-base">
        Help us make TheCashton better for you.
      </p>

      <form onSubmit={handleSubmit} noValidate aria-busy={submitting} className="mt-8 space-y-5">
        <div>
          <label htmlFor={`${id}-message`} className="sr-only">
            Share your feedback with us
          </label>
          <textarea
            ref={messageRef}
            id={`${id}-message`}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              revalidate(event.target.value);
            }}
            disabled={submitting}
            required
            rows={7}
            maxLength={MESSAGE_MAX_LENGTH + 200}
            aria-invalid={Boolean(messageError)}
            aria-describedby={messageError ? messageErrorId : undefined}
            placeholder="Share your feedback with us..."
            className={`block w-full resize-y rounded-2xl border bg-white px-4 py-3.5 text-[15px] leading-relaxed text-brand-ink placeholder:text-brand-ink/45 transition-[border-color,box-shadow] focus:outline-2 focus:outline-offset-0 focus:outline-brand-ink disabled:opacity-60 sm:px-5 sm:py-4 sm:text-base ${
              messageError ? "border-[#b42318]" : "border-brand-ink/20"
            }`}
          />
          {messageError ? (
            <p id={messageErrorId} role="alert" className="mt-2 text-sm font-medium text-[#b42318]">
              {messageError}
            </p>
          ) : null}
        </div>

        {status === "not_connected" || status === "failed" ? (
          <div
            ref={statusRef}
            tabIndex={-1}
            role="alert"
            className="flex gap-3 rounded-2xl border border-brand-ink/15 bg-brand-section/70 p-4 focus:outline-none sm:p-5"
          >
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-ink" strokeWidth={2} />
            <div className="text-[15px] leading-relaxed text-brand-ink/80">
              {status === "not_connected" ? (
                <>
                  <p className="font-semibold text-brand-ink">Feedback can&rsquo;t be sent yet</p>
                  <p className="mt-1">
                    Online feedback isn&rsquo;t connected yet, so your feedback has not been sent or saved. Your
                    message is still in the box.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-brand-ink">Your feedback wasn&rsquo;t sent</p>
                  <p className="mt-1">Something went wrong and your feedback has not been saved. Please try again.</p>
                </>
              )}
            </div>
          </div>
        ) : null}

        <div className="pt-1">
          <button
            type="submit"
            disabled={submitting}
            aria-disabled={submitting}
            className={`inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand-lime px-8 text-[15px] font-bold text-brand-ink transition-[filter] hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto ${focusRing}`}
          >
            {submitting ? (
              <>
                <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={2.5} />
                Submitting…
              </>
            ) : (
              "Submit Feedback"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
