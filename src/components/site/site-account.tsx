"use client";

import { Suspense, createContext, use, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { cn } from "@/lib/utils";
import type { SiteAccount } from "@/lib/site-account";

const Account = createContext<SiteAccount | null>(null);

/**
 * Who has the page open (`getSiteAccount`), for the few places of the new public
 * design that differ once someone is signed in: no page offers them Sign in or
 * Get started. Null, and so a visitor, wherever nothing is provided.
 */
export function SiteAccountProvider({ account, children }: { account: SiteAccount | null; children: ReactNode }) {
  return <Account value={account}>{children}</Account>;
}

/** `children` for someone signed in, `visitor` for everyone else. */
export function SignedIn({ visitor, children }: { visitor: ReactNode; children: ReactNode }) {
  return use(Account) ? children : visitor;
}

/** Back into the app, in the place of Get started. `data-leaves`: on the landing a link to `/` glides to the top. */
export function OpenApp({ className, children = "Open app" }: { className?: string; children?: ReactNode }) {
  return <Link href="/" data-leaves="" className={className}>{children}</Link>;
}

/** The account at the end of the top bar: the photo or the initials, with the app's own menu. */
export function SiteAccountMenu({ className }: { className?: string }) {
  const account = use(Account);
  if (!account) return null;
  return <div className={cn("nav__me", className)}>
    {/* An empty circle until the name is known: the email's first letter would turn into initials. */}
    <Suspense fallback={<span aria-hidden="true" className="nav__face" />}><Face account={account} /></Suspense>
  </div>;
}

function Face({ account: { email, face } }: { account: SiteAccount }) {
  const { name, photo } = use(face);
  return <AccountMenu outside email={email} name={name} photo={photo} />;
}

/**
 * A link to a section of the landing from another page. `/` is the landing only
 * for a visitor; someone signed in gets their dashboard there.
 */
export function LandingLink({ section, ...props }: { section: `#${string}` } & Omit<ComponentProps<typeof Link>, "href" | "prefetch">) {
  return <Link {...props} href={`${use(Account) ? "/welcome" : "/"}${section}`} prefetch={false} />;
}
