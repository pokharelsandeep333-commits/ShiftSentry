import "server-only";
import { reportYearBounds } from "@/lib/earnings-report";
import { readFinishedCount, readMonthTotals, readPaidShifts } from "@/lib/shifts-read";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { startOfLocalDay } from "@/lib/time";
import { buildYearStory, type YearDots, type YearStory } from "@/lib/year-story";
import { yearSeenId } from "@/lib/year-story-link";

/** One year's story through the RLS client, or null when nothing was worked in it. */
export async function getYearStory(profile: { id: string; time_zone: string; week_starts_on: number }, year: number, now: Date): Promise<YearStory | null> {
  const supabase = await createServerSupabaseClient();
  const bounds = reportYearBounds(year);
  const start = startOfLocalDay(bounds.start.slice(0, 10), profile.time_zone);
  const end = startOfLocalDay(bounds.end.slice(0, 10), profile.time_zone);
  if (start >= now) return null;
  const [shifts, months, finishedBefore] = await Promise.all([
    readPaidShifts(supabase, profile.id, { from: start, to: end < now ? end : now }),
    // What came before the year, for the milestones passed in it.
    readMonthTotals(supabase, now, profile.time_zone),
    readFinishedCount(supabase, profile.id, start),
  ]);
  const minutes = months.filter(({ key }) => key < `${year}-01`).reduce((total, month) => total + month.minutes, 0);
  return buildYearStory({ year, shifts, before: { shifts: finishedBefore, minutes }, now, timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on });
}

/** What the pop-up of a finished year draws, or null for someone who has met it, on any device. */
export async function getYearNotice(profile: { id: string; time_zone: string; week_starts_on: number }, year: number, now: Date): Promise<YearDots | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("profiles").select("milestones_seen").eq("id", profile.id).single();
  if (error) throw error;
  if (data.milestones_seen.includes(yearSeenId(year))) return null;
  const story = await getYearStory(profile, year, now);
  return story && { year, dots: story.dots, dotHours: story.dotHours, jobs: story.jobs.map(({ color }) => ({ color })) };
}
