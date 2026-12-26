import { KeyRound } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { ForgotPasswordBox } from "@/components/site/forgot-password-box";
import { MailPage } from "@/components/site/mail-page";
import { RESET_LINK_PROBLEMS } from "@/lib/password";
import { getPublicDesign } from "@/lib/public-design";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { turnstileSiteKey } from "@/lib/turnstile";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata = { title: "Reset your password | ShiftSentry", robots: { index: false } };

export const dynamic = "force-dynamic";

/** The way out: the sign-in page, or the app for someone who is already signed in. */
async function wayBack() {
  const signedOut = { href: "/login", label: "Back to sign in" };
  if (!isSupabaseConfigured()) return signedOut;
  const { data, error } = await (await createServerSupabaseClient()).auth.getClaims();
  return error || !data?.claims ? signedOut : { href: "/", label: "Back to ShiftSentry" };
}

/**
 * Step one of a password reset, linked from the sign-in box. Outside the `(app)`
 * group: it has to work signed out. `/auth/reset` sends people back here with
 * `?error=` when a link fails.
 */
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const problem = typeof error === "string" ? RESET_LINK_PROBLEMS[error] : undefined;
  const [design, back] = await Promise.all([getPublicDesign(), wayBack()]);
  if (design === "new") return <MailPage back={back}><ForgotPasswordBox problem={problem} captchaSiteKey={turnstileSiteKey()} /></MailPage>;
  return <AuthCard icon={KeyRound} title="Reset your password" description="Enter the email you sign in with and we'll send you a link to choose a new password. If you sign in with Google or GitHub, you don't need a password.">
    <ForgotPasswordForm back={back} problem={problem} captchaSiteKey={turnstileSiteKey()} />
  </AuthCard>;
}
