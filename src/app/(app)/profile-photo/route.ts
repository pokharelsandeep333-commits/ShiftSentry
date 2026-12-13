import { NextResponse, type NextRequest } from "next/server";
import { fromByteaHex } from "@/lib/profile-photo";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * The signed-in viewer's own photo, and nobody else's: the read goes through
 * RLS with no id in the URL, so there is nothing to change to see another
 * account's. Served from this origin so the CSP's `img-src 'self'` needs no new
 * host. A URL carrying the current version (`?v=`, see `photoSrc`) is cached
 * privately for good; a new photo has a new URL. Anything else revalidates.
 */
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("profile_photos").select("image,content_type,updated_at").maybeSingle();
  const base = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };
  const image = !error && data ? fromByteaHex(data.image) : null;
  if (!data || !image || data.content_type !== "image/webp") return new NextResponse(null, { status: 404, headers: { ...base, "Cache-Control": "private, no-store" } });
  const current = request.nextUrl.searchParams.get("v") === data.updated_at;
  return new NextResponse(new Uint8Array(image), {
    headers: {
      ...base,
      "Content-Type": "image/webp",
      "Content-Length": String(image.byteLength),
      "Cache-Control": current ? "private, max-age=31536000, immutable" : "private, no-cache",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
