"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";

export type ReadingTab = { href: string; label: string };

/**
 * The page's siblings, on the rim of the sheet. Each is fetched whole ahead of
 * the click, and the page keeps its place, so a switch changes the words and
 * nothing moves. On a phone the row scrolls, and opens with the current page in
 * view.
 */
export function ReadingTabs({ label, items, current }: { label: string; items: ReadingTab[]; current: string }) {
  const row = useRef<HTMLElement>(null);

  // Before the paint: the row is a new one on each page, and starts at its left end.
  useLayoutEffect(() => {
    const nav = row.current, tab = nav?.querySelector<HTMLElement>("[aria-current]");
    // Only the row itself: `scrollIntoView` would move the page too.
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [current]);

  return <nav ref={row} aria-label={label} className="read-tabs relative">
    <ul>{items.map(({ href, label: name }) => <li key={href}>
      <Link href={href} prefetch scroll={false} aria-current={current.split("?")[0] === href.split("?")[0] ? "page" : undefined}>
        {current.split("?")[0] === href.split("?")[0] && <i aria-hidden="true" />}
        <span>{name}</span>
      </Link>
    </li>)}</ul>
  </nav>;
}
