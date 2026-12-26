import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

/* The root layout's canonical and Open Graph tags point at `/`; a missing page must not claim to be the home page. */
export const metadata: Metadata = { title: "Page not found | ShiftSentry", description: "This ShiftSentry page could not be found.", robots: { index: false, follow: false }, alternates: { canonical: null }, openGraph: null, twitter: null };

/**
 * One way on, right for everyone: `/` is the Overview when you are signed in and
 * the landing page, with its Sign in, when you are not. No session check here,
 * because every page carries this one along as its fallback.
 */
export default function NotFound() {
  return <main className="grid min-h-dvh place-items-center bg-[var(--background)] px-4 py-12"><div className="max-w-lg space-y-6"><Brand /><p className="font-display text-6xl font-semibold text-[var(--primary)]">404</p><h1 className="font-display text-3xl font-semibold">This page isn&apos;t here</h1><p className="text-sm leading-6 text-[var(--muted-foreground)]">The link may be out of date, or the page has moved.</p><Link href="/" className={buttonVariants()}>Go to ShiftSentry</Link></div></main>;
}
