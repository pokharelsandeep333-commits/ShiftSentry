const origin = "https://sentry.sandeeppokharel.com.np";
const VALID_FOR_MS = 180 * 86_400_000;

export const dynamic = "force-dynamic";

/** Where to report a security problem (securitytxt.org). `Expires` is required and moves along by itself. */
export function GET() {
  const body = [
    "Contact: mailto:contact@sandeeppokharel.com.np",
    `Expires: ${new Date(Date.now() + VALID_FOR_MS).toISOString()}`,
    "Preferred-Languages: en",
    `Canonical: ${origin}/.well-known/security.txt`,
    "Policy: https://github.com/pokharelsandeep333-commits/ShiftSentry/security/policy",
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
