"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { CAPTCHA_FAILED, TURNSTILE_SCRIPT, type CaptchaAction } from "@/lib/turnstile";

type TurnstileOptions = {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark";
  size?: "normal" | "flexible" | "compact";
  appearance?: "always" | "execute" | "interaction-only";
  execution?: "render" | "execute";
  retry?: "auto" | "never";
  callback?: (token: string) => void;
  "error-callback"?: () => void;
  "timeout-callback"?: () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileOptions) => string | null | undefined;
  execute: (widgetId: string) => void;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

/** The check never waits longer than this, interaction included. */
const CHECK_TIMEOUT_MS = 2 * 60 * 1000;

export class CaptchaError extends Error {
  constructor() { super(CAPTCHA_FAILED); this.name = "CaptchaError"; }
}

/**
 * One copy of Cloudflare's script per page, inserted on demand. It is created
 * by this (nonced) bundle, so the CSP's `'strict-dynamic'` lets it run without
 * a nonce of its own. A failed load is forgotten, so the next try fetches again.
 */
let loader: Promise<TurnstileApi> | undefined;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loader ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new CaptchaError());
    script.onerror = () => { script.remove(); reject(new CaptchaError()); };
    document.head.appendChild(script);
  }).catch((error: unknown) => { loader = undefined; throw error; });
  return loader;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

/**
 * Cloudflare Turnstile for one form. With no site key it does nothing: `slot`
 * is null and `token()` resolves to undefined, which the form passes on as an
 * absent `captchaToken` (demo mode, tests, or Turnstile not set up yet).
 *
 * With a key, the widget is drawn invisibly when the form mounts and runs only
 * when the form is submitted (`execution: "execute"`), so a token never goes
 * stale while someone types. Most visitors see nothing; Cloudflare shows the
 * checkbox in `slot` only when it wants an interaction. Each token is single
 * use, so the widget is reset before every run: a wrong password followed by a
 * second try gets a fresh one.
 *
 * The theme follows the app's own light or dark class, never the OS setting.
 */
export function useCaptcha(siteKey: string | undefined, action: CaptchaAction): { slot: ReactNode; token: () => Promise<string | undefined> } {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef(deferred<string>());
  const pending = useRef<ReturnType<typeof deferred<string>> | null>(null);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    let id: string | null = null;
    const ready = deferred<string>();
    widget.current = ready;
    const settle = (outcome: { token: string } | { failed: true }) => {
      const waiting = pending.current;
      pending.current = null;
      if (!waiting) return;
      if ("token" in outcome) waiting.resolve(outcome.token);
      else waiting.reject(new CaptchaError());
    };
    loadTurnstile().then((api) => {
      if (cancelled || !container.current) return;
      id = api.render(container.current, {
        sitekey: siteKey,
        action,
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        size: "flexible",
        appearance: "interaction-only",
        execution: "execute",
        retry: "never",
        callback: (token) => settle({ token }),
        "error-callback": () => settle({ failed: true }),
        "timeout-callback": () => settle({ failed: true }),
      }) ?? null;
      if (id) ready.resolve(id);
      else ready.reject(new CaptchaError());
    }, (error: unknown) => ready.reject(error));
    return () => {
      cancelled = true;
      if (id) window.turnstile?.remove(id);
      pending.current?.reject(new CaptchaError());
      pending.current = null;
    };
  }, [siteKey, action]);

  const token = useCallback(async () => {
    if (!siteKey) return undefined;
    const id = await widget.current.promise;
    const api = await loadTurnstile();
    pending.current?.reject(new CaptchaError());
    const run = deferred<string>();
    pending.current = run;
    const timer = window.setTimeout(() => { if (pending.current === run) { pending.current = null; run.reject(new CaptchaError()); } }, CHECK_TIMEOUT_MS);
    try {
      api.reset(id);
      api.execute(id);
      return await run.promise;
    } finally {
      window.clearTimeout(timer);
    }
  }, [siteKey]);

  return { slot: siteKey ? <div ref={container} className="empty:hidden" /> : null, token };
}
