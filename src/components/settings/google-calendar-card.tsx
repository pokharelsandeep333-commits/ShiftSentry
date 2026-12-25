import Link from "next/link";
import { disconnectGoogleCalendar } from "@/app/actions/calendar";
import { GuideButton, GuideTip } from "@/components/guide/guide";
import { CalendarPickerForm } from "@/components/settings/calendar-picker-form";
import { SettingsSection } from "@/components/settings/settings-section";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { listCalendars } from "@/lib/google/client";
import { getConnectionSummary, withCalendarAccess } from "@/lib/google/connection";

const DESCRIPTION = "Read-only. ShiftSentry warns you when a shift overlaps an event, and never changes your calendar.";

/** A link, not a form: form-action 'self' would block the redirect to Google. */
function ConnectLink({ label }: { label: string }) {
  return <a href="/integrations/google/connect" className={buttonVariants()}>{label}</a>;
}

/** Streams in under Suspense: listing calendars waits on Google, and the rest of Settings -- and its Save -- must not. */
export function GoogleCalendarCardSkeleton({ plain = false }: { plain?: boolean }) {
  return <SettingsSection id="google-calendar" title="Google Calendar" description={DESCRIPTION} plain={plain}>
    <div className="grid gap-3"><div className="skeleton h-5 w-56" /><div className="grid gap-2 sm:grid-cols-2"><div className="skeleton h-12 rounded-xl" /><div className="skeleton h-12 rounded-xl" /></div></div>
  </SettingsSection>;
}

/** Rendered only when the feature flag is on. `switched`: a reconnect just brought another Google account. */
export async function GoogleCalendarCard({ userId, plain = false, switched = false }: { userId: string; plain?: boolean; switched?: boolean }) {
  const summary = await getConnectionSummary(userId);
  // Offering Connect here would tell a connected user to start over.
  if (summary?.status === "unread") return <SettingsSection id="google-calendar" title="Google Calendar" description={DESCRIPTION} status={<Badge variant="muted">Unreachable</Badge>} plain={plain}>
    <p className="text-sm text-[var(--muted-foreground)]">Couldn&apos;t read your Google Calendar connection right now. Your settings are kept; try again in a moment.</p>
  </SettingsSection>;
  const calendars = summary?.status === "active" ? await withCalendarAccess(userId, (token) => listCalendars(token)) : null;
  const needsReconnect = summary?.status === "needs_reconnect" || calendars?.status === "needs_reconnect";
  const status = !summary ? <Badge variant="muted">Not connected</Badge>
    : needsReconnect ? <Badge variant="warning">Needs reconnecting</Badge>
    : calendars?.status === "unavailable" ? <Badge variant="muted">Unreachable</Badge>
    : <Badge variant="success">Connected</Badge>;

  // The tips are about the calendars, so there are none while they can't be read.
  return <SettingsSection id="google-calendar" title="Google Calendar" description={DESCRIPTION} status={<>{status}{(!summary || calendars?.status === "ok") && <GuideButton guide="google" fresh={!summary} />}</>} plain={plain}>
    {!summary ? <div className="grid gap-4">
      <ul className="grid gap-2 text-sm leading-6 text-[var(--muted-foreground)]">
        <li>See your events next to your shifts on the Calendar page.</li>
        <li>Get a warning when a new shift clashes with something you already have.</li>
        <li>Optionally, let a job turn its calendar events into shifts for you.</li>
      </ul>
      <div><ConnectLink label="Connect Google Calendar" /><GuideTip guide="google" step="connect" title="Connect it once" text="Google asks which account, and what ShiftSentry may see. Leave both boxes ticked. It can read your calendar, never change it." /></div>
    </div> : <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5">
        <p className="min-w-0 wrap-anywhere text-sm">Connected as <b className="font-semibold">{summary.googleEmail}</b></p>
        <ActionForm action={disconnectGoogleCalendar}><ConfirmSubmit label="Disconnect" confirmLabel="Disconnect Google Calendar?" variant="outline" size="sm" /></ActionForm>
      </div>
      {switched && !needsReconnect && <div role="note" className="grid gap-1 rounded-xl border px-3.5 py-3 text-sm leading-6">
        <p className="font-semibold">This is a different Google account than before</p>
        <p className="text-[var(--muted-foreground)]">Your synced shifts were kept as ordinary shifts, notes included. Automatic sync is off for every job until you turn it on again.</p>
      </div>}
      {needsReconnect && <div className="grid gap-4">
        <div className="grid gap-2 text-sm leading-6 text-[var(--muted-foreground)]">
          <p>Access was revoked or has expired. Reconnect with the same account to see your events again and keep synced shifts up to date.</p>
          <p>Another Google account works too: your shifts stay, but automatic sync turns off until you turn it on again.</p>
        </div>
        <div><ConnectLink label="Reconnect" /></div>
      </div>}
      {calendars?.status === "unavailable" && <p className="text-sm text-[var(--muted-foreground)]">Couldn&apos;t reach Google Calendar right now. Your settings are kept; try again in a moment.</p>}
      {calendars?.status === "ok" && <CalendarPickerForm calendars={calendars.value} selected={summary.selectedCalendarIds} />}
      <div><p className="text-[13px] leading-5 text-[var(--muted-foreground)]">To have a job&apos;s events become shifts automatically, turn that on in the job&apos;s settings on <Link href="/jobs" className="font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">Jobs</Link>.</p>
      <GuideTip guide="google" step="shifts" title="Events can become shifts" text={<>Each job can turn its events into shifts for you. <Link href="/how-to/job-google" prefetch={false}>Show me on a job</Link></>} next="Done" /></div>
    </div>}
  </SettingsSection>;
}
