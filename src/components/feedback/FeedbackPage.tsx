import FeedbackForm from "./FeedbackForm";

/** The Feedback page (/feedback): simplified feedback experience in a white card. */
export default function FeedbackPage() {
  return (
    <section
      aria-labelledby="feedback-title"
      className="rounded-2xl border border-brand-ink/10 bg-white px-5 py-9 sm:px-10 sm:py-12 lg:px-[90px] lg:py-[60px]"
    >
      <div className="mx-auto max-w-[680px]">
        <FeedbackForm />
      </div>
    </section>
  );
}
