import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { AcceptanceForm } from "@/components/account/acceptance-form";
import { legalLink } from "@/components/legal-page";
import { SetupFrame } from "@/components/setup/frame";
import { SetupStage } from "@/components/setup/stage";
import { requireAccount } from "@/lib/auth";
import { hasCurrentLegalAcceptance } from "@/lib/legal-server";
import { legalDestination, LEGAL_VERSION } from "@/lib/legal";
import { weekDaysFrom } from "@/lib/setup";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata = { title: "Review Terms | ShiftSentry", description: "Review the agreement and eligibility requirements before using ShiftSentry.", robots: { index: false, follow: false }, alternates: { canonical: "/accept-terms" } };

/** A made-up week beside the agreement, until there is a real one to show. `at` counts from the week's first day. */
const EXAMPLE_SHIFTS = [{ at: 1, from: 540, to: 780 }, { at: 3, from: 540, to: 780 }, { at: 4, from: 780, to: 1080 }];
const EXAMPLE = { pose: "terms" as const, title: "An example week", job: { name: "Campus desk", color: "#6d5ce7" }, pay: { hourlyRateCents: 1600, taxRateBasisPoints: 1000, deductions: [] }, plan: { parts: [240, 240, 300], usedMinutes: 780, netCents: 18_720 }, limitMinutes: 1200 };

export default async function AcceptTermsPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = legalDestination((await searchParams).next ?? null);
  const demo = !isSupabaseConfigured();
  let email: string | null = null;
  let timeZone = "America/Chicago";
  let weekStartsOn = 0;
  let isNew = demo;
  if (!demo) {
    const profile = await requireAccount();
    email = profile.email;
    if (profile.deletion_pending_at) redirect("/account?deletion=pending");
    if (profile.disabled_at) redirect("/account-disabled");
    if (await hasCurrentLegalAcceptance()) redirect(next);
    timeZone = profile.time_zone;
    weekStartsOn = profile.week_starts_on;
    const { count, error } = await (await createServerSupabaseClient()).from("jobs").select("id", { count: "exact", head: true }).eq("user_id", profile.id);
    isNew = !error && count === 0;
  }
  // A new account reads on into its setup, so this screen is the first of it.
  const now = new Date();
  const week = weekDaysFrom(now, timeZone, weekStartsOn);
  return <SetupFrame stage={<SetupStage {...EXAMPLE} week={week} today={formatInTimeZone(now, timeZone, "yyyy-MM-dd")} blocks={EXAMPLE_SHIFTS.map(({ at, ...hours }) => ({ day: week[at], over: false, ...hours }))} />}>
    <div className="my-auto max-w-[32.5rem] py-3">
      <h1 className="font-display text-[clamp(1.75rem,3vw,2.375rem)] font-semibold leading-[1.08] tracking-[-0.035em] text-balance">{isNew ? "Welcome to ShiftSentry" : "Before you continue"}</h1>
      <p className="mt-2 text-[15px] leading-6 text-[var(--muted-strong)]">{isNew ? "Know your hours and your pay before the week starts. It's free, and your work records stay private." : "Please review the Terms and Privacy Policy. ShiftSentry is free, and your work records stay private."}</p>
      {demo && <p role="status" className="mt-3 text-sm text-[var(--muted-strong)]">Preview only. Agreement recording requires a configured account service.</p>}
      <div className="mt-4"><AcceptanceForm next={next} demo={demo} /></div>
      <div className="mt-4 space-y-1 text-[13px] leading-5 text-[var(--muted-strong)]">
        {email && <p className="break-words">You&apos;re signed in as <span className="font-semibold text-[var(--foreground)]">{email}</span>.</p>}
        <p>You can decline and still <Link className={legalLink} href="/account">export or delete your account</Link>. <span className="whitespace-nowrap tabular-nums">Agreement version {LEGAL_VERSION}.</span></p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2"><Link href="/account" className={cn(buttonVariants({ variant: "outline" }), "border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))] text-[var(--primary-ink)] shadow-none hover:border-[var(--primary)]")}>Account tools</Link>{!demo && <SignOutButton className="border-[color-mix(in_srgb,var(--danger)_35%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_9%,var(--card))] text-[var(--danger-ink)] shadow-none hover:border-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_14%,var(--card))]" />}</div>
    </div>
  </SetupFrame>;
}
