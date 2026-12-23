import Link from "next/link";
import { KeyRound } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { buttonVariants } from "@/components/ui/button";
import { legalLink } from "@/components/legal-page";
import { hasFreshRecovery } from "@/lib/password";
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
  if (state === "recovery") return <AuthCard icon={KeyRound} title="Choose a new password" description={<>This replaces the old password{email ? <> of <span className="wrap-anywhere font-semibold text-[var(--foreground)]">{email}</span></> : null}. You&apos;ll stay signed in here.</>}>
    <ResetPasswordForm />
  </AuthCard>;

  return <AuthCard icon={KeyRound} title="This reset link has ended" description={state === "signed-in"
    ? "Choosing a new password here only works right after opening a reset link. While you're signed in, you can change it in Settings."
    : "Reset links work once, for a short time. Ask for a new one."}>
    <div className="grid gap-3">
      {state === "signed-in"
        ? <Link href="/settings#password" className={buttonVariants()}>Change it in Settings</Link>
        : <Link href="/forgot-password" className={buttonVariants()}>Send a new link</Link>}
      <Link href={state === "signed-in" ? "/" : "/login"} className={legalLink + " text-sm"}>{state === "signed-in" ? "Back to ShiftSentry" : "Back to sign in"}</Link>
    </div>
  </AuthCard>;
}
