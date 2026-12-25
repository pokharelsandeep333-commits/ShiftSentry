/**
 * Cloudflare Turnstile, the bot check on the email and password forms.
 *
 * Supabase Auth does the checking. With CAPTCHA protection on (Auth > Attack
 * Protection), it refuses a password sign-in, a sign-up and a reset email that
 * arrive without a fresh Turnstile token, and it holds the secret key. This app
 * only needs the public site key, to draw the widget and pass its token along
 * as `captchaToken`. Google and GitHub sign-in are not affected.
 *
 * The site key is read at request time on the server (`TURNSTILE_SITE_KEY`)
 * and handed to the forms as a prop, not baked in as a `NEXT_PUBLIC_` value:
 * only the two Supabase values may become build arguments. With no key set
 * (demo mode, tests, local development) the widget is not drawn and the forms
 * send no token, so they work as before against a project with CAPTCHA off.
 *
 * Order matters in production: deploy with the key set first, then turn
 * CAPTCHA on in Supabase. The other way round, password sign-in, sign-up and
 * reset fail until the key arrives.
 */

/** The one host Turnstile loads its script and its challenge frame from. */
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
export const TURNSTILE_SCRIPT = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit`;

/** Site keys look like `0x4AAAAAAA...`; anything with other characters is a typo, not a key. */
const SITE_KEY = /^[0-9A-Za-z_-]{10,100}$/;

/** The configured site key, or undefined when Turnstile is off. */
export function turnstileSiteKey(value: string | undefined = process.env.TURNSTILE_SITE_KEY): string | undefined {
  const key = value?.trim();
  return key && SITE_KEY.test(key) ? key : undefined;
}

/** The forms that ask for a token. Sent as the widget's `action`, which Cloudflare's analytics group by. */
export type CaptchaAction = "signin" | "signup" | "reset" | "password-change";

/** The same news as a card on the sign-in box: a title and what to do. */
export const CAPTCHA_PROBLEM = { title: "The security check didn't finish", text: "Check your connection (a content blocker can stop it too), then try again." };

/** Shown when the check could not run or did not pass. The forms never echo Cloudflare's or Supabase's own text. */
export const CAPTCHA_FAILED = "We couldn't finish the security check. Check your connection (a content blocker can stop it too), then try again.";

/**
 * True for Supabase's refusal of a missing, used or expired token. With the
 * widget drawn this means the check failed; with no site key it means CAPTCHA
 * is on in Supabase but the app was not given the key.
 */
export function isCaptchaRefusal(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  if (error.code === "captcha_failed") return true;
  return typeof error.message === "string" && /captcha/i.test(error.message);
}
