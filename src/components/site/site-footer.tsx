import Link from "next/link";
import type { ReactNode } from "react";
import { SignInLink } from "@/components/welcome/sign-in-link";
import { SOCIAL_LINKS } from "@/components/welcome/welcome-footer";
import { LEGAL_CONTACT_EMAIL } from "@/lib/contact";
import { GUIDES } from "@/lib/guides";
import { Reveal } from "./reveal";
import { LandingLink, OpenApp, SignedIn } from "./site-account";
import { SiteBrand } from "./site-brand";
import { ThemeButton } from "./theme-button";

const SECTIONS = [["#how", "How it works"], ["#week", "Example week"], ["#pay", "Your pay"], ["#faq", "Questions"]] as const;

/**
 * The footer of the new public design, with every link the current one has.
 * `base="/"` off the landing, so the section links reach it.
 */
export function SiteFooter({ base = "" }: { base?: "" | "/" }) {
  return <footer className="foot welcome-page">
    <Reveal className="wrap" gap={60}>
      <div className="foot__a">
        <SiteBrand />
        <p>A work hours tracker for students and anyone with more than one job.</p>
        <ul className="social">
          {SOCIAL_LINKS.map(({ label, href, icon, external }) => <li key={href}><a href={href} aria-label={label} title={label} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{icon}</a></li>)}
        </ul>
      </div>
      <Column title="Product">
        {SECTIONS.map(([section, label]) => base ? <LandingLink key={section} section={section}>{label}</LandingLink> : <Link key={section} href={section} prefetch={false}>{label}</Link>)}
        <Link href="/about">About</Link>
      </Column>
      <Column title="Guides">
        {GUIDES.map((guide) => <Link key={guide.slug} href={`/guides/${guide.slug}`}>{guide.navLabel}</Link>)}
        <Link href="/guides">All guides</Link>
      </Column>
      <Column title="Account">
        <SignedIn visitor={<>
          <SignInLink href="/login">Sign in</SignInLink>
          <SignInLink href="/login?mode=signup">Get started</SignInLink>
        </>}>
          <OpenApp />
          <Link href="/settings">Settings</Link>
          <Link href="/account">Account and privacy</Link>
        </SignedIn>
      </Column>
      <Column title="Legal">
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Service</Link>
        <Link href="/cookies">Cookies and storage</Link>
        <Link href="/open-source-licenses">Open-source licenses</Link>
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>Contact</a>
      </Column>
      <div className="foot__e"><span>© 2026 ShiftSentry</span><ThemeButton /></div>
    </Reveal>
  </footer>;
}

/* The titles are labels, not headings: as headings they would sit beside the page's own in the outline. */
function Column({ title, children }: { title: string; children: ReactNode }) {
  return <nav aria-label={title} className="foot__c"><p>{title}</p>{children}</nav>;
}
