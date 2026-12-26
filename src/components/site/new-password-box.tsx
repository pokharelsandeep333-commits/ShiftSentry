"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Check, KeyRound } from "lucide-react";
import { useNewPassword } from "@/components/password/use-new-password";
import { PendingLabel } from "@/components/ui/button";
import { PASSWORD_CHECKS } from "@/lib/password";
import { MailBox } from "./mail-box";

/** The form on `/reset-password` in the new design. Changing the password is `useNewPassword`, shared with the current one. */
export function NewPasswordBox({ email }: { email?: string }) {
  const { password, setPassword, confirm, setConfirm, message, busy, done, submit } = useNewPassword();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (done) title.current?.focus(); }, [done]);

  if (done) return <MailBox key="done" icon={Check} title="Password changed" steps={{ journey: "reset", at: 3 }} titleRef={title}>
    <p role="status">Your password is changed, and any other devices signed in to your account have been signed out.</p>
    <Link href="/" className="btn">Continue to ShiftSentry</Link>
  </MailBox>;

  return <MailBox key="choose" icon={KeyRound} title="Choose a new password" steps={{ journey: "reset", at: 2 }}>
    <p>This replaces the old password{email ? <> of <b>{email}</b></> : null}. You&apos;ll stay signed in here.</p>
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <div>
        <label htmlFor="new-password">New password</label>
        <input id="new-password" className="mail-input" type="password" autoComplete="new-password" required maxLength={72} aria-describedby="new-password-rule" value={password} onChange={(event) => setPassword(event.target.value)} />
        <ul id="new-password-rule" className="mail-rule">{PASSWORD_CHECKS.map(({ label, test }) => <li key={label} data-met={test.test(password) || undefined}><i aria-hidden="true"><Check /></i>{label}</li>)}</ul>
      </div>
      <div>
        <label htmlFor="confirm-password">Type it again</label>
        <input id="confirm-password" className="mail-input" type="password" autoComplete="new-password" required maxLength={72} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      </div>
      {message && <p role="alert" className="mail-error">{message}</p>}
      <button type="submit" className="btn" disabled={busy}><PendingLabel pending={busy} label="Save new password" pendingLabel="Saving" /></button>
    </form>
  </MailBox>;
}
