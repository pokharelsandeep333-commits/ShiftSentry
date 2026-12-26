"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignInLink } from "@/components/welcome/sign-in-link";
import { cn } from "@/lib/utils";
import { LandingLink, OpenApp, SignedIn, SiteAccountMenu } from "./site-account";
import { SiteBrand } from "./site-brand";
import { ThemeButton } from "./theme-button";

/** On the landing the bar links to its sections, everywhere else to the other public pages. */
const SECTIONS = [
  { href: "#week", label: "Example week" },
  { href: "#pay", label: "Your pay" },
  { href: "#how", label: "The rules" },
  { href: "#faq", label: "Questions" },
];
const PAGES = [
  { href: "/guides", label: "Guides" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
];
/** How long the mark takes to settle; measuring stops after it. */
const SETTLE_MS = 750;

/**
 * The top bar of the new public design: a clear row at the top of the page, a
 * compact glass pill once it scrolls. In the pill a soft mark sits behind the
 * section you are in (or, off the landing, the page), and slides to whatever the
 * mouse points at.
 *
 * The script only toggles classes and moves the mark, so scrolling never
 * renders. `base="/"` is for every page that is not the landing; there the bar
 * stays mounted from page to page and follows the address.
 *
 * Someone signed in gets the way back into the app and their account at the end
 * of the bar, a visitor Sign in and Get started.
 */
export function SiteNav({ base = "" }: { base?: "" | "/" }) {
  const pathname = usePathname();
  const current = base === "/" ? pathname : undefined;
  const bar = useRef<HTMLElement>(null);
  const links = base === "/" ? PAGES : SECTIONS;

  useEffect(() => {
    const nav = bar.current;
    const mark = nav?.querySelector<HTMLElement>(".nav__on");
    if (!nav || !mark) return;
    const anchors = Array.from(nav.querySelectorAll<HTMLAnchorElement>(".nav__links a[data-mark]"));
    let pointed: HTMLAnchorElement | null = null;
    let shown = "", until = 0, frame = 0;

    const here = (y: number) => {
      if (base === "/") return anchors.find((anchor) => anchor.hasAttribute("aria-current")) ?? null;
      const line = y + innerHeight * 0.42;
      let found: HTMLAnchorElement | null = null;
      for (const anchor of anchors) {
        const section = document.getElementById(anchor.hash.slice(1));
        if (!section) continue;
        const top = section.getBoundingClientRect().top + y;
        if (line > top) found = line < top + section.offsetHeight ? anchor : null;
      }
      return found;
    };
    const update = () => {
      frame = 0;
      const pill = scrollY > 60;
      nav.classList.toggle("is-pill", pill);
      if (innerWidth <= 1000) return;
      const at = pill ? here(scrollY) : null;
      if (base !== "/") for (const anchor of anchors) {
        if (anchor === at) anchor.setAttribute("aria-current", "true");
        else anchor.removeAttribute("aria-current");
      }
      const target = pill ? pointed ?? at : null;
      const key = `${target?.href ?? ""}${pill}`;
      const now = performance.now();
      if (key !== shown) { shown = key; until = now + SETTLE_MS; }
      if (now > until) return;
      // The links move while the bar narrows, so the mark follows them until both are still.
      if (target) {
        mark.style.width = `${target.offsetWidth}px`;
        mark.style.transform = `translate3d(${target.offsetLeft}px,0,0)`;
      }
      mark.style.opacity = target ? "1" : "0";
      wake();
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(update); };
    const point = (event: PointerEvent) => { pointed = event.type === "pointerenter" ? event.currentTarget as HTMLAnchorElement : null; wake(); };

    for (const anchor of anchors) { anchor.addEventListener("pointerenter", point); anchor.addEventListener("pointerleave", point); }
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    wake();
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
      for (const anchor of anchors) { anchor.removeEventListener("pointerenter", point); anchor.removeEventListener("pointerleave", point); }
    };
  }, [base, current]);

  return <header ref={bar} className="nav">
    <div className="nav__in">
      <SiteBrand />
      <nav className="nav__links" aria-label="Main">
        <i className="nav__on" aria-hidden="true" />
        {/* "Example week" is a place inside the first screen, not a section to be in, so the pill leaves it out. */}
        {base === "/" && <LandingLink section="#how" data-mark="">How it works</LandingLink>}
        {links.map(({ href, label }) => <Link key={href} href={href} prefetch={!href.startsWith("#")} data-mark={href === "#week" ? undefined : ""} aria-current={href === current ? "page" : undefined} className={cn(href === "#week" && "x")}>{label}</Link>)}
      </nav>
      <div className="nav__end">
        <ThemeButton className="x" />
        <SignedIn visitor={<>
          <SignInLink href="/login" prefetch className="nav__signin x">Sign in</SignInLink>
          <SignInLink href="/login?mode=signup" prefetch className="btn btn--sm">Get started</SignInLink>
        </>}>
          <OpenApp className="btn btn--sm" />
          <SiteAccountMenu />
        </SignedIn>
      </div>
    </div>
  </header>;
}
