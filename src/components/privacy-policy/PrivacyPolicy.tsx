import {
  POLICY_META,
  POLICY_SECTIONS,
  POLICY_TITLE,
  sectionId,
  type PolicyBlock,
  type PolicyRun,
} from "./content";
import JumpLink from "./JumpLink";
import { PRIVACY_CONTACT, anchorId } from "./summary";

const linkClass =
  "rounded-sm font-medium text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-[3px] wrap-anywhere transition-colors hover:decoration-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";

/** Links to other websites open in a new tab; TheCashton and email links open normally. */
const isExternal = (href: string) =>
  href.startsWith("http") && !/^https?:\/\/(www\.)?thecashton\.com(\/|$)/.test(href);

/** Anchor id for a subsection heading such as "5.4 Bank and payment information" → "section-5-4". */
const subsectionId = (heading: string) => anchorId(heading.split(" ")[0]);

/** Jump links inside running text: underlined in lime so they read as links. */
const inlineJumpClass =
  "rounded-sm text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-[3px] transition-colors hover:decoration-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";

const eyebrowClass = "text-xs font-semibold tracking-wider text-brand-ink/65 uppercase";

/** Renders a line of policy text: plain text, bold lead-ins and links. */
function Runs({ runs }: { runs: readonly PolicyRun[] }) {
  return (
    <>
      {runs.map((run, index) => {
        if (run.t === "bold") {
          return (
            <strong key={index} className="font-semibold text-brand-ink">
              {run.v}
            </strong>
          );
        }
        if (run.t === "link") {
          const external = isExternal(run.href);
          return (
            <a
              key={index}
              href={run.href}
              className={linkClass}
              {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {run.v}
              {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
            </a>
          );
        }
        return run.v;
      })}
    </>
  );
}

function Block({ block }: { block: PolicyBlock }) {
  switch (block.type) {
    case "p":
      return (
        <p>
          <Runs runs={block.runs} />
        </p>
      );
    case "h3":
      return (
        <h3
          id={subsectionId(block.text)}
          tabIndex={-1}
          className="scroll-mt-6 pt-3 font-heading text-base font-semibold text-brand-ink focus:outline-none sm:text-lg"
        >
          {block.text}
        </h3>
      );
    case "ul":
      return (
        <ul className="list-disc space-y-1.5 pl-5 marker:text-brand-ink/45">
          {block.items.map((item, index) => (
            <li key={index} className="pl-1">
              <Runs runs={item} />
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol start={block.start} className="list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-brand-ink/70">
          {block.items.map((item, index) => (
            <li key={index} className="pl-1">
              <Runs runs={item} />
            </li>
          ))}
        </ol>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-xl border border-brand-ink/10">
          <table className="w-full border-collapse text-left text-[15px] sm:text-base">
            <thead className="bg-brand-section">
              <tr>
                {block.header.map((cell) => (
                  <th key={cell} scope="col" className="px-4 py-3 font-heading text-sm font-semibold text-brand-ink sm:px-5">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-brand-ink/10 align-top">
                  {row.map((cell, cellIndex) =>
                    cellIndex === 0 ? (
                      <th key={cellIndex} scope="row" className="px-4 py-3 font-semibold whitespace-nowrap text-brand-ink sm:px-5">
                        <Runs runs={cell} />
                      </th>
                    ) : (
                      <td key={cellIndex} className="px-4 py-3 sm:px-5">
                        <Runs runs={cell} />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/**
 * TheCashton Privacy Policy page (approved Version 2.3, from ./content.ts).
 * Heading, the 16 numbered sections, and a contact box using only the details in Section 16.
 * Everything is left-aligned from the card's left padding, and the content uses the card's full width.
 */
export default function PrivacyPolicy() {
  // The policy's first meta line (Effective Date) is not shown on the page.
  const otherMeta = POLICY_META.slice(1);
  return (
    <article
      aria-labelledby="privacy-policy-title"
      className="rounded-2xl border border-brand-ink/10 bg-white shadow-[0_1px_3px_rgba(23,23,23,0.06)]"
    >
      {/* Content uses the card's full width at every screen size (no sidebar). */}
      <div className="min-w-0 px-5 py-9 text-left sm:px-10 sm:py-12 lg:py-16">
        {/* Heading */}
        <div className="border-b border-brand-ink/10 pb-6 sm:pb-8">
          <p className={eyebrowClass}>Legal &amp; Privacy</p>
          <h1
            id="privacy-policy-title"
            className="mt-2 font-heading text-[28px] font-semibold text-brand-ink sm:text-[36px] lg:text-[40px]"
          >
            {POLICY_TITLE}
          </h1>
          <div className="mt-3 space-y-1 text-[15px] text-brand-ink/75">
            {otherMeta.map((line, index) => (
              <p key={index}>
                <Runs runs={line} />
              </p>
            ))}
          </div>
        </div>

        {/* The policy: 16 sections, wording exactly as approved. */}
        <div id="policy-text" className="divide-y divide-brand-ink/10">
          {POLICY_SECTIONS.map((section) => (
            <section
              key={section.number}
              id={sectionId(section.number)}
              aria-labelledby={`${sectionId(section.number)}-title`}
              className="scroll-mt-6 py-7 sm:py-9"
            >
              <h2
                id={`${sectionId(section.number)}-title`}
                tabIndex={-1}
                className="font-heading text-xl font-semibold text-brand-ink focus:outline-none sm:text-2xl"
              >
                {section.number}. {section.title}
              </h2>
              <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-brand-ink/80 sm:text-base">
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Contact box: only the details given in Section 16. */}
        <section
          aria-labelledby="privacy-contact-title"
          className="mt-4 rounded-xl border border-brand-ink/10 bg-brand-section/60 p-5 sm:p-6"
        >
          <h2 id="privacy-contact-title" className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">
            Privacy questions and grievances
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-brand-ink/80 sm:text-base">
            {PRIVACY_CONTACT.grievance.split(PRIVACY_CONTACT.email)[0]}
            <a href={`mailto:${PRIVACY_CONTACT.email}`} className={linkClass}>
              {PRIVACY_CONTACT.email}
            </a>
            {PRIVACY_CONTACT.grievance.split(PRIVACY_CONTACT.email)[1]}
          </p>
          <dl className="mt-4 space-y-2 text-[15px] text-brand-ink/80">
            <div className="sm:flex sm:gap-2">
              <dt className="shrink-0 font-semibold text-brand-ink">Email:</dt>
              <dd>
                <a href={`mailto:${PRIVACY_CONTACT.email}`} className={linkClass}>
                  {PRIVACY_CONTACT.email}
                </a>
              </dd>
            </div>
            <div className="sm:flex sm:gap-2">
              <dt className="shrink-0 font-semibold text-brand-ink">Office address:</dt>
              <dd>{PRIVACY_CONTACT.officeAddress}</dd>
            </div>
            <div className="sm:flex sm:gap-2">
              <dt className="shrink-0 font-semibold text-brand-ink">Company website:</dt>
              <dd>
                <a href={PRIVACY_CONTACT.companyWebsite} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {PRIVACY_CONTACT.companyWebsite}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-brand-ink/70">
            Full details:{" "}
            <JumpLink targetId={sectionId(16)} className={inlineJumpClass}>
              Section 16. Address for Privacy Questions and Grievance Redressal
            </JumpLink>
          </p>
        </section>
      </div>
    </article>
  );
}
