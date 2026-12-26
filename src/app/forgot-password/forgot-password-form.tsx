"use client";

import Link from "next/link";
import { Button, PendingLabel } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { legalLink } from "@/components/legal-page";
import { useResetRequest } from "@/components/password/use-reset-request";

/** The reset request in the current design. What it does is `useResetRequest`, shared with the new design's box. */
export function ForgotPasswordForm({ back, problem, captchaSiteKey }: { back: { href: string; label: string }; problem?: string; captchaSiteKey?: string }) {
  const { email, setEmail, sentTo, tryAnother, message, busy, submit, captchaSlot } = useResetRequest({ problem, captchaSiteKey });

  if (sentTo) return <div className="grid gap-4">
    <p role="status" className="rounded-2xl border border-[color-mix(in_srgb,var(--primary)_20%,var(--border))] bg-[var(--primary-soft)] p-3 text-sm leading-6">
      If an account uses <b className="break-all">{sentTo}</b>, a reset link is on its way. Open it within the hour. Check your spam folder if it doesn&apos;t arrive.
    </p>
    <p className="text-sm text-[var(--muted-foreground)]">Wrong address? <button type="button" className={legalLink} onClick={tryAnother}>Try another</button></p>
    <Link href={back.href} className={legalLink + " text-sm"}>{back.label}</Link>
  </div>;

  return <form onSubmit={submit} className="grid gap-4" aria-busy={busy}>
    <div><label className="mb-2 block text-sm font-semibold" htmlFor="reset-email">Email</label><Input id="reset-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
    {captchaSlot}
    {message && <p role="alert" className="text-sm leading-6 text-[var(--danger)]">{message}</p>}
    <Button disabled={busy}><PendingLabel pending={busy} label="Email me a reset link" pendingLabel="Sending" /></Button>
    <p className="text-sm text-[var(--muted-foreground)]">Remembered it? <Link href={back.href} className={legalLink}>{back.label}</Link></p>
  </form>;
}
