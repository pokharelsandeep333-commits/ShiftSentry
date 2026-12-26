"use client";

import { useEffect, useRef } from "react";
import { Mail, MailCheck } from "lucide-react";
import { MailBox } from "../mail-box";
import "../mail.css";

/**
 * What the new sign-in's box turns into once an account is created: which inbox
 * to open, in the look of the page that email leads to (`/auth/confirm`).
 * `onSignIn` turns the box back to Sign in, for a link opened somewhere else.
 */
export function CheckEmailBox({ email, onSignIn }: { email: string; onSignIn: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone, so the new title takes the focus.
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);

  return <MailBox icon={MailCheck} title="Check your email" steps={{ journey: "signup", at: 1 }} titleRef={title}>
    <p>We sent a link to</p>
    <div className="mail-to"><Mail aria-hidden="true" /><span className="min-w-0">{email}</span></div>
    <p>Open it to confirm your account. Nothing there yet? Check your spam folder.</p>
    <p className="mail-small">Already confirmed? <button type="button" className="mail-link" onClick={onSignIn}>Sign in</button></p>
  </MailBox>;
}
