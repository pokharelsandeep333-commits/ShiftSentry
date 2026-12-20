import Link from "next/link";
import { MailCheck } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { legalLink } from "@/components/legal-page";
import { confirmEmailLink } from "@/app/actions/auth";
import { emailLinkCopy, readEmailLink } from "@/lib/email-link";

export const metadata = { title: "Confirm | ShiftSentry", robots: { index: false } };

export const dynamic = "force-dynamic";

/**
 * Where the Reset password and Confirm signup emails land
 * (`?token_hash=...&type=recovery|email`). Opening it verifies nothing: mail
 * scanners open every link before the reader does, and a one-time token spent
 * on that visit used to leave the reader with a dead link. The token is spent
 * only by the button below, a Server Action (a POST that a scanner does not
 * send). Nothing here submits it automatically, so don't add a script that
 * does: that would hand the token back to the scanners.
 *
 * Outside the `(app)` group: it has to work signed out, and for a brand-new
 * account that has not accepted the agreement yet. See `src/lib/email-link.ts`.
 */
export default async function ConfirmEmailLinkPage({ searchParams }: { searchParams: Promise<{ token_hash?: string | string[]; type?: string | string[] }> }) {
  const link = readEmailLink(await searchParams);
  if (!link) return <AuthCard icon={MailCheck} title="This link isn't complete" description="Part of the link is missing, often because the email app cut it short. Open the email again and tap the button in it, or ask for a new email.">
    <div className="grid gap-3">
      <Link href="/forgot-password" className={buttonVariants()}>Send a new reset link</Link>
      <Link href="/login" className={legalLink + " text-sm"}>Back to sign in</Link>
    </div>
  </AuthCard>;

  const copy = emailLinkCopy(link.type);
  return <AuthCard icon={MailCheck} title={copy.title} description={copy.description}>
    <form action={confirmEmailLink} className="grid gap-3">
      <input type="hidden" name="token_hash" value={link.tokenHash} />
      <input type="hidden" name="type" value={link.type} />
      <SubmitButton label={copy.button} pendingLabel={copy.pending} />
      <Link href="/login" className={legalLink + " text-sm"}>Back to sign in</Link>
    </form>
  </AuthCard>;
}
