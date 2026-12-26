"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound, Mail, Send, TriangleAlert } from "lucide-react";
import { useResetRequest } from "@/components/password/use-reset-request";
import { PendingLabel } from "@/components/ui/button";
import { MailBox } from "./mail-box";

/** `/forgot-password` in the new design. The request itself is `useResetRequest`, shared with the current one. */
export function ForgotPasswordBox({ problem, captchaSiteKey }: { problem?: string; captchaSiteKey?: string }) {
  const { email, setEmail, sentTo, tryAnother, message, busy, submit, captchaSlot } = useResetRequest({ problem, captchaSiteKey });
  const [typo, setTypo] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // The button that was pressed is gone once the email is on its way, so the
  // new title takes the focus and a screen reader reads on from there.
  useEffect(() => { if (sentTo) title.current?.focus(); }, [sentTo]);

  function send(event: FormEvent) {
    const wrong = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    setTypo(wrong);
    if (!wrong) return void submit(event);
    event.preventDefault();
    field.current?.focus();
  }

  if (sentTo) return <MailBox key="sent" icon={Send} title="Check your email" steps={{ journey: "reset", at: 1 }} titleRef={title}>
    <p>If an account uses this address, a reset link is on its way.</p>
    <div className="mail-to"><Mail aria-hidden="true" /><span className="min-w-0">{sentTo}</span></div>
    <p>Open it within the hour. Check your spam folder if it doesn&apos;t arrive.</p>
    <p className="mail-small">Wrong address? <button type="button" className="mail-link" onClick={tryAnother}>Try another</button></p>
  </MailBox>;

  return <MailBox key="ask" icon={KeyRound} title="Reset your password" steps={{ journey: "reset", at: 0 }}>
    {message && <div role="alert" className="mail-note"><TriangleAlert aria-hidden="true" /><p>{message}</p></div>}
    <p>Enter the email you sign in with and we&apos;ll send you a link to choose a new password. If you sign in with Google or GitHub, you don&apos;t need a password.</p>
    <form onSubmit={send} noValidate aria-busy={busy}>
      <div>
        <label htmlFor="reset-email">Email</label>
        <input ref={field} id="reset-email" className="mail-input" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} onChange={(event) => { setEmail(event.target.value); setTypo(false); }} aria-invalid={typo || undefined} aria-describedby={typo ? "reset-email-problem" : undefined} />
      </div>
      {typo && <p id="reset-email-problem" role="alert" className="mail-error">Enter an email address, like you@example.com.</p>}
      {captchaSlot}
      <button type="submit" className="btn" disabled={busy}><PendingLabel pending={busy} label="Email me a reset link" pendingLabel="Sending" /></button>
    </form>
  </MailBox>;
}
