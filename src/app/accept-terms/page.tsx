import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { AcceptanceForm } from "@/components/account/acceptance-form";
import { requireAccount } from "@/lib/auth";
import { hasCurrentLegalAcceptance } from "@/lib/legal-server";
import { legalDestination, LEGAL_VERSION } from "@/lib/legal";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata = { title: "Review Terms | ShiftSentry", description: "Review the agreement and eligibility requirements before using ShiftSentry.", robots: { index: false, follow: false }, alternates: { canonical: "/accept-terms" } };

export default async function AcceptTermsPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = legalDestination((await searchParams).next ?? null);
  const demo = !isSupabaseConfigured();
  let email: string | null = null;
  if (!demo) {
    const profile = await requireAccount();
    email = profile.email;
    if (profile.deletion_pending_at) redirect("/account?deletion=pending");
    if (profile.disabled_at) redirect("/account-disabled");
    if (await hasCurrentLegalAcceptance()) redirect(next);
  }
  return <main className="min-h-dvh bg-[var(--background)] px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-xl space-y-6"><Link href="/" className="inline-flex min-h-11 items-center"><Brand /></Link>
      <Card><CardHeader><h1 className="font-display text-3xl font-semibold tracking-tight">Before you continue</h1><p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">Please review the Terms and Privacy Policy. ShiftSentry is free, and your work records stay private.</p>{email && <p className="mt-2 break-words text-sm leading-6">You&apos;re signed in as <span className="font-semibold">{email}</span>.</p>}<p className="mt-1 text-xs tabular-nums text-[var(--muted-foreground)]">Agreement version {LEGAL_VERSION}</p></CardHeader>
        <CardContent>{demo && <p role="status" className="mb-4 text-sm text-[var(--muted-foreground)]">Preview only. Agreement recording requires a configured account service.</p>}<AcceptanceForm next={next} demo={demo} /></CardContent>
      </Card>
      <p className="text-sm leading-6 text-[var(--muted-foreground)]">You can decline and still <Link className="font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]" href="/account">export or delete your account</Link>.</p>
      <div className="flex flex-wrap gap-3"><Link href="/account" className={buttonVariants({ variant: "outline" })}>Account tools</Link>{!demo && <SignOutButton variant="ghost" />}</div>
    </div>
  </main>;
}
