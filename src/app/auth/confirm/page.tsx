import Link from "next/link";
import { KeyRound, MailCheck, Unlink } from "lucide-react";
import { AuthCard } from "@/components/password/auth-card";
import { MailSubmit } from "@/components/site/mail-actions";
import { MailBox } from "@/components/site/mail-box";
import { MailPage } from "@/components/site/mail-page";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { legalLink } from "@/components/legal-page";
import { confirmEmailLink } from "@/app/actions/auth";
import { emailLinkCopy, isRecovery, readEmailLink } from "@/lib/email-link";
import { getPublicDesign } from "@/lib/public-design";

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
const INCOMPLETE = {
  title: "This link isn't complete",
  text: "Part of the link is missing, often because the email app cut it short. Open the email again and tap the button in it, or ask for a new email.",
  button: "Send a new reset link",
};

export default async function ConfirmEmailLinkPage({ searchParams }: { searchParams: Promise<{ token_hash?: string | string[]; type?: string | string[] }> }) {
  const link = readEmailLink(await searchParams);
  const isNew = await getPublicDesign() === "new";
  if (!link && isNew) return <MailPage>
    <MailBox icon={Unlink} title={INCOMPLETE.title} problem>
      <p>{INCOMPLETE.text}</p>
      <Link href="/forgot-password" className="btn">{INCOMPLETE.button}</Link>
    </MailBox>
  </MailPage>;
  if (!link) return <AuthCard icon={MailCheck} title={INCOMPLETE.title} description={INCOMPLETE.text}>
    <div className="grid gap-3">
      <Link href="/forgot-password" className={buttonVariants()}>{INCOMPLETE.button}</Link>
      <Link href="/login" className={legalLink + " text-sm"}>Back to sign in</Link>
    </div>
  </AuthCard>;

  const copy = emailLinkCopy(link.type);
  const reset = isRecovery(link);
  if (isNew) return <MailPage>
    <MailBox icon={reset ? KeyRound : MailCheck} title={copy.title} steps={{ journey: reset ? "reset" : "signup", at: 1 }}>
      <p>{copy.description}</p>
      <form action={confirmEmailLink}>
        <input type="hidden" name="token_hash" value={link.tokenHash} />
        <input type="hidden" name="type" value={link.type} />
        <MailSubmit label={copy.button} pendingLabel={copy.pending} />
      </form>
    </MailBox>
  </MailPage>;
  return <AuthCard icon={MailCheck} title={copy.title} description={copy.description}>
    <form action={confirmEmailLink} className="grid gap-3">
      <input type="hidden" name="token_hash" value={link.tokenHash} />
      <input type="hidden" name="type" value={link.type} />
      <SubmitButton label={copy.button} pendingLabel={copy.pending} />
      <Link href="/login" className={legalLink + " text-sm"}>Back to sign in</Link>
    </form>
  </AuthCard>;
}
