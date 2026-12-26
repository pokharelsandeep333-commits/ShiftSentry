"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { newPasswordProblem, passwordUpdateMessage } from "@/lib/password";

/**
 * Sets the new password for the session `/auth/reset` just opened. The browser
 * sends it straight to Supabase (`updateUser`), so it never passes through this
 * app's server. Afterwards every other session on the account is signed out, in
 * case the reset was because someone else got in.
 *
 * Both designs of `/reset-password` run on this; they differ only in how they look.
 */
export function useNewPassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = newPasswordProblem(password, confirm);
    if (problem) { setMessage(problem); return; }
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setMessage(passwordUpdateMessage(error) ?? ""); return; }
      await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch {
      setMessage("Couldn't change your password. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return { password, setPassword, confirm, setConfirm, message, busy, done, submit };
}
