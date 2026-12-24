import type { PayRow } from "@/lib/pay-overview";
import { timesheetHref } from "@/lib/timesheet";

/** The timesheet of the period a paycheck is for. */
export const timesheetFor = ({ job, period }: PayRow) => timesheetHref("/pay-periods/timesheet", { job: job.id, start: period.start, scope: "job" });
/** Green once something is earned, grey until then. */
export const payTone = ({ period }: PayRow) => period.worked.netCents > 0 ? "text-[var(--success-ink)]" : "text-[var(--muted-foreground)]";
