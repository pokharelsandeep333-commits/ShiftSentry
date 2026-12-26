import Link from "next/link";
import { KeyRound, TimerOff } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { MailBox } from "@/components/site/mail-box";
import { MailPage } from "@/components/site/mail-page";
import { NewPasswordBox } from "@/components/site/new-password-box";
import { buttonVariants } from "@/components/ui/button";
import { legalLink } from "@/components/legal-page";
import { hasFreshRecovery } from "@/lib/password";
import { getPublicDesign } from "@/lib/public-design";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Choose a new password | ShiftSentry", robots: { index: false } };

export const dynamic = "force-dynamic";

async function recoveryState(): Promise<{ state: "recovery" | "signed-in" | "none"; email?: string }> {
  if (!isSupabaseConfigured()) return { state: "none" };
  const { data, error } = await (await createServerSupabaseClient()).auth.getClaims();
  if (error || !data?.claims) return { state: "none" };
  return { state: hasFreshRecovery(data.claims) ? "recovery" : "signed-in", email: data.claims.email };
}

const ENDED = {
  title: "This reset link has ended",
  "signed-in": { text: "Choosing a new password here only works right after opening a reset link. While you're signed in, you can change it in Settings.", next: { href: "/settings#password", label: "Change it in Settings" }, back: { href: "/", label: "Back to ShiftSentry" } },
  none: { text: "Reset links work once, for a short time. Ask for a new one.", next: { href: "/forgot-password", label: "Send a new link" }, back: { href: "/login", label: "Back to sign in" } },
};

/**
 * Step two of a password reset: `/auth/reset` lands here once the email's link
 * has signed the reader in. The form shows only for a session that came from a
 * reset link in the last 15 minutes (`hasFreshRecovery`, read from the verified
 * JWT); anyone else gets a way to ask for a new link, or to Settings if they are
 * signed in normally. Outside the `(app)` group, like `/account`: changing a
 * password is an account right and must not wait on the agreement.
 */
export default async function ResetPasswordPage() {
  const { state, email } = await recoveryState();
  const isNew = await getPublicDesign() === "new";
  if (state === "recovery" && isNew) return <MailPage back={null}><NewPasswordBox email={email} /></MailPage>;
  if (state === "recovery") return <AuthCard icon={KeyRound} title="Choose a new password" description={<>This replaces the old password{email ? <> of <span className="wrap-anywhere font-semibold text-[var(--foreground)]">{email}</span></> : null}. You&apos;ll stay signed in here.</>}>
    <ResetPasswordForm />
  </AuthCard>;

  const { text, next, back } = ENDED[state];
  if (isNew) return <MailPage back={back}>
    <MailBox icon={TimerOff} title={ENDED.title} problem>
      <p>{text}</p>
      <Link href={next.href} className="btn">{next.label}</Link>
    </MailBox>
  </MailPage>;
  return <AuthCard icon={KeyRound} title={ENDED.title} description={text}>
    <div className="grid gap-3">
      <Link href={next.href} className={buttonVariants()}>{next.label}</Link>
      <Link href={back.href} className={legalLink + " text-sm"}>{back.label}</Link>
    </div>
  </AuthCard>;
}
