import { limitedFetch } from "@/lib/limited-fetch";
import { logFailure } from "@/lib/log-failure";
import { createReadiness } from "@/lib/readiness";
import { isSupabaseConfigured, requireSupabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/** Shorter than a page's own limit, so an alarm that waits 10 seconds still gets an answer. */
const send = limitedFetch(5_000);

/** One row of a table anyone may read, with the public key and nobody's session. */
async function databaseAnswers() {
  const { url, publishableKey } = requireSupabaseConfig();
  try {
    const response = await send(`${url}/rest/v1/legal_versions?select=version&limit=1`, { headers: { apikey: publishableKey }, cache: "no-store" });
    await response.arrayBuffer();
    if (!response.ok) logFailure("ready", `http-${response.status}`);
    return response.ok;
  } catch (error) {
    logFailure("ready", error);
    return false;
  }
}

const isReady = createReadiness({ check: databaseAnswers });

/**
 * For an outside alarm: 200 while the database answers, 503 when it doesn't.
 * `/api/health` says only that the server is up, and the release waits on it,
 * so a database outage must not turn that one red.
 */
export async function GET() {
  const ready = isSupabaseConfigured() && await isReady();
  return Response.json({ status: ready ? "ok" : "unavailable" }, { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
