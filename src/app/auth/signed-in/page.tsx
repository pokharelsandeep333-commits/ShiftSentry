import Link from "next/link";
import { redirect } from "next/navigation";
import { UserRoundCheck } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { SignOutButton } from "@/components/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { requireAccount } from "@/lib/auth";
import { legalDestination } from "@/lib/legal";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata = { title: "Signed in | ShiftSentry", robots: { index: false } };

export const dynamic = "force-dynamic";

/**
 * After the button on `/auth/confirm`, for an account that has accepted the
 * agreement: says which account the emailed link signed in, before anything is
 * typed into it. A new account reads the same on `/accept-terms`.
 */
export default async function SignedInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const { next } = await searchParams;
  const { email } = await requireAccount();
  return <AuthCard icon={UserRoundCheck} title="You're signed in" description={<>This link signed you in as <span className="wrap-anywhere font-semibold text-[var(--foreground)]">{email}</span>. If that isn&apos;t your account, sign out.</>}>
    <div className="flex flex-wrap gap-3">
      <Link href={legalDestination(typeof next === "string" ? next : null)} className={buttonVariants()}>Continue</Link>
      <SignOutButton variant="outline" />
    </div>
  </AuthCard>;
}
