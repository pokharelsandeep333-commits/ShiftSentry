import { KeyRound } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { ForgotPasswordBox } from "@/components/site/forgot-password-box";
import { MailPage } from "@/components/site/mail-page";
import { RESET_LINK_PROBLEMS } from "@/lib/password";
import { getPublicDesign } from "@/lib/public-design";
import { turnstileSiteKey } from "@/lib/turnstile";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata = { title: "Reset your password | ShiftSentry", robots: { index: false } };

export const dynamic = "force-dynamic";

/**
 * Step one of a password reset, linked from the sign-in box. Outside the `(app)`
 * group: it has to work signed out. `/auth/reset` sends people back here with
 * `?error=` when a link fails.
 */
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  const problem = typeof error === "string" ? RESET_LINK_PROBLEMS[error] : undefined;
  if (await getPublicDesign() === "new") return <MailPage><ForgotPasswordBox problem={problem} captchaSiteKey={turnstileSiteKey()} /></MailPage>;
  return <AuthCard icon={KeyRound} title="Reset your password" description="Enter the email you sign in with and we'll send you a link to choose a new password. If you sign in with Google or GitHub, you don't need a password.">
    <ForgotPasswordForm problem={problem} captchaSiteKey={turnstileSiteKey()} />
  </AuthCard>;
}
