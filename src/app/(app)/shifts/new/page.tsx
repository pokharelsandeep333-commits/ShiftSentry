export const metadata = { title: "New shift | ShiftSentry" };

import { ShiftEditorPage } from "@/components/shifts/shift-editor-page";
import { ADD_SHIFT_INTRO } from "@/components/shifts/shift-editor-skeleton";
import { FirstStepTile } from "@/components/first-step";
import { GuideButton, GuideProvider } from "@/components/guide/guide";
import { formatInTimeZone } from "date-fns-tz";
import { ShiftForm, type LastTimes, type ShiftFormJob } from "@/components/shifts/shift-form";
import { requireUser } from "@/lib/auth";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary } from "@/lib/google/connection";
import { must } from "@/lib/must";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { validDate } from "@/lib/calendar-range";
import { guideAt } from "@/lib/page-guides";
import { RETURN_PARAM, returnTarget } from "@/lib/return-path";
import { parseShiftDateTimeInput } from "@/lib/shift-date-time";
import { readUnpaidBreak } from "@/lib/unpaid-break";
import { timerStartedAtSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Prefill from a "Duplicate" link or an empty hour on the calendar. Every field
 * is treated as untrusted URL input: both timestamps have to parse, and a job,
 * when one is named, has to be one of the viewer's active jobs -- otherwise the
 * form opens blank. The calendar names no job, so the first active job is used.
 * Without an unpaid break in the link, the job's usual one is filled in.
 */
function prefillFromQuery(params: SearchParams, jobs: ShiftFormJob[]) {
  const jobId = single(params.jobId) ?? jobs[0]?.id;
  const startsAt = parseShiftDateTimeInput(single(params.startsAt) ?? "");
  const endsAt = parseShiftDateTimeInput(single(params.endsAt) ?? "");
  if (!jobId || !jobs.some((job) => job.id === jobId) || !startsAt || !endsAt) return undefined;
  return { jobId, startsAt: startsAt.value, endsAt: endsAt.value, startsAtExact: single(params.startsAtExact), endsAtExact: single(params.endsAtExact), unpaidBreakMinutes: readUnpaidBreak(single(params.unpaidBreak)) ?? undefined, notes: (single(params.notes) ?? "").slice(0, 500) || null };
}

export default async function NewShiftPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const profile = await requireUser();
  const calendarCheck = isGoogleCalendarEnabled() && (await getConnectionSummary(profile.id)) !== null;
  const supabase = await createServerSupabaseClient();
  const [jobsRead, { data: recent }, { data: any }, params] = await Promise.all([
    supabase.from("jobs").select("id,name,color,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,job_deductions(name,rate_basis_points)").eq("user_id", profile.id).is("archived_at", null).order("name"),
    // The latest shifts already worked, newest first, for "Same as last time".
    // Only a shortcut: if this read fails, the form opens without it.
    supabase.from("shifts").select("job_id,starts_at,ends_at,unpaid_break_minutes").eq("user_id", profile.id).lte("starts_at", new Date().toISOString()).order("starts_at", { ascending: false }).limit(100),
    // Whether this is the account's first shift, planned ones counted. The tips are only an extra too.
    supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1),
    searchParams,
  ]);
  const selectableJobs: ShiftFormJob[] = must(jobsRead, "your jobs").map((job) => ({ id: job.id, name: job.name, color: job.color, hourlyRateCents: job.hourly_rate_cents, taxRateBasisPoints: job.tax_rate_basis_points, usualUnpaidBreakMinutes: job.usual_unpaid_break_minutes, deductions: (job.job_deductions ?? []).map((deduction) => ({ name: deduction.name, rateBasisPoints: deduction.rate_basis_points })) }));
  const initialShift = prefillFromQuery(params, selectableJobs);
  const initialJobId = selectableJobs.find((job) => job.id === single(params.jobId))?.id;
  const initialDate = validDate(single(params.date)) ?? undefined;
  // Opened from a running timer: saving also stops it (createShift checks the
  // value names the timer that is still running, so a stale link stops nothing).
  const timer = timerStartedAtSchema.safeParse(single(params.timer));
  const timerStartedAt = initialShift && timer.success ? timer.data : undefined;
  const lastTimes: Record<string, LastTimes> = {};
  for (const shift of recent ?? []) {
    lastTimes[shift.job_id] ??= { start: formatInTimeZone(shift.starts_at, profile.time_zone, "HH:mm"), end: formatInTimeZone(shift.ends_at, profile.time_zone, "HH:mm"), unpaidBreakMinutes: shift.unpaid_break_minutes };
  }

  const back = returnTarget(single(params[RETURN_PARAM]));
  const first = any?.length === 0;

  if (!selectableJobs.length) return <ShiftEditorPage back={back} title="Add shift">
    <FirstStepTile title="A job comes first" text="Every shift belongs to a job, which holds its pay. Just a name and hourly rate." href="/jobs/new" action="Add a job" />
  </ShiftEditorPage>;
  return <GuideProvider start={first && !initialShift ? guideAt("shift") : null}>
    <ShiftEditorPage back={back} title="Add shift" description={<>{ADD_SHIFT_INTRO} <GuideButton inline guide="shift" /></>}>
      <ShiftForm first={first} returnTo={back.href} calendarCheck={calendarCheck} lastTimes={lastTimes} weekStartsOn={profile.week_starts_on} mode="create" jobs={selectableJobs} timeZone={profile.time_zone} initialShift={initialShift} initialDate={initialDate} initialJobId={initialJobId} timerStartedAt={timerStartedAt} />
    </ShiftEditorPage>
  </GuideProvider>;
}
