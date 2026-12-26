"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { glidePageTo } from "@/lib/animate-scroll";

type Part = { id: string; title: string };

/** How far down the window the line sits that a part has been read up to. */
const READING_LINE = 0.42;

/**
 * A legal page's contents, beside its words: one piece of the weekly limit bar
 * for each part, filling as that part goes by. On a phone it is one line that
 * stays in view with the part being read, and opens to the whole list. The
 * links are plain fragments, so they work before this hydrates.
 */
export function LegalContents({ parts, children }: { parts: Part[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const here = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const sections = parts.map(({ id }) => document.getElementById(id));
    const pieces = [...box.querySelectorAll<HTMLElement>(".legal-contents a")];
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = window.innerHeight * READING_LINE;
      // The last parts are short: at the end of the words they all count as read.
      const ended = box.getBoundingClientRect().bottom <= window.innerHeight;
      let at = 0, total = 0;
      sections.forEach((section, index) => {
        if (!section) return;
        const { top, height } = section.getBoundingClientRect();
        const share = window.scrollY < 8 ? 0 : ended ? 1 : Math.min(1, Math.max(0, (line - top) / height));
        if (top < line) at = index;
        total += share;
        pieces[index]?.style.setProperty("--read", share.toFixed(3));
      });
      here.current?.style.setProperty("--read", (total / parts.length).toFixed(3));
      setCurrent(ended ? parts.length - 1 : at);
    };
    const queue = () => { frame ||= window.requestAnimationFrame(read); };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
    };
  }, [parts]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!here.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      here.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function go(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById(id);
    if (!section) return;
    event.preventDefault();
    setOpen(false);
    // The address follows, for a refresh or a copied link, without an entry that Back would have to undo.
    window.history.replaceState(null, "", `#${id}`);
    glidePageTo(section, parseFloat(getComputedStyle(section).scrollMarginTop));
    section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }

  const links = parts.map(({ id, title }, index) => <a key={id} href={`#${id}`} aria-current={index === current ? "location" : undefined} onClick={(event) => go(event, id)}>{title}</a>);

  return <div ref={root} className="legal">
    <nav aria-label="On this page" className="legal-contents">{links}</nav>
    <div className="min-w-0">
      <div ref={here} className="legal-here">
        <button type="button" aria-expanded={open} aria-controls="legal-here-list" onClick={() => setOpen((value) => !value)}><span>{parts[current]?.title}</span><ChevronDown aria-hidden="true" /></button>
        <div id="legal-here-list" hidden={!open}>{links}</div>
      </div>
      {children}
    </div>
  </div>;
}
