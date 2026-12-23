import Link from "next/link";
import { archiveJob, deleteJob, deleteJobDeduction, unarchiveJob } from "@/app/actions/work";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import { AddDeductionForm, JobDetailsForm } from "@/components/jobs/job-forms";
import { JobGoogleForm } from "@/components/jobs/job-google-form";
import { JobTabs } from "@/components/jobs/job-tabs";
import { JobAvatar, formatPercent, takeHomePerHourCents, withheldBasisPoints } from "@/components/jobs/job-summary";
import { SavedToast } from "@/components/saved-toast";
import { SettingRow } from "@/components/settings/setting-row";
import { SettingsSection } from "@/components/settings/settings-section";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatCents } from "@/lib/earnings";
import { jobFormValues } from "@/lib/form-values";
import type { JobPayColumns } from "@/lib/pay-period";
import type { JobClaim } from "@/lib/shift-match";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 px-3 py-3.5 sm:px-5">
    <dt className="text-xs text-[var(--muted-foreground)]">{label}</dt>
    <dd className="mt-1 text-lg font-semibold tabular-nums tracking-tight wrap-anywhere">{value}</dd>
  </div>;
}

export type EditorJob = JobPayColumns & {
  id: string;
  name: string;
  color: string;
  archived_at: string | null;
  weekly_limit_minutes: number | null;
  hourly_rate_cents: number;
  tax_rate_basis_points: number;
  usual_unpaid_break_minutes: number;
  google_keyword: string | null;
  google_color: number | null;
  google_calendar_id: string | null;
  google_whole_calendar: boolean;
  google_sync: boolean;
  job_deductions: { id: string; name: string; rate_basis_points: number }[];
  shifts: { count: number }[];
};

/**
 * One job, edited in sections: details and pay (one form, because the action
 * validates the tax rate against the deductions), deductions, Google Calendar,
 * and archiving. Each mutation redirects back to this tab with its
 * `?saved=` slug, except archiving, which returns to the list the job just left.
 * An archived job shows only Restore and, when it has no shifts, Delete.
 *
 * The page (`/jobs/[id]/settings`) loads the data; this only draws it.
 * `googleCalendars` is null when Google is off or not connected, and an empty
 * list when connected but unreachable, or when neither could be read.
 * `otherJobs` are the other active jobs.
 */
export function JobEditor({ archivedOn, job, googleOn, googleCalendars, otherJobs, today, savedMessage }: { archivedOn: string | null; job: EditorJob; googleOn: boolean; googleCalendars: { id: string; summary: string; primary: boolean }[] | null; otherJobs: JobClaim[]; today: string; savedMessage?: string }) {
  const shifts = job.shifts[0]?.count ?? 0;
  const deductionTotal = job.job_deductions.reduce((total, deduction) => total + deduction.rate_basis_points, 0);

  // A compact title row, sized like a record's page rather than a hero: the
  // job's colour tile, its name, and (until it has shifts) the one next step.
  const header = <div className="max-w-3xl">
    <BackToJobs />
    <div className="mb-5 flex min-h-13 flex-wrap items-center gap-x-4 gap-y-3 sm:min-h-14">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <JobAvatar name={job.name} color={job.color} muted={Boolean(job.archived_at)} />
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display [overflow-wrap:anywhere] text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{job.name}</h1>
          {job.archived_at && <Badge variant="muted">Archived</Badge>}
        </div>
      </div>
      {!job.archived_at && shifts === 0 && <Link href={`/shifts/new?jobId=${encodeURIComponent(job.id)}`} className={buttonVariants()}>Plan your first shift</Link>}
    </div>
  </div>;

  if (job.archived_at) return <>
    {savedMessage && <SavedToast message={savedMessage} />}
    {header}
    <Card className="grid max-w-3xl gap-4 p-5 sm:p-6">
      <p className="text-sm leading-6 text-[var(--muted-foreground)]">This job was archived on {archivedOn}. Its saved shifts still count toward your overall weekly limit. Its earnings are excluded from the dashboard. Restore it to edit it or log shifts against it again.</p>
      <div className="flex flex-wrap items-center gap-3">
        <ActionForm action={unarchiveJob}><input type="hidden" name="id" value={job.id} /><Button>Restore job</Button></ActionForm>
        {shifts ? <p className="text-xs text-[var(--muted-foreground)]">It has {shifts} shift{shifts === 1 ? "" : "s"}, so it can&apos;t be deleted.</p>
          : <ActionForm action={deleteJob}><input type="hidden" name="id" value={job.id} /><ConfirmSubmit label="Delete" confirmLabel="Delete job?" variant="outline" /></ActionForm>}
      </div>
    </Card>
  </>;

  return <>
    {savedMessage && <SavedToast message={savedMessage} />}
    {header}
    <JobTabs id={job.id} current="settings" />

    <dl className="mb-6 grid max-w-3xl grid-cols-[1fr_1.3fr_0.8fr] divide-x sm:grid-cols-3 rounded-2xl border bg-[var(--card)]">
      <Stat label="Hourly rate" value={formatCents(job.hourly_rate_cents)} />
      <Stat label="Take-home/hr" value={`≈ ${formatCents(takeHomePerHourCents(job))}`} />
      <Stat label="Shifts" value={String(shifts)} />
    </dl>

    <div className="grid max-w-3xl gap-6">
      <SettingsSection id="details" title="Details and pay" description="Name, color, pay, weekly limit, usual unpaid break and pay period. Pay changes apply to shifts you add from now on.">
        <JobDetailsForm id={job.id} initial={jobFormValues(job)} today={today} />
      </SettingsSection>

      <SettingsSection id="deductions" title="Deductions" description="Percentages taken from gross pay, like retirement or union dues. Like the rate, they apply to shifts you add from now on.">
        <div className="grid gap-5">
          <div className="divide-y">
            {job.job_deductions.map((deduction) => <SettingRow key={deduction.id} label={deduction.name} hint={`${formatPercent(deduction.rate_basis_points)} of gross pay`} wide>
              <ActionForm action={deleteJobDeduction}><input type="hidden" name="id" value={deduction.id} /><Button size="sm" variant="outline" aria-label={`Remove ${deduction.name}`}>Remove</Button></ActionForm>
            </SettingRow>)}
            <SettingRow label="Withheld in total" hint={<>Tax {formatPercent(job.tax_rate_basis_points)}{deductionTotal ? <> + deductions {formatPercent(deductionTotal)}</> : null}. Together they can&apos;t pass 100%.</>} wide>
              <p className="font-display text-lg font-semibold sm:text-right">{formatPercent(withheldBasisPoints(job))}</p>
            </SettingRow>
          </div>
          <div className="border-t pt-5"><AddDeductionForm jobId={job.id} /></div>
        </div>
      </SettingsSection>

      {googleOn && <SettingsSection id="google-calendar" title="Google Calendar" description="Which of your calendar events are this job's shifts, and whether they become shifts on their own.">
        {googleCalendars ? <JobGoogleForm jobId={job.id} jobName={job.name} keyword={job.google_keyword} googleColor={job.google_color} calendarId={job.google_calendar_id} wholeCalendar={job.google_whole_calendar} sync={job.google_sync} calendars={googleCalendars} otherJobs={otherJobs} />
          : <p className="text-sm leading-6 text-[var(--muted-foreground)]">Connect Google Calendar in <Link href="/settings#google-calendar" className={linkClass}>Settings</Link> first. Then you can have this job&apos;s events added as shifts automatically.</p>}
      </SettingsSection>}

      <SettingsSection id="archive" title="Archive this job" description="Saved shifts still count toward your overall weekly limit. Archiving hides this job from earnings reports and new shifts. You can restore it from Jobs." danger>
        <SettingRow label="Archive" hint="To delete a job, archive it first. It can be deleted once it has no shifts." wide>
          <ActionForm action={archiveJob}><input type="hidden" name="id" value={job.id} /><ConfirmSubmit label="Archive" confirmLabel="Archive job?" variant="outline" size="sm" /></ActionForm>
        </SettingRow>
      </SettingsSection>
    </div>
  </>;
}
