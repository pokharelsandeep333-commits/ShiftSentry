import Link from "next/link";
import { archiveJob, deleteJob, unarchiveJob } from "@/app/actions/work";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import { JobGoogleForm } from "@/components/jobs/job-google-form";
import { JobSettings } from "@/components/jobs/job-settings";
import { JobAvatar } from "@/components/jobs/job-summary";
import { SettingsCard } from "@/components/jobs/settings-card";
import { SavedToast } from "@/components/saved-toast";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { guideHref } from "@/lib/page-guides";
import type { JobPayColumns } from "@/lib/pay-period";
import type { OlderPay } from "@/lib/planned-pay";
import type { JobClaim } from "@/lib/shift-match";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";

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
 * One job's page to change it. An active job gets its settings with a pay stub
 * beside them (`JobSettings`), then the cards that save on their own: Google
 * Calendar, and archiving, which returns to the list the job just left. An
 * archived job shows only Restore and, when it has no shifts, Delete.
 *
 * The page (`/jobs/[id]/settings`) loads the data; this only draws it.
 * `googleCalendars` is null when Google is off or not connected, and an empty
 * list when connected but unreachable, or when neither could be read.
 * `otherJobs` are the other active jobs. `payNew`: no job of the account has a
 * pay schedule yet. `justAdded`: this is its first job, created a moment ago.
 * `olderPay`: planned shifts still at other pay than the job has now.
 */
export function JobEditor({ archivedOn, job, googleOn, googleCalendars, otherJobs, today, savedMessage, payNew = false, justAdded = false, olderPay = [] }: { archivedOn: string | null; job: EditorJob; googleOn: boolean; googleCalendars: { id: string; summary: string; primary: boolean }[] | null; otherJobs: JobClaim[]; today: string; savedMessage?: string; payNew?: boolean; justAdded?: boolean; olderPay?: OlderPay[] }) {
  const shifts = job.shifts[0]?.count ?? 0;

  if (job.archived_at) return <>
    {savedMessage && <SavedToast message={savedMessage} />}
    <div className="max-w-3xl">
      <BackToJobs />
      <div className="mb-5 flex min-h-13 min-w-0 items-center gap-3.5 sm:min-h-14">
        <JobAvatar name={job.name} color={job.color} muted />
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight wrap-anywhere sm:text-[1.75rem]">{job.name}</h1>
          <Badge variant="muted">Archived</Badge>
        </div>
      </div>
    </div>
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
    {savedMessage && <SavedToast message={savedMessage} stay />}
    <JobSettings job={job} shifts={shifts} today={today} payNew={payNew} justAdded={justAdded} olderPay={olderPay}>
      {googleOn && (googleCalendars
        ? <JobGoogleForm jobId={job.id} jobName={job.name} keyword={job.google_keyword} googleColor={job.google_color} calendarId={job.google_calendar_id} wholeCalendar={job.google_whole_calendar} sync={job.google_sync} calendars={googleCalendars} otherJobs={otherJobs} />
        : <SettingsCard id="google-calendar" title="Google Calendar" hint={<>Connect Google Calendar in <Link href={guideHref("/settings#google-calendar", "google")} className={linkClass}>Settings</Link> first. Then you can have this job&apos;s events added as shifts automatically.</>} />)}
      <SettingsCard id="archive" title="Archive this job" danger hint="Hides it from earnings reports and new shifts. Saved shifts still count toward your overall weekly limit. You can restore it from Jobs, and delete it there once it has no shifts.">
        <ActionForm action={archiveJob}><input type="hidden" name="id" value={job.id} /><ConfirmSubmit label="Archive" confirmLabel="Archive job?" variant="outline" className="h-11 sm:h-10" /></ActionForm>
      </SettingsCard>
    </JobSettings>
  </>;
}
