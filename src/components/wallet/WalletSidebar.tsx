"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { DEFAULT_WALLET_SECTION, WALLET_SECTIONS } from "@/config/wallet";

interface WalletSidebarProps {
  /** href of the section being shown, highlighted in the list. */
  activeHref: string;
}

/**
 * Wallet section navigation.
 * md and up: a vertical list on the left. Below md: collapsed behind a toggle
 * that shows the current section; it closes again when a section is picked.
 */
export default function WalletSidebar({ activeHref }: WalletSidebarProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const current = WALLET_SECTIONS.find(({ href }) => href === activeHref) ?? DEFAULT_WALLET_SECTION;
  const CurrentIcon = current.icon;

  return (
    <div className="md:self-start">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className="flex h-14 w-full items-center gap-3 rounded-2xl border border-brand-ink/10 bg-white px-5 text-left text-base font-semibold text-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink md:hidden"
      >
        <CurrentIcon aria-hidden="true" className="size-[22px] shrink-0" strokeWidth={2} />
        <span className="flex-1">
          <span className="sr-only">Wallet menu: </span>
          {current.label}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-5 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <nav id={listId} aria-label="Wallet" className={`${open ? "block" : "hidden"} mt-2 md:mt-0 md:block`}>
        <ul className="overflow-hidden rounded-2xl border border-brand-ink/10 bg-white py-2">
          {WALLET_SECTIONS.map(({ label, href, icon: Icon }) => {
            const active = href === activeHref;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`relative flex h-14 items-center gap-4 px-5 text-base text-brand-ink transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-ink lg:h-[72px] lg:gap-[18px] lg:px-[30px] lg:text-[17px] ${
                    active
                      ? "bg-brand-section font-semibold before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-brand-lime"
                      : "hover:bg-brand-section/60"
                  }`}
                >
                  <Icon aria-hidden="true" className="size-[22px] shrink-0" strokeWidth={2} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
