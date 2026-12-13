"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createRateLimiter } from "@/lib/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MAX_UPLOAD_BYTES, normalizeProfilePhoto, toByteaHex } from "@/lib/profile-photo";
import type { SavedFormState } from "@/lib/form-state";

/**
 * Profile photo writes. Both go through RLS (the photo is the viewer's own
 * row in `profile_photos`), so they sit apart from the admin actions. Uploads
 * get the upload budget, 5 a minute per user; removing is cheap and unlimited.
 */
const allowUpload = createRateLimiter({ limit: 5, windowMs: 60_000 });

export async function saveProfilePhoto(_previousState: SavedFormState, formData: FormData): Promise<SavedFormState> {
  const profile = await requireUser();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose a photo to upload.", savedAt: null };
  if (file.size > MAX_UPLOAD_BYTES) return { message: "That photo is too large. Try a smaller one.", savedAt: null };
  if (!allowUpload(profile.id)) return { message: "Too many uploads. Wait a minute and try again.", savedAt: null };

  // The bytes decide the format: the file name and the browser's type are not trusted.
  const result = await normalizeProfilePhoto(new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) return { message: result.message, savedAt: null };

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("profile_photos").upsert({ user_id: profile.id, image: toByteaHex(result.webp) }, { onConflict: "user_id" });
  if (error) {
    console.error("profile photo save failed", { code: error.code });
    return { message: "Your photo could not be saved. Please try again.", savedAt: null };
  }
  // The layout reads the photo version for the header avatar.
  revalidatePath("/", "layout");
  return { message: "", savedAt: Date.now() };
}

export async function removeProfilePhoto(): Promise<SavedFormState> {
  const profile = await requireUser();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("profile_photos").delete().eq("user_id", profile.id);
  if (error) {
    console.error("profile photo remove failed", { code: error.code });
    return { message: "Your photo could not be removed. Please try again.", savedAt: null };
  }
  revalidatePath("/", "layout");
  return { message: "", savedAt: Date.now() };
}
