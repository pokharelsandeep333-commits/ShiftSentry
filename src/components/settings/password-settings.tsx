"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, PendingLabel } from "@/components/ui/button";
import { FormError } from "@/components/ui/field-error";
import { CardField } from "@/components/settings/setting-row";
import { PASSWORD_CHECKS, PASSWORD_PATTERN, PASSWORD_RULE, newPasswordProblem, passwordUpdateMessage } from "@/lib/password";
import { CAPTCHA_FAILED, isCaptchaRefusal } from "@/lib/turnstile";
import { CaptchaError, useCaptcha } from "@/components/password/use-captcha";
import { cn } from "@/lib/utils";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";

/**
 * Change password, for accounts that sign in with one (`hasPasswordSignIn`).
 * Unlike the rest of Settings this has a button: it's an action, not a
 * preference. Everything runs in the browser against Supabase, so no password
 * reaches this app's server:
 *
 * 1. the current password is checked by signing in with it (Supabase only
 *    checks `current_password` itself when the project turns that on), which
 *    also gives a fresh session for Supabase's "secure password change";
 * 2. `updateUser` sets the new one;
 * 3. every other session is signed out.
 *
 * Step 1 is a password sign-in, which Supabase's CAPTCHA protection covers, so
 * it carries a Turnstile token when a site key is set.
 */
export function PasswordSettings({ email, hasPassword, captchaSiteKey }: { email: string; hasPassword: boolean; captchaSiteKey?: string }) {
  const [fields, setFields] = useState({ current: "", next: "", confirm: "" });
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha(hasPassword ? captchaSiteKey : undefined, "password-change");

  if (!hasPassword) return <p className="text-sm leading-6 text-[var(--muted-foreground)]">You sign in with Google or GitHub, so there&apos;s no ShiftSentry password to change. Your provider&apos;s own settings control that sign-in.</p>;

  function change(field: keyof typeof fields, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setSaved(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = newPasswordProblem(fields.next, fields.confirm);
    if (problem) { setMessage(problem); return; }
    if (fields.next === fields.current) { setMessage("Choose a password that's different from your current one."); return; }
    setBusy(true);
    setMessage("");
    setSaved(false);
    try {
      const supabase = createClient();
      const captchaToken = await captcha.token();
      const check = await supabase.auth.signInWithPassword({ email, password: fields.current, options: { captchaToken } });
      if (check.error) {
        setMessage(check.error.code === "invalid_credentials" ? "Your current password isn't right." : isCaptchaRefusal(check.error) ? CAPTCHA_FAILED : passwordUpdateMessage(check.error) ?? "");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: fields.next, current_password: fields.current });
      if (error) { setMessage(passwordUpdateMessage(error) ?? ""); return; }
      await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
      setFields({ current: "", next: "", confirm: "" });
      setSaved(true);
    } catch (error) {
      setMessage(error instanceof CaptchaError ? CAPTCHA_FAILED : "Couldn't change your password. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  const checks = [...PASSWORD_CHECKS.map(({ label, test }) => ({ label, met: test.test(fields.next) })), { label: "Both match", met: fields.next !== "" && fields.next === fields.confirm }];

  return <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" aria-busy={busy}>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <CardField label="Current password" labelFor="settings-current-password" hint={<>Forgot it? <Link href="/forgot-password" className={linkClass}>Reset it by email</Link>.</>}>
        <input id="settings-current-password" type="password" autoComplete="current-password" required maxLength={72} value={fields.current} onChange={(event) => change("current", event.target.value)} className="field-control" />
      </CardField>
      <CardField label="New password" labelFor="settings-new-password">
        <input id="settings-new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} pattern={PASSWORD_PATTERN} title={PASSWORD_RULE} aria-describedby="settings-new-password-checks" value={fields.next} onChange={(event) => change("next", event.target.value)} className="field-control" />
      </CardField>
      <CardField label="Type it again" labelFor="settings-confirm-password">
        <input id="settings-confirm-password" type="password" autoComplete="new-password" required maxLength={72} value={fields.confirm} onChange={(event) => change("confirm", event.target.value)} className="field-control" />
      </CardField>
    </div>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 sm:pt-7">
      <div className="rounded-2xl bg-[var(--surface-subtle)] px-4.5 py-4">
        <p className="text-sm font-semibold">A strong password</p>
        <ul id="settings-new-password-checks" className="mt-2.5 grid gap-2 text-sm">
          {checks.map(({ label, met }) => <li key={label} className={cn("flex items-center gap-2.5 transition-colors", met ? "text-[var(--foreground)]" : "text-[var(--muted-strong)]")}>
            <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-full transition-colors duration-200", met ? "bg-[var(--success)] text-[var(--card)]" : "bg-[color-mix(in_srgb,var(--foreground)_10%,transparent)] text-transparent")}><Check className="size-3" strokeWidth={3.5} /></span>
            {label}{met && <span className="sr-only">, done</span>}
          </li>)}
        </ul>
      </div>
      {captcha.slot}
      <FormError message={message} />
      {saved && <p role="status" className="text-sm font-medium text-[var(--success-ink)]">Password changed. Other devices signed in to your account were signed out.</p>}
      <Button disabled={busy} className="h-11 sm:h-10 sm:justify-self-start"><PendingLabel pending={busy} label="Change password" pendingLabel="Changing" /></Button>
    </div>
  </form>;
}
