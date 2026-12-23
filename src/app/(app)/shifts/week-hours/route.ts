import { NextResponse } from "next/server";
import { getSignedInProfile } from "@/lib/auth";
import { getWeekMeter } from "@/lib/dashboard";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const allowCheck = createRateLimiter({ limit: 30, windowMs: 60_000 });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The header's week, counted now: the same figures the shell renders on a full
 * load. `useLatestWeek` asks when someone comes back to an open tab, because
 * the shared layout is not drawn again as they move between pages.
 */
export async function GET() {
  const profile = await getSignedInProfile();
  if (!profile || profile.disabled_at || profile.deletion_pending_at) return json({ status: "unavailable" }, 401);
  if (!allowCheck(profile.id)) return json({ status: "busy" }, 429);
  const week = await getWeekMeter(profile);
  return week ? json({ status: "ok", week }) : json({ status: "unavailable" }, 500);
}
