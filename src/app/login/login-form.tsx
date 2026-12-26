"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, LoaderCircle, MailCheck, TriangleAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { NEXT_COOKIE, safeInternalRedirect } from "@/lib/request-origin";
import { GoogleMark, GitHubMark } from "@/components/ui/brand-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { acceptancePath } from "@/lib/legal-paths";
import { CAPTCHA_PROBLEM, isCaptchaRefusal } from "@/lib/turnstile";
import { PASSWORD_CHECKS, signInProblem, type SignInProblem } from "@/lib/password";
import { CaptchaError, useCaptcha } from "@/components/password/use-captcha";

export type SignInMode = "signin" | "signup";

/** What `?error=` on /login means. Anything unknown gets the generic line. */
const LOGIN_ERRORS: Record<string, SignInProblem> = {
  confirm: { title: "That link no longer works", text: "It has expired or was already used. If you confirmed already, sign in here. If not, create the account again and we'll send a new link." },
};

/** An answer that never came: Supabase's client names it so, and a chunk that would not load is a TypeError. */
const isOffline = (error: unknown) => error instanceof TypeError || (error instanceof Error && error.name === "AuthRetryableFetchError");

/**
 * The Supabase browser client, imported on demand. The landing prefetches
 * /login so the sign-in morph starts on the click, and a static import put the
 * whole client (about 67 KB compressed) into that prefetch for every visitor,
 * signed up or not. Now it is its own chunk: the form starts fetching it when
 * it mounts, long before anyone finishes typing, and each handler awaits the
 * same promise, so a fast submit still works.
 */
let supabaseModule: Promise<typeof import("@/lib/supabase/client")> | undefined;
function importSupabase() {
  // A failed fetch (offline, a deploy that replaced the chunk) is forgotten, so
  // the next attempt tries again instead of failing forever.
  supabaseModule ??= import("@/lib/supabase/client").catch((error: unknown) => { supabaseModule = undefined; throw error; });
  return supabaseModule;
}
async function loadSupabase() {
  return (await importSupabase()).createClient();
}

/**
 * The sign-in and create-account form. `SignInPanel` owns the mode, so the
 * heading above the form can follow it; the words that change are keyed on it
 * so they slide in (`.mode-swap`), and the password rules open and close
 * (`.mode-reveal`) instead of jumping the card's height. Both in globals.css.
 *
 * Password sign-in and sign-up carry a Cloudflare Turnstile token when a site
 * key is configured (`useCaptcha`), because Supabase's CAPTCHA protection
 * covers both. Google and GitHub go through OAuth and need none.
 *
 * `compact` (the new public design) keeps Create account as tall as Sign in:
 * the password rule is a live hint beside the label (`PasswordHint`) instead of
 * two lines under the field, and the age and Terms line is left to
 * `/accept-terms`, which asks for both before the workspace opens.
 */
export function LoginForm({ mode, onModeChange, captchaSiteKey, compact = false, onConfirmSent }: { mode: SignInMode; onModeChange: (mode: SignInMode) => void; captchaSiteKey?: string; compact?: boolean; /** Shows the reminder in place of the form (the new design), instead of in it. */ onConfirmSent?: (email: string) => void }) {
  const search = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const errorCode = search.get("error");
  const [problem, setProblem] = useState<SignInProblem | null>(errorCode ? LOGIN_ERRORS[errorCode] ?? signInProblem(null) : null);
  // The address a new account's confirmation email went to, while the reminder shows.
  const [confirmSentTo, setConfirmSentTo] = useState<string | null>(null);
  const captcha = useCaptcha(captchaSiteKey, mode);
  const [busy, setBusy] = useState(false);
  // Where to go once signed in. Same-origin paths only -- the helper refuses
  // anything else, so a crafted link cannot bounce a fresh session off-site.
  const next = safeInternalRedirect(search.get("next"));

  useEffect(() => { importSupabase().catch(() => undefined); }, []);

  // The OAuth and confirm-email flows come back through /auth/callback, which
  // has to learn `next` somehow. Not as a query string on `redirectTo`: Supabase
  // glob-matches that URL against the dashboard allow list, and an exact
  // `/auth/callback` entry would refuse it -- at which point the exchange never
  // runs and sign-in itself breaks. A short-lived cookie carries it instead,
  // and the callback clears it.
  function rememberNext() {
    // Always replace it, including `/`, so an abandoned deep link cannot leak
    // into a later sign-in on the same device.
    document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=600; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setConfirmSentTo(null);

    try {
      rememberNext();
      const [supabase, captchaToken] = await Promise.all([loadSupabase(), captcha.token()]);
      const result = mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback`, captchaToken } });

      if (result.error) setProblem(isCaptchaRefusal(result.error) ? CAPTCHA_PROBLEM : signInProblem(result.error, { mode, offline: isOffline(result.error) }));
      else if (mode === "signup" && !result.data.session) {
        // The account exists but needs its email confirmed, so the next thing
        // this person does here is sign in: the box turns to Sign in with the
        // email kept and the reminder showing (the toggle's own clearing of
        // both does not run on this path).
        setPassword("");
        if (onConfirmSent) onConfirmSent(email);
        else setConfirmSentTo(email);
        onModeChange("signin");
      }
      else {
        // A full page load, never router.replace. While signed out, the
        // "Back to home" links on this page prefetched `/`, and the proxy
        // answered with the landing (rewritten to /welcome). The client router
        // keeps that answer for up to 5 minutes (`staleTimes.static`), so a
        // client navigation after sign-in replayed the landing instead of the
        // overview. A document load sends the new session cookie and starts
        // with an empty router cache. Sign-out does the same for the same
        // reason (`sign-out-button.tsx`).
        window.location.replace(acceptancePath(next));
        return; // Keep the button busy while the next page loads.
      }
      setBusy(false);
    } catch (error) {
      setProblem(error instanceof CaptchaError ? CAPTCHA_PROBLEM : signInProblem(null, { mode, offline: isOffline(error) }));
      setBusy(false);
    }
  }

  async function oauth(provider: "google" | "github") {
    setBusy(true);
    setProblem(null);
    setConfirmSentTo(null);

    try {
      rememberNext();
      const { error } = await (await loadSupabase()).auth.signInWithOAuth({ provider, options: { redirectTo: `${location.origin}/auth/callback` } });
      if (error) setProblem(signInProblem(error, { offline: isOffline(error) }));
    } catch (error) {
      setProblem(signInProblem(null, { offline: isOffline(error) }));
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="space-y-4" aria-busy={busy}>
    <div><label className="mb-2 block text-sm font-semibold" htmlFor="email">Email</label><Input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div>
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="block text-sm font-semibold" htmlFor="password">Password</label>
        {mode === "signin" && <Link href="/forgot-password" className="-my-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--primary)] transition-opacity hover:opacity-75 sm:my-0 sm:min-h-0">Forgot password?</Link>}
        {compact && mode === "signup" && <PasswordHint password={password} />}
      </div>
      <Input id="password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} pattern={mode === "signup" ? "(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}" : undefined} title={mode === "signup" ? "At least 8 characters, including an uppercase letter, a lowercase letter and a number." : undefined} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "signin" ? "Your password" : "At least 8 characters"} aria-describedby={mode === "signup" ? "password-requirements" : undefined} />
      {/* Always rendered so it can open and close; out of reach while closed. */}
      {!compact && <div className={cn("mode-reveal", mode === "signup" && "is-open")} inert={mode !== "signup"} aria-hidden={mode !== "signup"}>
        <div><p id="password-requirements" className="pt-2 text-xs leading-5 text-[var(--muted-foreground)]">At least 8 characters, including an uppercase letter, a lowercase letter and a number.</p></div>
      </div>}
    </div>
    {captcha.slot}
    {problem && <Notice tone="problem" title={problem.title} foot={problem.foot}>{problem.text}</Notice>}
    {/* What a new account sees next: which inbox to open and what to do there. */}
    {confirmSentTo && <Notice title="Check your email" foot="Nothing there yet? Check your spam folder.">We sent a link to <b className="font-semibold text-[var(--foreground)]">{confirmSentTo}</b>. Open it to confirm your account.</Notice>}
    {!compact && mode === "signup" && <p className="text-xs leading-5 text-[var(--muted-foreground)]">For ages 16+. After signing in, review and accept the Terms before entering your workspace.</p>}
    <Button className="w-full" disabled={busy}>{busy && <LoaderCircle className="size-4 animate-spin" />}<span key={mode} className="mode-swap inline-block">{mode === "signin" ? "Sign in" : "Create account"}</span></Button>
    <div className="site-or relative py-2 text-center text-xs text-[var(--muted-foreground)] before:absolute before:left-0 before:right-0 before:top-1/2 before:border-t"><span className="relative bg-[var(--card)] px-3">or</span></div>
    {/* Google's Sign in with Google branding guidelines require one of "Sign in /
        Sign up / Continue with Google" on the button -- "Google" alone is
        prohibited, and OAuth brand verification checks it. */}
    <div className="grid gap-3"><Button type="button" variant="outline" className="h-11" onClick={() => oauth("google")} disabled={busy}><GoogleMark />Continue with Google</Button><Button type="button" variant="outline" className="h-11" onClick={() => oauth("github")} disabled={busy}><GitHubMark />Continue with GitHub</Button></div>
    {/* Only the words are keyed: the button itself stays mounted, so it keeps focus. */}
    <p className="pt-2 text-center text-sm text-[var(--muted-foreground)]"><span key={mode} className="mode-swap inline-block">{mode === "signin" ? "New to ShiftSentry?" : "Already have an account?"}</span> <button type="button" className="font-semibold text-[var(--primary)] transition-opacity hover:opacity-75" onClick={() => { onModeChange(mode === "signin" ? "signup" : "signin"); setProblem(null); setConfirmSentTo(null); }}><span key={mode} className="mode-swap inline-block">{mode === "signin" ? "Create one" : "Sign in"}</span></button></p>
  </form>;
}

/** The password rule beside its label: what it asks for, then what is still missing, as you type. */
function PasswordHint({ password }: { password: string }) {
  const missing = PASSWORD_CHECKS.filter(({ test }) => !test.test(password)).map(({ short }) => short);
  return <>
    <span aria-hidden="true" className={cn("mode-swap inline-flex items-center gap-1 text-right text-xs leading-5", missing.length ? "text-[var(--muted-foreground)]" : "font-semibold text-[var(--success-ink)]")}>
      {missing.length ? `${password ? "Still needs " : ""}${missing.join(", ")}` : <><Check className="size-3.5" />Good password</>}
    </span>
    <span id="password-requirements" className="sr-only">At least 8 characters, including an uppercase letter, a lowercase letter and a number.</span>
  </>;
}

/**
 * The card the box answers with: a mail tile for good news, a red one when
 * something went wrong. It slides in with the rest of the box (`.mode-swap`).
 */
function Notice({ tone = "news", title, foot, children }: { tone?: "news" | "problem"; title: string; foot?: string; children: ReactNode }) {
  const bad = tone === "problem", Icon = bad ? TriangleAlert : MailCheck;
  return <div role={bad ? "alert" : "status"} className={cn("mode-swap rounded-2xl border bg-[var(--card)] shadow-[var(--w-soft-sm)]", bad ? "border-[color-mix(in_srgb,var(--danger)_32%,var(--border))]" : "border-[color-mix(in_srgb,var(--primary)_22%,var(--border))]")}>
    <div className="flex items-start gap-3.5 p-4">
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", bad ? "bg-[color-mix(in_srgb,var(--danger)_12%,var(--card))] text-[var(--danger-ink)]" : "bg-[var(--primary-soft)] text-[var(--primary)]")}><Icon aria-hidden="true" className="size-5" /></span>
      <div className="min-w-0">
        <p className="font-display text-base font-semibold leading-6">{title}</p>
        <p className="mt-0.5 text-sm leading-6 text-pretty text-[var(--muted-foreground)] [overflow-wrap:anywhere]">{children}</p>
      </div>
    </div>
    {foot && <p className="border-t px-4 py-2.5 text-xs leading-5 text-[var(--muted-foreground)]">{foot}</p>}
  </div>;
}
