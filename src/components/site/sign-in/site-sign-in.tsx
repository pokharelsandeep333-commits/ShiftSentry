import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SignInPanel } from "@/app/login/sign-in-panel";
import { Brand } from "@/components/brand";
import { SiteGlass } from "../site-glass";
import { SiteShell } from "../site-shell";
import { SignInStage } from "./sign-in-stage";
import "./sign-in.css";

const toHome = ["to-home"];
const FOOT_LINKS = [["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"], ["/cookies", "Cookies and storage"]] as const;

/**
 * Sign in, in the new public design: the current page's own box and words, on
 * the striped glass, with a watch dial around the circle. Everything the box
 * does is `SignInPanel` and `LoginForm`, the same as on the current page;
 * `compact` only lays Create account out so its box is as tall as Sign in's.
 * How the button on the landing opens into the box is told in /login's page.
 */
export function SiteSignIn({ captchaSiteKey }: { captchaSiteKey?: string }) {
  return <SiteShell className="site-sign-in welcome-page relative flex min-h-dvh flex-col overflow-x-clip">
    <SiteGlass light="middle" className="is-fixed" />
    <header className="relative z-10 mx-auto flex w-full max-w-[calc(var(--wrap)+5rem)] items-center justify-between gap-4 px-4 pt-4 sm:px-8 sm:pt-6 lg:absolute lg:inset-x-0 lg:top-0 lg:px-10 short:sm:pt-4">
      <Link href="/" transitionTypes={toHome} aria-label="ShiftSentry home" className="rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)]">
        <Brand size="compact" markClassName="size-9 rounded-xl" className="gap-2.5 text-[1.0625rem]" />
      </Link>
      <Link href="/" transitionTypes={toHome} className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--primary-soft)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:h-9"><ArrowLeft className="size-4" />Back to home</Link>
    </header>
    <SignInStage>
      <Suspense><SignInPanel captchaSiteKey={captchaSiteKey} compact /></Suspense>
    </SignInStage>
    <footer className="relative flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 pb-5 text-xs text-[var(--muted-foreground)] short:pb-3">
      {FOOT_LINKS.map(([href, label]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center font-semibold transition-colors hover:text-[var(--foreground)] sm:min-h-0">{label}</Link>)}
      <span>© 2026 ShiftSentry</span>
    </footer>
  </SiteShell>;
}
