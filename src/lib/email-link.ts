/**
 * The links in ShiftSentry's auth emails (Reset password and Confirm signup).
 *
 * Both templates point at `/auth/confirm?token_hash=...&type=...`. That page
 * verifies nothing when it is opened: it shows one button, and only the press
 * (a Server Action, so a POST) calls `verifyOtp`. Mail scanners such as
 * Outlook Safe Links and Microsoft 365 Defender open every link in a message
 * before the reader does, and a one-time token spent on that GET left the real
 * click with a dead link. A scanner does not press buttons, so the token waits
 * for the person.
 *
 * A token hash works in any browser, unlike the PKCE `?code=` links, whose code
 * verifier is a cookie in the browser that asked for the email. So a sign-up
 * confirmed on a phone, or a reset opened on another computer, works too.
 */

/**
 * What the email may say in `type`. `email` is what Supabase documents for
 * Confirm signup; `signup` is its older name and `verifyOtp` still takes it.
 */
export const EMAIL_LINK_TYPES = ["recovery", "email", "signup"] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export type EmailLink = { tokenHash: string; type: EmailLinkType };

/**
 * Supabase's token hashes are hex, with a `pkce_` prefix when the email was
 * asked for by a PKCE client (this app's browser client is one). Anything else
 * is not a link Supabase sent, so it never reaches Auth.
 */
const TOKEN_HASH = /^[A-Za-z0-9_-]{8,256}$/;

function single(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === "string") return value[0];
  return null;
}

/** The link's token and type, or null when either is missing or malformed. */
export function readEmailLink(input: { token_hash?: unknown; type?: unknown }): EmailLink | null {
  const tokenHash = single(input.token_hash)?.trim() ?? "";
  const type = single(input.type)?.trim() ?? "";
  if (!TOKEN_HASH.test(tokenHash)) return null;
  if (!(EMAIL_LINK_TYPES as readonly string[]).includes(type)) return null;
  return { tokenHash, type: type as EmailLinkType };
}

export function isRecovery(link: Pick<EmailLink, "type">) {
  return link.type === "recovery";
}

/** The page that confirms a link, with the link's own values carried over. */
export function confirmPagePath(link: EmailLink) {
  const params = new URLSearchParams({ token_hash: link.tokenHash, type: link.type });
  return `/auth/confirm?${params}`;
}

/**
 * Where a link that could not be verified sends the reader: a reset goes back
 * to asking for a new link, a sign-up confirmation to the sign-in box, which
 * explains it (`?error=confirm`).
 */
export function emailLinkFailurePath(type: EmailLinkType | null) {
  return type === "recovery" ? "/forgot-password?error=link" : "/login?error=confirm";
}

/** What the confirm page says and does for each kind of link. */
export function emailLinkCopy(type: EmailLinkType) {
  return type === "recovery"
    ? { title: "Reset your password", description: "Press the button to continue. You'll choose a new password on the next page.", button: "Continue", pending: "Checking link" }
    : { title: "Confirm your email", description: "Press the button to confirm this address and finish creating your ShiftSentry account.", button: "Confirm my email", pending: "Confirming" };
}
