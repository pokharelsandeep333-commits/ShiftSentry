"use client";

import { useFormStatus } from "react-dom";
import { useSignOut } from "@/components/sign-out-button";
import { PendingLabel } from "@/components/ui/button";

/** The new design's `SubmitButton`: it shows the press while its form's Server Action runs. */
export function MailSubmit({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn" disabled={pending}><PendingLabel pending={pending} label={label} pendingLabel={pendingLabel} /></button>;
}

export function MailSignOut() {
  const { pending, leave } = useSignOut();
  return <button type="button" className="btn btn--ghost" disabled={pending} onClick={leave}>{pending ? "Signing out…" : "Sign out"}</button>;
}
