import type { ReactNode } from "react";
import { SignInLink } from "@/components/welcome/sign-in-link";
import { GUIDES } from "@/lib/guides";
import { ReadingTabs, type ReadingTab } from "./reading-tabs";
import { SiteFooter } from "./site-footer";
import { SiteGlass } from "./site-glass";
import { SiteNav } from "./site-nav";
import { SiteShell } from "./site-shell";
import "./reading.css";

/**
 * The new design's frame for the public reading pages: the legal pages,
 * /open-source-licenses, /guides, each guide and /about. The landing's glass,
 * top bar and footer around one white sheet, with the page's siblings as tabs
 * on the sheet's rim. The current design's twin is `PublicPage`; `getPublicDesign()`
 * in each `page.tsx` picks one, and both show the same words.
 *
 * Public and session-free, and a server component: only the bar, the glass and
 * the tabs hydrate.
 */
export const LEGAL_TABS: ReadingTab[] = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/cookies", label: "Cookies" },
  { href: "/open-source-licenses", label: "Open-source licenses" },
];

export const GUIDE_TABS: ReadingTab[] = [
  { href: "/guides", label: "All guides" },
  ...GUIDES.map((guide) => ({ href: `/guides/${guide.slug}`, label: guide.navLabel })),
];

export function ReadingPage({ current, title, longTitle, lede, aside, tabs, children }: {
  /** The address of the page, which marks its tab and its links in the bar and the footer. */
  current: string;
  title: string;
  /** A guide's title is a sentence: smaller, and as wide as the page. */
  longTitle?: boolean;
  lede?: string;
  aside?: ReactNode;
  tabs?: { label: string; items: ReadingTab[] };
  children: ReactNode;
}) {
  return <SiteShell className="read">
    <div className="read-glass" aria-hidden="true"><SiteGlass /></div>
    <SiteNav base="/" current={current} />
    <main className="wrap read-main">
      <header className="read-top">
        <div>
          <h1 className={longTitle ? "is-long" : undefined}>{keepTogether(title)}</h1>
          {lede && <p className="read-lede">{lede}</p>}
        </div>
        {aside}
      </header>
      <div className="read-frame">
        {tabs ? <ReadingTabs label={tabs.label} items={tabs.items} current={current} /> : <div className="read-rim" />}
        <div className="read-sheet">{children}</div>
      </div>
    </main>
    <SiteFooter base="/" />
  </SiteShell>;
}

/** Keeps a hyphenated word such as "take-home" on one line of a large title. */
export function keepTogether(text: string) {
  return text.split(/(\S+-\S+)/).map((part, index) => index % 2 ? <span key={index} className="whitespace-nowrap">{part}</span> : part);
}

/** The line that ends the guides and About, in the words `ArticlePage` uses. */
export function ReadingStart() {
  return <div className="read-start">
    <p>ShiftSentry is free. Add your jobs and your hour limit, and it does the counting.</p>
    <SignInLink href="/login?mode=signup" className="btn">Get started</SignInLink>
  </div>;
}
