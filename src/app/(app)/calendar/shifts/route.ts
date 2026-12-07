import { NextResponse } from "next/server";
import { z } from "zod";
import { getSignedInProfile } from "@/lib/auth";
import { readCalendarShifts } from "@/lib/calendar-page-data";
import { calendarRangeKey, resolveCalendarRange, validDate } from "@/lib/calendar-range";
import { createRateLimiter } from "@/lib/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const allowRead = createRateLimiter({ limit: 60, windowMs: 60_000 });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const querySchema = z.object({
  view: z.enum(["week", "month"]),
  date: z.string().refine((value) => validDate(value) === value),
});

/**
 * One calendar range's shifts, for the calendar's arrows: the board fetches
 * the ranges either side of the one on screen so a step draws at once. The
 * same read as the page (`readCalendarShifts`, RLS client, archived jobs
 * excluded), the same fields, and nothing from Google, whose reads are
 * budgeted and never prefetched. Nothing is written. A route rather than a
 * Server Action for the limit check's reason: Server Actions run one at a
 * time, and a prefetch must never hold up Save.
 */
export async function GET(request: Request) {
  const profile = await getSignedInProfile();
  if (!profile || profile.disabled_at || profile.deletion_pending_at) return json({ status: "unavailable" }, 401);
  if (!allowRead(profile.id)) return json({ status: "busy" }, 429);

  const params = new URL(request.url).searchParams;
  const query = querySchema.safeParse({ view: params.get("view"), date: params.get("date") });
  if (!query.success) return json({ status: "unavailable" }, 400);

  const range = resolveCalendarRange(query.data, new Date(), profile.time_zone, profile.week_starts_on);
  try {
    const shifts = await readCalendarShifts(await createServerSupabaseClient(), profile.id, range);
    return json({ status: "ok", rangeKey: calendarRangeKey(range), shifts });
  } catch {
    return json({ status: "unavailable" }, 500);
  }
}
