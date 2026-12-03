"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeIndianRupee,
  ChevronDown,
  Handshake,
  IndianRupee,
  KeyRound,
  Lightbulb,
  MessageCircleQuestion,
  Search,
  SearchX,
  X,
  type LucideIcon,
} from "lucide-react";

import { prefetchFor } from "@/config/navigation";
import {
  DEFAULT_FAQ_CATEGORY_ID,
  FAQ_CATEGORIES,
  getFaqCategory,
  searchFaqs,
  type Faq,
  type FaqCategoryId,
} from "./faqs";

const CATEGORY_ICONS: Record<FaqCategoryId, LucideIcon> = {
  "how-it-works": Lightbulb,
  cashback: BadgeIndianRupee,
  payments: IndianRupee,
  login: KeyRound,
  partner: Handshake,
  other: MessageCircleQuestion,
};

const SEARCH_PLACEHOLDER = "What are you looking for?";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";

/**
 * Get Help page content: FAQ search, category cards and an accordion of questions.
 * Selecting a category shows its questions; typing in the search box filters questions from every category.
 * Everything runs in the browser: there is no backend.
 */
export default function HelpCenter() {
  const baseId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [categoryId, setCategoryId] = useState<FaqCategoryId>(DEFAULT_FAQ_CATEGORY_ID);
  const [query, setQuery] = useState("");
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  const searching = query.trim().length > 0;
  const results = searching ? searchFaqs(query) : [];
  const category = getFaqCategory(categoryId) ?? FAQ_CATEGORIES[0];
  const panelId = `${baseId}-faq-panel`;
  const panelTitleId = `${baseId}-faq-panel-title`;

  const selectCategory = (id: FaqCategoryId) => {
    setCategoryId(id);
    setQuery("");
    setOpenFaqId(null);
    // On small screens the questions sit below the cards: bring them into view if they're off screen.
    // Wait a frame so the new category's questions are rendered before scrolling.
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && panel.getBoundingClientRect().top > window.innerHeight - 120) {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
    });
  };

  const updateQuery = (value: string) => {
    setQuery(value);
    setOpenFaqId(null);
  };

  const clearSearch = () => {
    updateQuery("");
    searchRef.current?.focus();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    // Results update while typing; Enter just moves to them.
    event.preventDefault();
    if (searching) panelRef.current?.scrollIntoView({ block: "start" });
  };

  const toggleFaq = (id: string) => setOpenFaqId((current) => (current === id ? null : id));

  return (
    <div className="rounded-2xl border border-brand-ink/10 bg-white">
      {/* Heading and FAQ search */}
      <div className="px-4 pt-9 pb-8 text-center sm:px-10 sm:pt-12 sm:pb-10 lg:pt-14 lg:pb-12">
        <h1 className="font-heading text-[28px] font-semibold text-brand-ink sm:text-[34px] lg:text-[40px]">Get Help</h1>
        <p className="mx-auto mt-2 max-w-[520px] text-[15px] leading-relaxed text-brand-ink/70 sm:text-base">
          Find quick answers about cashback, payments and your account.
        </p>
        <form role="search" aria-label="FAQ search" onSubmit={handleSubmit} className="mx-auto mt-6 w-full max-w-[768px] sm:mt-8">
          <label htmlFor={`${baseId}-faq-search`} className="sr-only">
            Search help questions
          </label>
          <div className="flex h-12 items-center rounded-[14px] bg-brand-section pr-2 pl-4 transition-shadow focus-within:ring-2 focus-within:ring-brand-ink/15 sm:h-14 sm:rounded-2xl sm:pl-5">
            <input
              ref={searchRef}
              id={`${baseId}-faq-search`}
              type="search"
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  updateQuery("");
                }
              }}
              placeholder={SEARCH_PLACEHOLDER}
              autoComplete="off"
              enterKeyHint="search"
              aria-controls={panelId}
              className="h-full min-w-0 flex-1 truncate bg-transparent text-[15px] text-brand-ink outline-none placeholder:text-brand-ink/65 sm:text-base [&::-webkit-search-cancel-button]:appearance-none"
            />
            {searching ? (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className={`flex size-9 shrink-0 items-center justify-center rounded-full text-brand-ink/70 transition-colors hover:bg-brand-ink/5 hover:text-brand-ink ${focusRing}`}
              >
                <X aria-hidden="true" className="size-[18px]" strokeWidth={2} />
              </button>
            ) : (
              <span className="flex size-9 shrink-0 items-center justify-center text-brand-ink/65">
                <Search aria-hidden="true" className="size-[19px]" strokeWidth={2} />
              </span>
            )}
          </div>
        </form>
      </div>

      {/* FAQ categories and questions */}
      <section aria-label="Frequently asked questions" className="border-t border-brand-ink/10 px-4 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
        <div className="mx-auto max-w-[1180px]">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {FAQ_CATEGORIES.map((item) => {
              const Icon = CATEGORY_ICONS[item.id];
              const selected = !searching && item.id === category.id;
              return (
                <li key={item.id} className="flex">
                  <button
                    type="button"
                    onClick={() => selectCategory(item.id)}
                    aria-pressed={selected}
                    aria-controls={panelId}
                    className={`flex w-full flex-col items-start gap-4 rounded-2xl border p-4 text-left transition-colors sm:min-h-[148px] sm:p-5 lg:min-h-[164px] lg:p-6 ${focusRing} ${
                      selected
                        ? "border-brand-ink bg-brand-lime/15 shadow-[inset_0_0_0_1px_var(--brand-ink)]"
                        : "border-brand-ink/12 bg-white hover:border-brand-ink/35 hover:bg-brand-section/40"
                    }`}
                  >
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-brand-ink transition-colors sm:size-12 ${
                        selected ? "bg-brand-lime" : "bg-brand-section"
                      }`}
                    >
                      <Icon aria-hidden="true" className="size-[22px] sm:size-6" strokeWidth={1.9} />
                    </span>
                    <span className="mt-auto block font-heading text-[15px] leading-snug font-semibold text-brand-ink sm:text-lg">
                      {item.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div
            ref={panelRef}
            id={panelId}
            role="region"
            aria-labelledby={panelTitleId}
            className="mt-6 scroll-mt-4 rounded-2xl border border-brand-ink/10 bg-brand-section/45 p-2.5 sm:mt-8 sm:p-6"
          >
            <div className="rounded-2xl border border-brand-ink/10 bg-white px-4 py-5 sm:px-7 sm:py-6">
              <h2 id={panelTitleId} className="font-heading text-lg font-semibold text-brand-ink sm:text-xl" aria-live="polite">
                {searching ? (
                  <>
                    {results.length === 0
                      ? "No results"
                      : `${results.length} ${results.length === 1 ? "result" : "results"}`}{" "}
                    for <span className="wrap-anywhere">“{query.trim()}”</span>
                  </>
                ) : (
                  category.title
                )}
              </h2>

              {searching && results.length === 0 ? (
                <div className="flex flex-col items-center px-2 py-10 text-center sm:py-12">
                  <span className="flex size-16 items-center justify-center rounded-full bg-brand-section text-brand-ink">
                    <SearchX aria-hidden="true" className="size-7" strokeWidth={1.9} />
                  </span>
                  <p className="mt-5 font-heading text-lg font-semibold text-brand-ink">No matching questions found</p>
                  <p className="mt-2 max-w-[420px] text-[15px] leading-relaxed text-brand-ink/70">
                    Try different keywords, or browse the categories above to find what you’re looking for.
                  </p>
                  <button
                    type="button"
                    onClick={clearSearch}
                    className={`mt-6 inline-flex h-11 items-center justify-center rounded-full bg-brand-lime px-6 text-[15px] font-bold text-brand-ink transition-[filter] hover:brightness-95 ${focusRing}`}
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-brand-ink/10">
                  {(searching ? results : category.faqs.map((faq) => ({ faq, category }))).map(
                    ({ faq, category: faqCategory }) => (
                      <FaqItem
                        key={faq.id}
                        faq={faq}
                        baseId={baseId}
                        categoryLabel={searching ? faqCategory.title : undefined}
                        open={openFaqId === faq.id}
                        onToggle={() => toggleFaq(faq.id)}
                      />
                    ),
                  )}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

interface FaqItemProps {
  faq: Faq;
  baseId: string;
  /** Shown above the question in search results. */
  categoryLabel?: string;
  open: boolean;
  onToggle: () => void;
}

function FaqItem({ faq, baseId, categoryLabel, open, onToggle }: FaqItemProps) {
  const buttonId = `${baseId}-faq-${faq.id}`;
  const answerId = `${buttonId}-answer`;
  return (
    <li>
      <h3>
        <button
          id={buttonId}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={answerId}
          className={`flex w-full items-center justify-between gap-4 rounded-lg py-4 text-left sm:py-5 ${focusRing}`}
        >
          <span className="min-w-0">
            {categoryLabel ? (
              <span className="mb-1 block text-xs font-semibold tracking-wide text-brand-ink/60 uppercase">
                {categoryLabel}
              </span>
            ) : null}
            <span className="block text-[15px] leading-snug font-semibold text-brand-ink sm:text-base">{faq.question}</span>
          </span>
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-full transition-colors ${
              open ? "bg-brand-lime" : "bg-brand-section"
            }`}
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-4 text-brand-ink transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
              strokeWidth={2.25}
            />
          </span>
        </button>
      </h3>
      <div
        id={answerId}
        role="region"
        aria-labelledby={buttonId}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-2.5 pb-5 sm:pr-11 text-[15px] leading-relaxed text-brand-ink/75">
            {faq.answer.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {faq.link ? (
              <p className="pt-1">
                <Link
                  href={faq.link.href}
                  prefetch={prefetchFor(faq.link.href)}
                  className={`inline-flex items-center gap-1.5 rounded-sm font-semibold text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-4 hover:decoration-brand-ink ${focusRing}`}
                >
                  {faq.link.label}
                  <ArrowRight aria-hidden="true" className="size-4" strokeWidth={2.25} />
                </Link>
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}
