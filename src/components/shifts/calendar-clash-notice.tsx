"use client";

import { useDisplay } from "@/components/display-provider";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck2, TriangleAlert } from "lucide-react";

type Clash = { id: string; title: string; startsAt: string; endsAt: string };
// Each result carries the span it answers, so a result for the previous times
// is never shown against new ones while the next check is in flight.
type ClashState = { span: string } & ({ status: "idle" } | { status: "ok"; clashes: Clash[]; matches: Clash[] } | { status: "needs_reconnect" } | { status: "unavailable" });

/**
 * Asks /integrations/google/clashes about the span once the pickers settle.
 * Half a second of quiet before asking, and every change aborts the request in
 * flight, so typing a time sends one request, not one per keystroke. Advisory
 * only: nothing here touches the form's submission.
 */
export function CalendarClashNotice({ startsAt, endsAt, jobId, timeZone, repeatWeeks }: { startsAt: string | null; endsAt: string | null; jobId: string; timeZone: string; repeatWeeks: number }) {
  const { stamp } = useDisplay();
  const [state, setState] = useState<ClashState>({ span: "", status: "idle" });
  const span = `${startsAt}|${endsAt}|${jobId}`;

  useEffect(() => {
    if (!startsAt || !endsAt) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/integrations/google/clashes?start=${encodeURIComponent(startsAt)}&end=${encodeURIComponent(endsAt)}&job=${encodeURIComponent(jobId)}`, { signal: controller.signal, cache: "no-store" });
        const body = (await response.json()) as { status: string; clashes?: Clash[]; matches?: Clash[] };
        if (body.status === "ok") setState({ span, status: "ok", clashes: body.clashes ?? [], matches: body.matches ?? [] });
        else if (body.status === "needs_reconnect" || body.status === "unavailable") setState({ span, status: body.status });
        else setState({ span, status: "idle" });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) setState({ span, status: "unavailable" });
      }
    }, 500);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [startsAt, endsAt, jobId, span]);

  if (!startsAt || !endsAt || state.span !== span || state.status === "idle") return null;
  if (state.status === "needs_reconnect") return <p className="text-sm text-[var(--muted-foreground)]">Google Calendar needs reconnecting. Clash check is off. <Link href="/settings#google-calendar" className="font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">Settings</Link></p>;
  if (state.status === "unavailable") return <p className="text-sm text-[var(--muted-foreground)]">Couldn&apos;t check Google Calendar right now.</p>;
  const matchNote = state.matches.length > 0 && <p className="shift-check shift-check-quiet"><CalendarCheck2 aria-hidden="true" /><span className="min-w-0">Matches <b className="font-semibold text-[var(--foreground)]">{state.matches[0].title}</b> in your Google Calendar.</span></p>;
  if (state.clashes.length === 0) return matchNote || null;

  const time = (iso: string) => stamp(iso, timeZone, "h:mm a");
  return <>{matchNote}<div role="status" className="shift-check shift-check-warn">
    <TriangleAlert aria-hidden="true" />
    <div className="min-w-0">
      <p className="font-semibold">Overlaps {state.clashes.length === 1 ? "an event" : `${state.clashes.length} events`} in your Google Calendar{repeatWeeks > 1 ? " (checked for the first week)" : ""}:</p>
      <ul className="mt-1">{state.clashes.map((clash) => <li key={clash.id}><b>{clash.title}</b> {time(clash.startsAt)}–{time(clash.endsAt)}</li>)}</ul>
    </div>
  </div></>;
}
