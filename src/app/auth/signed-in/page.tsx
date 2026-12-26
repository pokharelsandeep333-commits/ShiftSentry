import Link from "next/link";
import { redirect } from "next/navigation";
import { UserRoundCheck } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { MailSignOut } from "@/components/site/mail-actions";
import { MailBox } from "@/components/site/mail-box";
import { MailPage } from "@/components/site/mail-page";
import { SignOutButton } from "@/components/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { requireAccount } from "@/lib/auth";
import { legalDestination } from "@/lib/legal";
import { getPublicDesign } from "@/lib/public-design";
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
  const onward = legalDestination(typeof next === "string" ? next : null);
  if (await getPublicDesign() === "new") return <MailPage back={null}>
    <MailBox icon={UserRoundCheck} title="You're signed in" steps={{ journey: "signup", at: 3 }}>
      <p>This link signed you in as <b>{email}</b>. If that isn&apos;t your account, sign out.</p>
      <div className="mail-two"><Link href={onward} className="btn">Continue</Link><MailSignOut /></div>
    </MailBox>
  </MailPage>;
  return <AuthCard icon={UserRoundCheck} title="You're signed in" description={<>This link signed you in as <span className="wrap-anywhere font-semibold text-[var(--foreground)]">{email}</span>. If that isn&apos;t your account, sign out.</>}>
    <div className="flex flex-wrap gap-3">
      <Link href={onward} className={buttonVariants()}>Continue</Link>
      <SignOutButton />
    </div>
  </AuthCard>;
}
