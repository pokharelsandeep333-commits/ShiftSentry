import "server-only";
import { connection } from "next/server";
import { limitedFetch } from "@/lib/limited-fetch";
import { logFailure } from "@/lib/log-failure";
import { DEFAULT_DESIGN, PUBLIC_DESIGNS, rememberedPublicDesign, type PublicDesign } from "@/lib/public-design-memory";
import { isSupabaseConfigured, requireSupabaseConfig } from "@/lib/supabase/config";

export type { PublicDesign };

/** Much shorter than a page's own limit: the page can open without the answer. */
const send = limitedFetch(2_000);

/** With the public key and nobody's session: it is the same for every visitor, and most are signed out. */
async function askDatabase(): Promise<PublicDesign> {
  const { url, publishableKey } = requireSupabaseConfig();
  try {
    const response = await send(`${url}/rest/v1/site_settings?select=public_design&limit=1`, { headers: { apikey: publishableKey }, cache: "no-store" });
    if (!response.ok) throw Object.assign(new Error("The design was not read."), { code: `http-${response.status}` });
    const rows: unknown = await response.json();
    const design = Array.isArray(rows) ? PUBLIC_DESIGNS.find((known) => known === rows[0]?.public_design) : undefined;
    if (!design) throw Object.assign(new Error("There is no design."), { code: "no-design" });
    return design;
  } catch (error) {
    logFailure("public design", error);
    throw error;
  }
}

/**
 * Which design the public pages wear, for every visitor alike. An admin picks it
 * on /admin/design. Call it in the page and hand the answer down as a prop; it
 * never fails, so it needs no fallback of its own. Demo mode, which has no
 * database, always gets the default.
 */
export async function getPublicDesign(): Promise<PublicDesign> {
  if (!isSupabaseConfigured()) return DEFAULT_DESIGN;
  // Never at build time, when the image has no database to ask.
  await connection();
  return rememberedPublicDesign(askDatabase);
}
