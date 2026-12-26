"use client";

import Link from "next/link";
import { Button, PendingLabel, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PASSWORD_PATTERN, PASSWORD_RULE } from "@/lib/password";
import { useNewPassword } from "@/components/password/use-new-password";

/** The new password form in the current design. What it does is `useNewPassword`, shared with the new design's box. */
export function ResetPasswordForm() {
  const { password, setPassword, confirm, setConfirm, message, busy, done, submit } = useNewPassword();

  if (done) return <div className="grid gap-4">
    <p role="status" className="rounded-2xl border border-[color-mix(in_srgb,var(--success)_25%,var(--border))] bg-[color-mix(in_srgb,var(--success)_10%,var(--card))] p-3 text-sm leading-6">Your password is changed, and any other devices signed in to your account have been signed out.</p>
    <Link href="/" className={buttonVariants()}>Continue to ShiftSentry</Link>
  </div>;

  return <form onSubmit={submit} className="grid gap-4" aria-busy={busy}>
    <div>
      <label className="mb-2 block text-sm font-semibold" htmlFor="new-password">New password</label>
      <Input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} pattern={PASSWORD_PATTERN} title={PASSWORD_RULE} aria-describedby="new-password-rule" value={password} onChange={(event) => setPassword(event.target.value)} />
      <p id="new-password-rule" className="pt-2 text-xs leading-5 text-[var(--muted-foreground)]">{PASSWORD_RULE}</p>
    </div>
    <div>
      <label className="mb-2 block text-sm font-semibold" htmlFor="confirm-password">Type it again</label>
      <Input id="confirm-password" type="password" autoComplete="new-password" required maxLength={72} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
    </div>
    {message && <p role="alert" className="text-sm leading-6 text-[var(--danger)]">{message}</p>}
    <Button disabled={busy}><PendingLabel pending={busy} label="Save new password" pendingLabel="Saving" /></Button>
  </form>;
}
