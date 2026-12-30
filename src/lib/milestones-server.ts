import "server-only";
import { bestWeekValue, countMilestones, type Milestone, type MilestoneFacts } from "@/lib/milestones";
import { readFinishedCount, readPaidShifts } from "@/lib/shifts-read";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * The milestones of the last two weeks whose card is still to be seen, the
 * newest first. It asks for more than the Overview read only as far as needed:
 * a count when a shift was finished lately, and the older history only when a
 * recent week beat every week of the last six months.
 */
export async function getNewMilestones(profile: { id: string; time_zone: string; week_starts_on: number }, facts: MilestoneFacts): Promise<Milestone[]> {
  if (facts.recent.length === 0) return [];
  const supabase = await createServerSupabaseClient();
  const latest = facts.recent.reduce((last, shift) => shift.endsAt > last ? shift.endsAt : last, facts.recent[0].endsAt);
  const finished = await readFinishedCount(supabase, profile.id, latest);
  const counts = countMilestones({ shifts: finished - facts.recent.length, minutes: facts.minutesBefore }, facts.recent);
  if (counts.length === 0 && !facts.week) return [];

  const { data, error } = await supabase.from("profiles").select("milestones_seen").eq("id", profile.id).single();
  if (error) throw error;
  const seen = new Set(data.milestones_seen);
  const news: Milestone[] = counts.filter(({ id }) => !seen.has(id));
  const { week } = facts;
  if (week && !seen.has(week.id)) {
    const older = await readPaidShifts(supabase, profile.id, { from: new Date(0), to: facts.readFrom });
    const before = Math.max(week.before, bestWeekValue(older, week.by, profile.time_zone, profile.week_starts_on));
    if ((week.by === "pay" ? week.netCents : week.minutes) > before) news.push({ ...week, before });
  }
  return news.sort((left, right) => right.reachedAt.localeCompare(left.reachedAt));
}
