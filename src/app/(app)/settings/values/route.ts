import { NextResponse } from "next/server";
import { getSignedInProfile } from "@/lib/auth";
import { joinValues } from "@/lib/auto-saver";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { cardsFor, formatsFor } from "@/lib/display-preferences";
import { settingsFormValues } from "@/lib/form-values";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const allowRead = createRateLimiter({ limit: 30, windowMs: 60_000 });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The saved settings as their forms hold them. The panes ask on return to the
 * tab (`useAutoSave`), so a choice made elsewhere shows here too. Drawing the
 * page again instead would read the Google calendars each time, and a refresh
 * that fails reloads the page, typed text and all.
 */
export async function GET() {
  const profile = await getSignedInProfile();
  if (!profile || profile.disabled_at || profile.deletion_pending_at) return json({ status: "unavailable" }, 401);
  if (!allowRead(profile.id)) return json({ status: "busy" }, 429);
  return json({ status: "ok", values: {
    ...settingsFormValues(profile),
    ...formatsFor(profile),
    dashboard_cards: joinValues(cardsFor(profile.dashboard_cards)),
    dashboard_options: JSON.stringify(dashboardOptionsFor(profile.dashboard_options)),
  } });
}
