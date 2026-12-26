import "server-only";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { getProfilePhotoVersion } from "@/lib/profile-photo-server";
import { readCachedSession } from "@/lib/session-cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** What the public pages show of someone signed in. The name and the photo follow, so no page waits for them. */
export type SiteAccount = { email: string; face: Promise<{ name: string | null; photo: string | null }> };

/**
 * Whose session a public page is opened with, or null for a visitor. It decides
 * only what the top bar and the footer offer, never what anyone may see: those
 * pages are the same for everybody.
 *
 * Never throws, as a legal page has to open whatever state sign-in or the
 * database is in. The session itself is checked on this server (`getClaims`),
 * without a request.
 */
export async function getSiteAccount(): Promise<SiteAccount | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.getClaims();
    // Someone with a session the sign-in service couldn't renew just now. Not signed out.
    if (isAuthRetryableFetchError(error)) return { email: "", face: Promise.resolve({ name: null, photo: null }) };
    const id = data?.claims.sub, email = data?.claims.email;
    if (!id || !email) return null;

    const name = async () => {
      const cached = readCachedSession(id);
      if (cached) return cached.display_name;
      const read = await supabase.from("profiles").select("display_name").eq("id", id).maybeSingle();
      return read.data?.display_name ?? null;
    };
    const face = Promise.all([name().catch(() => null), getProfilePhotoVersion()]).then(([name, photo]) => ({ name, photo }));
    return { email, face };
  } catch {
    return null;
  }
}
