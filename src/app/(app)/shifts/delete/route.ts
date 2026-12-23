import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSignedInProfile } from "@/lib/auth";
import { createRateLimiter } from "@/lib/rate-limit";
import { isSameSiteRequest } from "@/lib/request-origin";
import { removeShift } from "@/lib/shift-removal";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resourceIdSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const allowDelete = createRateLimiter({ limit: 60, windowMs: 60_000 });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const bodySchema = z.object({ id: resourceIdSchema, series: z.boolean() });

/**
 * Deletes one of the viewer's shifts, once Undo is over (`ShiftDeletionProvider`).
 * A route rather than a Server Action because the last moment to send it can be
 * the tab closing: the browser finishes a `keepalive` request after the page is
 * gone, and would drop an action's. POST only, and only from this site, since
 * it writes.
 */
export async function POST(request: Request) {
  if (!isSameSiteRequest(request)) return json({ status: "forbidden" }, 403);
  const profile = await getSignedInProfile();
  if (!profile || profile.disabled_at || profile.deletion_pending_at) return json({ status: "unavailable" }, 401);
  if (!allowDelete(profile.id)) return json({ status: "busy" }, 429);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ status: "unavailable" }, 400);

  if (!(await removeShift(await createServerSupabaseClient(), profile.id, body.data))) return json({ status: "unavailable" }, 500);
  revalidatePath("/"); revalidatePath("/shifts"); revalidatePath("/calendar");
  return json({ status: "ok" });
}
