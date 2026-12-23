export const metadata = { title: "Edit shift | ShiftSentry" };

import { displayFor } from "@/lib/display-preferences";
import { notFound } from "next/navigation";
import { ShiftEditorPage } from "@/components/shifts/shift-editor-page";
import { UnpaidBreakField } from "@/components/shifts/unpaid-break-field";
import { ShiftForm } from "@/components/shifts/shift-form";
import { requireUser } from "@/lib/auth";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary } from "@/lib/google/connection";
import { stopFollowingGoogle, updateSyncedShift } from "@/app/actions/work";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { must } from "@/lib/must";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { RETURN_PARAM, returnTarget } from "@/lib/return-path";
import { parseShiftDateTimeInput } from "@/lib/shift-date-time";
import { breakThatFits, exactInstant, localReading, localToInstant } from "@/lib/time";
import { resourceIdSchema, timerStartedAtSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Read at request time; a synced shift that has started no longer follows Google. */
function hasStarted(startsAt: string) {
  return Date.parse(startsAt) <= new Date().getTime();
}

type SearchParams = Record<string, string | string[] | undefined>;
const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function EditShiftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const profile = await requireUser();
  const { stamp } = displayFor(profile);
  const calendarCheck = isGoogleCalendarEnabled() && (await getConnectionSummary(profile.id)) !== null;
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // Not a uuid: no such shift, and no reason to send it to Postgres.
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const supabase = await createServerSupabaseClient();
  const [shiftRead, jobsRead] = await Promise.all([
    supabase.from("shifts").select("id,job_id,starts_at,ends_at,unpaid_break_minutes,notes,hourly_rate_cents,tax_rate_basis_points,deductions_snapshot,google_event_id,google_adopted,updated_at").eq("id", id).eq("user_id", profile.id).maybeSingle(),
    supabase.from("jobs").select("id,name,color,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,job_deductions(name,rate_basis_points),archived_at").eq("user_id", profile.id).order("name"),
  ]);
  const shift = must(shiftRead, "the shift");
  if (!shift) notFound();
  const jobs = must(jobsRead, "your jobs");
  const back = returnTarget(single(query[RETURN_PARAM]));

  // The pay the shift was worked at, so the form previews what will actually be
  // saved rather than the job's present rate.
  const paySnapshot = { hourlyRateCents: shift.hourly_rate_cents, taxRateBasisPoints: shift.tax_rate_basis_points, deductions: Array.isArray(shift.deductions_snapshot) ? shift.deductions_snapshot as { name: string; rateBasisPoints: number }[] : [] };

  const selectableJobs = jobs.filter((job) => !job.archived_at || job.id === shift.job_id).map((job) => ({ id: job.id, name: job.name, color: job.color, archived: Boolean(job.archived_at), hourlyRateCents: job.hourly_rate_cents, taxRateBasisPoints: job.tax_rate_basis_points, usualUnpaidBreakMinutes: job.usual_unpaid_break_minutes, deductions: (job.job_deductions ?? []).map((deduction) => ({ name: deduction.name, rateBasisPoints: deduction.rate_basis_points })) }));

  // A synced shift follows its Google event, so here it is read-only apart from
  // its notes and its unpaid break, which its event says nothing about. One the
  // user typed only shares the event: sync never changes it, and unlinking it
  // first keeps the event from coming back as a second shift.
  if (shift.google_event_id) {
    const job = jobs.find((candidate) => candidate.id === shift.job_id);
    const started = hasStarted(shift.starts_at);
    const typed = shift.google_adopted;
    const description = typed
      ? "You typed this shift, so it keeps this job and these times even when its event in Google Calendar changes."
      : started
      ? "This shift has started, so changes in Google Calendar no longer move it. To correct it, stop following Google and edit it here."
      : "This shift follows its event in Google Calendar: change the time there and it updates here on the next sync. Or stop following Google and edit it here.";
    return <ShiftEditorPage back={back} title={typed ? "Edit shift" : "Shift from Google Calendar"}><div className="shift-google-editor grid content-start gap-5">
          <p className="text-sm leading-6 text-[var(--muted-foreground)]">{description}</p><h2 className="font-semibold">{job?.name ?? "Shift"}</h2>
          <p className="text-sm text-[var(--muted-foreground)]">{stamp(shift.starts_at, profile.time_zone, "EEEE, MMM d · h:mm a")} – {stamp(shift.ends_at, profile.time_zone, "h:mm a")}</p>
          <ActionForm action={updateSyncedShift} className="grid gap-4">
            <input type="hidden" name="id" value={shift.id} />
            <input type="hidden" name={RETURN_PARAM} value={back.href} />
            <UnpaidBreakField value={shift.unpaid_break_minutes} />
            <label className="field-label"><span>Notes</span><textarea name="notes" defaultValue={shift.notes ?? ""} maxLength={500} className="field-textarea text-sm" placeholder="Optional notes" /></label>
            <div><SubmitButton label="Save" pendingLabel="Saving…" /></div>
          </ActionForm>
          <ActionForm action={stopFollowingGoogle} className="border-t pt-5">
            <input type="hidden" name="id" value={shift.id} />
            <input type="hidden" name={RETURN_PARAM} value={back.href} />
            <p className="mb-3 text-sm text-[var(--muted-foreground)]">{typed ? "To change the job or times, unlink it from Google first. Its event won't be added as another shift." : "Stop following Google to change the job or times here. Google Calendar will no longer update this shift, and its event won't be added again."}</p>
            <SubmitButton label={typed ? "Unlink from Google and edit here" : "Stop following Google and edit here"} pendingLabel="Updating…" variant="outline" />
          </ActionForm>
        </div></ShiftEditorPage>;
  }

  // Opened from a running timer that adopted this shift (timerEditorHref): the
  // form starts on the clocked times, and saving also stops that timer. Both
  // times must parse, or the stored ones are shown as usual.
  const clockedStart = parseShiftDateTimeInput(single(query.startsAt) ?? "");
  const clockedEnd = parseShiftDateTimeInput(single(query.endsAt) ?? "");
  const timer = timerStartedAtSchema.safeParse(single(query.timer));
  const clocked = clockedStart && clockedEnd && timer.success ? { startsAt: clockedStart.value, endsAt: clockedEnd.value, startsAtExact: single(query.startsAtExact), endsAtExact: single(query.endsAtExact) } : null;
  const [start, end] = [new Date(shift.starts_at), new Date(shift.ends_at)];
  const times = clocked ?? { startsAt: localReading(start, profile.time_zone), endsAt: localReading(end, profile.time_zone), startsAtExact: exactInstant(start, profile.time_zone), endsAtExact: exactInstant(end, profile.time_zone) };

  // Its own break, unless the clocked times are no longer than it: Stop leaves it off then too.
  const clockedMinutes = clocked ? (localToInstant(clocked.endsAt, profile.time_zone, clocked.endsAtExact).getTime() - localToInstant(clocked.startsAt, profile.time_zone, clocked.startsAtExact).getTime()) / 60_000 : null;
  const unpaidBreakMinutes = clockedMinutes !== null && clockedMinutes > 0 ? breakThatFits(shift.unpaid_break_minutes, clockedMinutes) : shift.unpaid_break_minutes;

  return <ShiftEditorPage back={back} title="Edit shift">
    <ShiftForm returnTo={back.href} calendarCheck={calendarCheck} weekStartsOn={profile.week_starts_on} mode="edit" jobs={selectableJobs} timeZone={profile.time_zone} timerStartedAt={clocked && timer.success ? timer.data : undefined} initialShift={{ id: shift.id, jobId: shift.job_id, ...times, unpaidBreakMinutes, notes: shift.notes, paySnapshot, version: shift.updated_at }} />
  </ShiftEditorPage>;
}
