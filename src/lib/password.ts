/**
 * Password reset and change: the shared rules and the checks the pages make.
 *
 * Every password goes from the browser straight to Supabase Auth (as sign-in
 * and sign-up already do), never through this app's server: the Privacy Policy
 * says we do not receive plaintext passwords, and these flows keep that true.
 * So these helpers only shape the forms and decide what a page shows; Supabase
 * is what accepts or refuses a password.
 */

/** The sign-up rule, as an HTML `pattern`: 8+ characters with a lowercase letter, an uppercase letter and a number. */
export const PASSWORD_PATTERN = "(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}";
export const PASSWORD_RULE = "At least 8 characters, including an uppercase letter, a lowercase letter and a number.";
/** The same rule a part at a time, to tick off while typing. */
export const PASSWORD_CHECKS = [
  { label: "At least 8 characters", test: /^[^]{8,}$/ },
  { label: "An uppercase letter", test: /[A-Z]/ },
  { label: "A lowercase letter", test: /[a-z]/ },
  { label: "A number", test: /[0-9]/ },
] as const;

const PASSWORD_REGEX = new RegExp(`^${PASSWORD_PATTERN}$`, "s");

/** Why a new password can't be used yet, or null when it can. */
export function newPasswordProblem(password: string, confirm: string): string | null {
  if (!PASSWORD_REGEX.test(password)) return PASSWORD_RULE;
  if (password.length > 72) return "Use 72 characters or fewer.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

/** How long after opening a reset link the new password can still be set. */
export const RECOVERY_WINDOW_MS = 15 * 60 * 1000;
const RECOVERY_METHODS = new Set(["recovery", "otp", "magiclink"]);

/**
 * True when this session came from a password reset link in the last
 * `RECOVERY_WINDOW_MS`. Read from the verified JWT's `amr`, which Supabase
 * stamps with the method and time of each sign-in; never from metadata the user
 * can edit. A session from an ordinary sign-in (password, Google, GitHub) is
 * not a reset, so `/reset-password` sends it to Settings instead.
 */
export function hasFreshRecovery(claims: { amr?: unknown } | null | undefined, now = Date.now()) {
  if (!claims || !Array.isArray(claims.amr)) return false;
  return claims.amr.some((entry: unknown) => {
    if (!entry || typeof entry !== "object") return false;
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown };
    return typeof method === "string" && RECOVERY_METHODS.has(method)
      && typeof timestamp === "number" && Number.isFinite(timestamp)
      && timestamp * 1000 <= now + 60_000 && now - timestamp * 1000 < RECOVERY_WINDOW_MS;
  });
}

/**
 * True when the account can sign in with a password: its `app_metadata`
 * (server-set, not user-editable) lists the `email` provider. Google- and
 * GitHub-only accounts have no password to change.
 */
export function hasPasswordSignIn(claims: { app_metadata?: unknown } | null | undefined) {
  const metadata = claims?.app_metadata;
  if (!metadata || typeof metadata !== "object") return false;
  const { providers, provider } = metadata as { providers?: unknown; provider?: unknown };
  if (Array.isArray(providers)) return providers.includes("email");
  return provider === "email";
}

type AuthProblem = { code?: string; message?: string } | null | undefined;

/** A plain message for a failed password update. Never echoes the server's text. */
export function passwordUpdateMessage(error: AuthProblem) {
  if (!error) return null;
  switch (error.code) {
    case "same_password": return "Choose a password you haven't used here before.";
    case "weak_password": return "That password is too easy to guess. Try a longer one.";
    case "reauthentication_needed":
    case "session_not_found":
    case "session_expired": return "Your session has ended. Sign in again, then try once more.";
    case "over_request_rate_limit": return "Too many attempts. Wait a few minutes and try again.";
    default: return "Couldn't change your password. Try again in a moment.";
  }
}

/** A plain message for a failed reset request. Account existence is never revealed. */
export function resetRequestMessage(error: AuthProblem) {
  if (!error) return null;
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") return "Too many reset emails were sent just now. Wait a few minutes and try again.";
  return "Couldn't send the reset email. Try again in a moment.";
}

/** Why `/forgot-password` was reopened by `/auth/reset`, keyed by its `?error=`. */
export const RESET_LINK_PROBLEMS: Record<string, string> = {
  link: "That reset link has expired, was already used, or was opened in a different browser. Request a new one below.",
  expired: "Your reset session has ended. Request a new link below.",
};
