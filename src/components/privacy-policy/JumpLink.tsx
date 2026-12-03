"use client";

import type { MouseEvent, ReactNode } from "react";

interface JumpLinkProps {
  /** Id of the element to jump to (without "#"). */
  targetId: string;
  className?: string;
  children: ReactNode;
}

/**
 * In-page link to a policy section. Works as a normal "#id" link without JavaScript;
 * with JavaScript it scrolls smoothly (instantly when the user prefers reduced motion),
 * moves keyboard focus to the section heading and updates the address bar.
 */
export default function JumpLink({ targetId, className, children }: JumpLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    const heading = target.matches("h2, h3") ? target : target.querySelector<HTMLElement>("h2, h3");
    heading?.focus({ preventScroll: true });
    window.history.pushState(null, "", `#${targetId}`);
  };

  return (
    <a href={`#${targetId}`} onClick={handleClick} className={className}>
      {children}
    </a>
  );
}
