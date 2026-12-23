import { createBrowserClient } from "@supabase/ssr";
import { limitedFetch } from "@/lib/limited-fetch";
import { requireSupabaseConfig } from "./config";
import type { Database } from "./database.types";

export function createClient() {
  const { url, publishableKey } = requireSupabaseConfig();
  return createBrowserClient<Database>(url, publishableKey, { global: { fetch: limitedFetch() } });
}
