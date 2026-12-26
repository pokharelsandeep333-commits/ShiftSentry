"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { resetRequestMessage } from "@/lib/password";
import { CAPTCHA_FAILED, isCaptchaRefusal } from "@/lib/turnstile";
import { CaptchaError, useCaptcha } from "@/components/password/use-captcha";

/**
 * Asks Supabase to email a reset link. Called from the browser, as sign-in is,
 * so the PKCE code verifier lands in this browser's cookies for `/auth/reset`.
 * The reply is the same whether or not an account uses the address (Supabase
 * does not say either), so the page never reveals who has an account.
 *
 * Each request carries a Cloudflare Turnstile token when a site key is set,
 * since every request is an email out of the daily sending quota.
 *
 * Both designs of `/forgot-password` run on this; they differ only in how they
 * look. `captchaSlot` has to be on the page for the check to run.
 */
export function useResetRequest({ problem, captchaSiteKey }: { problem?: string; captchaSiteKey?: string }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState(problem ?? "");
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha(captchaSiteKey, "reset");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const address = email.trim();
      const captchaToken = await captcha.token();
      const { error } = await createClient().auth.resetPasswordForEmail(address, { redirectTo: `${location.origin}/auth/reset`, captchaToken });
      if (error) setMessage(isCaptchaRefusal(error) ? CAPTCHA_FAILED : resetRequestMessage(error) ?? "");
      else setSentTo(address);
    } catch (error) {
      setMessage(error instanceof CaptchaError ? CAPTCHA_FAILED : "Couldn't send the reset email. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return { email, setEmail, sentTo, tryAnother: () => setSentTo(null), message, busy, submit, captchaSlot: captcha.slot };
}
