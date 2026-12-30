import { cache } from "react";
import { breakPeriodForWeek } from "@/lib/break-periods";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { allocateShiftMinutes, weekEndFor, weekStartDateFor, weekStartFor } from "@/lib/time";
import type { DashboardData } from "@/lib/types";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { addWorkedMinutes, createTotals, finalizeTotals } from "@/lib/period-totals";
import { buildMonthlyJobAllocation, monthlyAllocationWindow } from "@/lib/job-allocation";
import { allocateWeekMinutes, summarizeCapWeek, type ClockJob, type WeekMeterSource } from "@/lib/week-meter";
import { readCapShifts } from "@/lib/cap-shifts";
import { getRunningTimer } from "@/lib/shift-timer-server";
import { JOB_PAY_COLUMNS, payPeriodQueryWindow, payScheduleFromColumns, summarizePayPeriods, type JobPayColumns } from "@/lib/pay-period";
import { buildDashboardInsights } from "@/lib/dashboard-insights";
import { milestoneFacts, type MilestoneFacts } from "@/lib/milestones";
import { finishedYear, storyOnOffer } from "@/lib/year-story";
import { readMonthTotals, readNextShifts, readPaidShifts, readRecentShifts } from "@/lib/shifts-read";

type JobRow = JobPayColumns & { id: string; name: string; color: string; weekly_limit_minutes: number | null };
/** How many shifts the Up next card can show (`nextCount` in dashboard-options.ts). */
const NEXT_SHIFTS = 4;
/** The most the Recent shifts card can show (`recentCount`): the canvas needs them all to grow the card. */
const RECENT_SHIFTS = 10;

/**
 * The header meter's numbers, for every signed-in page. One shift query for
 * the current week plus the jobs, both through the RLS client, and the running
 * timer, which the shell adds as it ticks. A failure resolves to null and the
 * header simply draws no meter: the chrome must never take a page down with it.
 */
export async function getWeekMeter(profile: WeekProfile): Promise<WeekMeterSource | null> {
  const countedAt = renderTime();
  try {
    const date = weekStartDateFor(countedAt, profile.time_zone, profile.week_starts_on);
    const [cap, period, timer, clockJobs] = await Promise.all([loadCapWeek(profile.id, profile.time_zone, profile.week_starts_on), loadWeekBreak(profile.id, date), getRunningTimer(profile.id).catch(() => null), loadClockJobs(profile.id)]);
    const limitMinutes = period?.weekly_limit_minutes ?? profile.global_weekly_limit_minutes;
    return { jobs: cap.jobs, limitMinutes, countedAt: countedAt.toISOString(), timer, timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on, clockJobs, openShifts: cap.openShifts };
  } catch {
    return null;
  }
}

type WeekProfile = { id: string; time_zone: string; week_starts_on: number; global_weekly_limit_minutes: number | null };

// The dashboard and shell can share the lookup within a render.
const loadWeekBreak = cache(async (userId: string, date: string) => {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("break_periods").select("id,start_date,end_date,weekly_limit_minutes,label")
    .eq("user_id", userId).lte("start_date", date).gte("end_date", date);
  if (error) throw error;
  return breakPeriodForWeek(data, date);
});

/** The jobs the phone's plus button offers, in the order the Overview lists them. */
async function loadClockJobs(userId: string): Promise<ClockJob[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("jobs").select("id,name,color,weekly_limit_minutes").eq("user_id", userId).is("archived_at", null).order("created_at");
  if (error) throw error;
  return data.map((job) => ({ id: job.id, name: job.name, color: job.color, limitMinutes: job.weekly_limit_minutes }));
}

// The shell and overview use one snapshot, including when a request crosses midnight.
const renderTime = cache(() => new Date());
const loadCapWeek = cache(async (userId: string, timeZone: string, weekStartsOn: number) => {
  const now = renderTime();
  const start = weekStartFor(now, timeZone, weekStartsOn).toISOString();
  const end = weekEndFor(now, timeZone, weekStartsOn).toISOString();
  const supabase = await createServerSupabaseClient();
  const [shifts, timer] = await Promise.all([readCapShifts(supabase, userId, start, end), getRunningTimer(userId)]);
  const timerJob = timer ? { id: timer.jobId, name: timer.jobName, color: timer.jobColor, archived: timer.jobArchived } : undefined;
  const openShifts = shifts.filter((shift) => shift.endsAt > now).map((shift) => ({ id: shift.id, jobId: shift.jobId, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), unpaidBreakMinutes: shift.unpaidBreakMinutes }));
  return { ...summarizeCapWeek(shifts, now, timeZone, weekStartsOn, timerJob), openShifts };
});

export async function getDashboardData(profile: { id: string; email: string; display_name: string | null; time_zone: string; week_starts_on: number; global_weekly_limit_minutes: number | null; dashboard_options?: unknown }): Promise<{ data: DashboardData; milestones: MilestoneFacts; finishedYear: number | null }> {
  const options = dashboardOptionsFor(profile.dashboard_options);
  const now = renderTime();
  const weekStartDate = weekStartDateFor(now, profile.time_zone, profile.week_starts_on);
  const weekEnd = weekEndFor(now, profile.time_zone, profile.week_starts_on);
  const nextWeekStartDate = weekStartDateFor(weekEnd, profile.time_zone, profile.week_starts_on);
  const allocationWindow = monthlyAllocationWindow(now, profile.time_zone);
  // One windowed query answers the week, the six-month chart and the pay
  // periods, so it spans whichever reaches furthest. The pay-period window is
  // wide enough for any schedule's current and previous period (pay-period.ts),
  // which keeps it independent of the jobs query it runs beside.
  const payWindow = payPeriodQueryWindow(now, profile.time_zone);
  const shiftQueryStart = payWindow.start < allocationWindow.start ? payWindow.start : allocationWindow.start;
  const shiftQueryEnd = [weekEnd, allocationWindow.end, payWindow.end].reduce((latest, bound) => bound > latest ? bound : latest);
  const supabase = await createServerSupabaseClient();
  const [jobsResult, shifts, months, recentShifts, next, breakPeriod, weekCap, firstShift] = await Promise.all([
    supabase.from("jobs").select(`id,name,color,weekly_limit_minutes,${JOB_PAY_COLUMNS}`).eq("user_id", profile.id).is("archived_at", null).order("created_at"),
    readPaidShifts(supabase, profile.id, { from: shiftQueryStart, to: shiftQueryEnd }),
    // What can lie outside that window has a small read of its own: every month
    // since the first shift, the last few finished shifts and the next few.
    readMonthTotals(supabase, now, profile.time_zone),
    readRecentShifts(supabase, profile.id, now, profile.time_zone, RECENT_SHIFTS),
    readNextShifts(supabase, profile.id, now, NEXT_SHIFTS),
    loadWeekBreak(profile.id, weekStartDate),
    loadCapWeek(profile.id, profile.time_zone, profile.week_starts_on),
    supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1),
  ]);
  if (firstShift.error) throw firstShift.error;
  if (jobsResult.error) throw jobsResult.error;

  const jobRows = jobsResult.data as JobRow[];
  const week = createTotals();

  shifts.forEach((shift) => {
    // A shift still to come gives no slices: it would end before it starts.
    for (const allocation of allocateShiftMinutes(shift, profile.time_zone, shift.startsAt, shift.endsAt < now ? shift.endsAt : now)) {
      if (allocation.date >= weekStartDate && allocation.date < nextWeekStartDate) addWorkedMinutes(week, allocation.minutes, { id: shift.jobId, name: shift.jobName, color: shift.jobColor }, shift);
    }
  });

  const jobs = allocateWeekMinutes(jobRows.map((job) => ({ id: job.id, name: job.name, color: job.color, weeklyLimitMinutes: job.weekly_limit_minutes })), shifts, now, profile.time_zone, profile.week_starts_on);
  const loggedMinutes = jobs.reduce((total, job) => total + job.usedMinutes, 0);
  const scheduledMinutes = jobs.reduce((total, job) => total + job.scheduledMinutes, 0);
  const historyJobs = new Set(options.historyJobs);
  const filterHistory = jobRows.some((job) => historyJobs.has(job.id));
  const monthlyJobAllocation = buildMonthlyJobAllocation({
    shifts: filterHistory ? shifts.filter((shift) => historyJobs.has(shift.jobId)) : shifts,
    now,
    timeZone: profile.time_zone,
    window: allocationWindow,
  });
  const payPeriods = summarizePayPeriods({ jobs: jobRows.map((job) => ({ id: job.id, name: job.name, color: job.color, schedule: payScheduleFromColumns(job) })), shifts, now, timeZone: profile.time_zone });
  // From the reads above, so an ordinary visit costs nothing more. The page
  // hands them to `MilestoneSlot`, which asks the rest only when there is news.
  const milestones = milestoneFacts({ shifts, readFrom: shiftQueryStart, workedMinutes: months.reduce((total, month) => total + month.minutes, 0), now, timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on });
  const storyYear = storyOnOffer(months, now, profile.time_zone);
  const data: DashboardData = { ...buildDashboardInsights(shifts, now, profile.time_zone, profile.week_starts_on), recentShifts, weekCap, hasAnyShift: firstShift.data.length > 0, viewer: { email: profile.email, name: profile.display_name, timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on }, globalLimitMinutes: breakPeriod?.weekly_limit_minutes ?? profile.global_weekly_limit_minutes, activeBreakLabel: breakPeriod ? breakPeriod.label ?? "Break period" : null, loggedMinutes, scheduledMinutes, jobs, currentShift: next.current, upcomingShifts: next.upcoming, totals: { week: finalizeTotals(week), months }, monthlyJobAllocation, payPeriods, storyYear };
  return { data, milestones, finishedYear: storyYear === finishedYear(now, profile.time_zone) ? storyYear : null };
}
