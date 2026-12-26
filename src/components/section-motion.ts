"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";

/**
 * How the sidebar changes pages: the way Settings changes sections
 * (settings-dialog.tsx), with the same distance, times and curve. The highlight
 * glides to the row you click, the old page leaves, and the new page's parts
 * follow one another in, from below for a section further down the list and from
 * above for one further up. Nothing waits for it: the new page is there, and
 * can be used, from the first frame.
 *
 * Made by hand (Web Animations), so nothing stays on the elements afterwards: a
 * transform that stayed would hold the page's fixed children.
 */
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";
const LEAVE = 170;
const LEAVE_TRAVEL = 44;
const GLIDE = 420;
const TRAVEL = 56;
const TITLE_TRAVEL = 20;
const DURATION = 520;
const WAIT = 80;
const STAGGER = 55;
const LAST_STEP = 6;
/** The last part's end: from here a page only fades in, as after any other link. */
const WHOLE = WAIT + DURATION + LAST_STEP * STAGGER;

/** A click that opens the link here, rather than in a new tab or window. */
function opensHere(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * The section someone has just picked, until the address follows: the
 * navigation answers the click itself, not the server.
 */
export function usePickedSection(pathname: string) {
  const [picked, setPicked] = useState<{ href: string; from: string } | null>(null);
  // Dropped with the address, so coming back to `from` does not bring it back.
  if (picked && picked.from !== pathname) setPicked(null);
  const pick = (event: MouseEvent, href: string) => {
    if (!opensHere(event)) return false;
    setPicked({ href, from: pathname });
    return true;
  };
  return { picked: picked?.from === pathname ? picked.href : null, pick };
}

const topOf = (element: Element | null | undefined) => element?.getBoundingClientRect().top;

/** Glides the sidebar's highlight to the row of `href`, from wherever it is at that moment. */
export function useHighlightGlide(navRef: RefObject<HTMLElement | null>, href: string | undefined) {
  const last = useRef(href);
  const leftFrom = useRef<number | undefined>(undefined);
  const row = (of: string | undefined) => navRef.current?.querySelector(`a[href="${of}"]`);

  useLayoutEffect(() => {
    const before = last.current;
    last.current = href;
    const held = leftFrom.current;
    leftFrom.current = undefined;
    if (before === href) return;
    const from = held ?? topOf(row(before));
    const to = topOf(row(href));
    if (from === undefined || to === undefined) return;
    const named = Boolean(row(before)?.querySelector("[data-name]"));
    row(href)?.querySelectorAll<HTMLElement>("[data-highlight]").forEach((part) => {
      // Settings has no name beside its icon, so there is nothing to glide from.
      const glides = named || part.dataset.highlight === "icon";
      part.animate(glides ? [{ transform: `translateY(${from - to}px)` }, { transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE, easing: EASE_OUT });
    });
  });

  /** Called on the click: a highlight still on its way sets off from where it is, not from its row. */
  return useCallback(() => {
    const highlight = navRef.current?.querySelector("[data-highlight='icon']");
    leftFrom.current = highlight?.getAnimations().length ? topOf(highlight) : undefined;
  }, [navRef]);
}

/** What moves on its own: the children of the innermost single wrapper, less anything unseen or fixed. */
function partsOf(arrived: HTMLElement[]) {
  const seen = (elements: Iterable<Element>) => [...elements].filter((element): element is HTMLElement => element instanceof HTMLElement && element.offsetHeight > 1 && getComputedStyle(element).position !== "fixed");
  let parts = seen(arrived);
  while (parts.length === 1) {
    const inside = seen(parts[0].children);
    if (!inside.length || parts[0].matches("section, ul, table, form")) break;
    parts = inside;
  }
  return parts;
}

/**
 * How the page stood on the click, for `leave`: how far its own boxes were
 * scrolled, which they forget once they are out of the document, and what was
 * out of sight, which then need not be drawn again.
 */
function placeOf(main: HTMLElement) {
  const scrolled = [...main.querySelectorAll("*")].flatMap((element) => (element.scrollTop || element.scrollLeft ? [{ element, top: element.scrollTop, left: element.scrollLeft }] : []));
  const unseen: { element: HTMLElement; height: number }[] = [];
  const look = (parent: Element, depth: number) => {
    for (const element of parent.children) {
      if (!(element instanceof HTMLElement)) continue;
      const { top, bottom, height } = element.getBoundingClientRect();
      if (!height) continue;
      if (bottom < 0 || top > window.innerHeight) unseen.push({ element, height });
      else if (depth < 6) look(element, depth + 1);
    }
  };
  look(main, 0);
  return { top: main.getBoundingClientRect().top, scrolled, unseen };
}

/**
 * Shows the page React has just taken out for the moment it takes to leave,
 * over the new one. These are its own elements, not a copy or a picture, and
 * nothing in them can be clicked, focused or read out.
 */
function leave(main: HTMLElement, gone: HTMLElement[], place: ReturnType<typeof placeOf>, way: 1 | -1) {
  const box = main.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "page-leaving";
  layer.inert = true;
  layer.ariaHidden = "true";
  layer.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px`;
  const page = document.createElement("div");
  page.className = main.className;
  page.style.marginTop = `${place.top - box.top}px`;
  for (const { element, height } of place.unseen) Object.assign(element.style, { contentVisibility: "hidden", boxSizing: "border-box", height: `${height}px` });
  page.append(...gone);
  layer.append(page);
  main.parentElement?.append(layer);
  for (const { element, top, left } of place.scrolled) element.scrollTo({ top, left, behavior: "instant" });
  const away = () => layer.remove();
  // The page moves inside the layer, which ends where the heading does: it never covers that.
  page.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${-LEAVE_TRAVEL * way}px)` }], { duration: LEAVE, easing: EASE_IN, fill: "forwards" }).finished.then(away, away);
}

/**
 * Brings the next page in after a click in the sidebar. What comes first plays
 * the arrival, the page itself or its skeleton. A page that takes the skeleton's
 * place carries on from where the skeleton was, so it lands on the same pixels.
 */
export function useSectionArrival(mainRef: RefObject<HTMLElement | null>) {
  const move = useRef<{ href: string; way: 1 | -1; place: ReturnType<typeof placeOf>; startedAt: number | null } | null>(null);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let settled: number | undefined;
    // It runs after React has put the page in and before the browser draws it.
    const observer = new MutationObserver((records) => {
      const current = move.current;
      if (!current) return;
      const arrived = records.flatMap((record) => [...record.addedNodes]).filter((node): node is HTMLElement => node instanceof HTMLElement && node.parentElement === main);
      if (!arrived.length) return;
      const now = performance.now();
      const first = current.startedAt === null;
      const shown = now - (current.startedAt ??= now);
      if (!arrived.some((element) => element.ariaBusy === "true")) move.current = null;
      if (shown >= WHOLE || window.location.pathname !== current.href) { move.current = null; return; }

      const bring = (part: Element, from: number, delay: number) => {
        const animation = part.animate(
          [{ transform: `translateY(${from * current.way}px)`, ...(first && { opacity: 0 }) }, { transform: "none", ...(first && { opacity: 1 }) }],
          { duration: DURATION, delay, easing: EASE_OUT, fill: "backwards" },
        );
        animation.currentTime = shown;
      };
      // On its way in, a page reaches past its own box: without this the window
      // would grow a scrollbar for half a second (globals.css).
      main.dataset.arriving = "";
      window.clearTimeout(settled);
      settled = window.setTimeout(() => { delete main.dataset.arriving; }, WHOLE - shown);
      if (first) {
        // The parts fade in one by one, so the page does not also fade as a whole (`page-arrive`).
        for (const element of arrived) element.getAnimations().forEach((animation) => animation.cancel());
        const gone = records.flatMap((record) => [...record.removedNodes]).filter((node): node is HTMLElement => node instanceof HTMLElement && !node.isConnected && node.ariaBusy !== "true");
        if (gone.length) leave(main, gone, current.place, current.way);
        const title = document.querySelector(".page-title");
        if (title) bring(title, TITLE_TRAVEL, 0);
      }
      partsOf(arrived).forEach((part, index) => bring(part, TRAVEL, WAIT + Math.min(index, LAST_STEP) * STAGGER));
    });
    observer.observe(main, { childList: true });
    return () => { observer.disconnect(); window.clearTimeout(settled); };
  }, [mainRef]);

  /** Called on the click, with which way the list the new section lies. */
  return useCallback((href: string, way: 1 | -1 | 0) => {
    move.current = way && mainRef.current ? { href, way, place: placeOf(mainRef.current), startedAt: null } : null;
  }, [mainRef]);
}
