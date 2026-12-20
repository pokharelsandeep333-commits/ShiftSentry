"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button, PendingLabel } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resetRequestMessage } from "@/lib/password";
import { legalLink } from "@/components/legal-page";

/**
 * Asks Supabase to email a reset link. Called from the browser, as sign-in is,
 * so the PKCE code verifier lands in this browser's cookies for `/auth/reset`.
 * The reply is the same whether or not an account uses the address (Supabase
 * does not say either), so the page never reveals who has an account.
 */
export function ForgotPasswordForm({ problem }: { problem?: string }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState(problem ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const address = email.trim();
      const { error } = await createClient().auth.resetPasswordForEmail(address, { redirectTo: `${location.origin}/auth/reset` });
      if (error) setMessage(resetRequestMessage(error) ?? "");
      else setSentTo(address);
    } catch {
      setMessage("Couldn't send the reset email. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) return <div className="grid gap-4">
    <p role="status" className="rounded-2xl border border-[color-mix(in_srgb,var(--primary)_20%,var(--border))] bg-[var(--primary-soft)] p-3 text-sm leading-6">
      If an account uses <b className="break-all">{sentTo}</b>, a reset link is on its way. Open it on this device, within the hour. Check your spam folder if it doesn&apos;t arrive.
    </p>
    <p className="text-sm text-[var(--muted-foreground)]">Wrong address? <button type="button" className={legalLink} onClick={() => setSentTo(null)}>Try another</button></p>
    <Link href="/login" className={legalLink + " text-sm"}>Back to sign in</Link>
  </div>;

  return <form onSubmit={submit} className="grid gap-4" aria-busy={busy}>
    <div><label className="mb-2 block text-sm font-semibold" htmlFor="reset-email">Email</label><Input id="reset-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
    {message && <p role="alert" className="text-sm leading-6 text-[var(--danger)]">{message}</p>}
    <Button disabled={busy}><PendingLabel pending={busy} label="Email me a reset link" pendingLabel="Sending" /></Button>
    <p className="text-sm text-[var(--muted-foreground)]">Remembered it? <Link href="/login" className={legalLink}>Back to sign in</Link></p>
  </form>;
}
