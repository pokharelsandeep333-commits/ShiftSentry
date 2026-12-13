import "server-only";
import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * When the viewer's photo last changed, or null when they have none. The
 * header and Settings put it in the image URL (`photoSrc`), so a new photo is
 * a new URL and the old one can be cached for good. Read through RLS, so it
 * only ever sees the viewer's own row. Never throws: a failed read shows the
 * initials, as for no photo.
 */
export const getProfilePhotoVersion = cache(async (): Promise<string | null> => {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.from("profile_photos").select("updated_at").maybeSingle();
    return error || !data ? null : data.updated_at;
  } catch {
    return null;
  }
});
