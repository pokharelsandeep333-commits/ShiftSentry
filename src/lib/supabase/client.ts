import { createBrowserClient } from "@supabase/ssr";
import { limitedFetch } from "@/lib/limited-fetch";
import { requireSupabaseConfig } from "./config";
import type { Database } from "./database.types";
import { SESSION_COOKIE } from "./session-cookie";

export function createClient() {
  const { url, publishableKey } = requireSupabaseConfig();
  return createBrowserClient<Database>(url, publishableKey, { global: { fetch: limitedFetch() }, cookieOptions: SESSION_COOKIE });
}
