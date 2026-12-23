import { mergeCalendarResults, normalizeGoogleEvent, type CalendarEvent, type GoogleEventResource } from "@/lib/calendar-clash";
import type { GoogleCalendarConfig } from "./config";
import { readIdTokenEmail } from "./oauth";
import { SyncBudget, SyncBudgetExceeded, SYNC_LIMITS } from "./sync-budget";
import { GOOGLE_READ_LIMITS, readableCalendarIds, settleWithConcurrency } from "./read-budget";

/**
 * Every call to Google, server-side only. Each has a 3 s budget; the pages that
 * use them degrade to "couldn't reach Google" rather than wait. Nothing here
 * logs a token, a code, or an event title.
 */
const TIMEOUT_MS = 3_000;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export class GoogleAuthError extends Error {
  /** invalid_grant: the refresh token is dead, reconnect. expired: one access token was refused; refresh and carry on. */
  constructor(public reason: "invalid_grant" | "expired" | "other") {
    super(`Google token request failed (${reason}).`);
    this.name = "GoogleAuthError";
  }
}

export function classifyTokenError(status: number, body: unknown): "invalid_grant" | "other" {
  return status === 400 && typeof body === "object" && body !== null && (body as { error?: unknown }).error === "invalid_grant" ? "invalid_grant" : "other";
}

async function tokenRequest(params: Record<string, string>) {
  const response = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params), signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new GoogleAuthError(classifyTokenError(response.status, body));
  return body as { access_token: string; expires_in: number; refresh_token?: string; scope?: string; id_token?: string };
}

function expiresAt(seconds: number) {
  return new Date(Date.now() + seconds * 1_000).toISOString();
}

export async function exchangeCode(config: GoogleCalendarConfig, { code, verifier, redirectUri }: { code: string; verifier: string; redirectUri: string }) {
  const body = await tokenRequest({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri, client_id: config.clientId, client_secret: config.clientSecret });
  if (!body.refresh_token) throw new GoogleAuthError("other");
  return { refreshToken: body.refresh_token, accessToken: body.access_token, expiresAt: expiresAt(body.expires_in), scope: body.scope ?? "", email: readIdTokenEmail(body.id_token) };
}

export async function refreshAccessToken(config: GoogleCalendarConfig, refreshToken: string) {
  const body = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret });
  return { accessToken: body.access_token, expiresAt: expiresAt(body.expires_in), refreshToken: body.refresh_token ?? null };
}

export async function revokeToken(token: string) {
  try {
    const response = await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }), signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) console.error("Google token revoke returned", response.status);
  } catch (error) {
    console.error("Google token revoke failed:", error instanceof Error ? error.name : "unknown");
  }
}

async function calendarGet<T>(accessToken: string, path: string, params: Record<string, string>, signal: AbortSignal = AbortSignal.timeout(TIMEOUT_MS)) {
  const url = new URL(`${CALENDAR_API}${path}`);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal, cache: "no-store" });
  // A refused access token is not a revoked grant: clock skew or an early
  // expiry does this too. The refresh that follows decides whether to reconnect.
  if (response.status === 401) throw new GoogleAuthError("expired");
  if (!response.ok) throw new Error(`Calendar API ${path.split("/")[1]} returned ${response.status}`);
  return (await response.json()) as T;
}

export type GoogleCalendarListEntry = { id: string; summary: string; color: string; primary: boolean };

export async function listCalendars(accessToken: string): Promise<GoogleCalendarListEntry[]> {
  const body = await calendarGet<{ items?: { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; primary?: boolean }[] }>(accessToken, "/users/me/calendarList", { minAccessRole: "reader", maxResults: "100", fields: "items(id,summary,summaryOverride,backgroundColor,primary)" });
  // The colour goes into inline styles, so only a plain hex value is accepted from Google.
  return (body.items ?? []).map((item) => ({ id: item.id, summary: item.summaryOverride ?? item.summary ?? item.id, color: /^#[0-9a-f]{6}$/i.test(item.backgroundColor ?? "") ? item.backgroundColor! : "#9486ff", primary: item.primary === true }));
}

const EVENT_FIELDS = "id,recurringEventId,colorId,status,summary,transparency,start,end,attendees(self,responseStatus)";
type EventPage = { items?: GoogleEventResource[]; nextPageToken?: string };

function readEventPage(accessToken: string, calendarId: string, range: { timeMin: string; timeMax: string }, pageSize: number, pageToken?: string, signal?: AbortSignal) {
  return calendarGet<EventPage>(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events`, {
    timeMin: range.timeMin,
    timeMax: range.timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(pageSize),
    fields: `items(${EVENT_FIELDS}),nextPageToken`,
    ...(pageToken ? { pageToken } : {}),
  }, signal);
}

const readableEvents = (page: EventPage, calendarId: string, timeZone: string) => (page.items ?? []).map((item) => normalizeGoogleEvent(item, calendarId, timeZone)).filter((event): event is CalendarEvent => event !== null);

/**
 * Events to show. One page per calendar answers nearly every call; `morePages`
 * lets the whole call read that many further ones, so a full month does not
 * lose its last days. A further page that fails keeps the ones before it.
 */
export async function listEvents(accessToken: string, calendarIds: string[], range: { timeMin: string; timeMax: string }, timeZone: string, { pageSize = 50, morePages = 0 } = {}): Promise<CalendarEvent[]> {
  let left = morePages;
  const calendars = await settleWithConcurrency(readableCalendarIds(calendarIds), GOOGLE_READ_LIMITS.concurrency, async (calendarId) => {
    let page = await readEventPage(accessToken, calendarId, range, pageSize);
    const events = readableEvents(page, calendarId, timeZone);
    while (page.nextPageToken && left > 0) {
      left -= 1;
      const next = await readEventPage(accessToken, calendarId, range, pageSize, page.nextPageToken).catch(() => null);
      if (!next) break;
      page = next;
      events.push(...readableEvents(page, calendarId, timeZone));
    }
    return events;
  });
  return mergeCalendarResults(calendars, (reason) => reason instanceof GoogleAuthError);
}

/** Calendar id → colour, with Google's "primary" alias pointing at the primary calendar's colour. */
export function calendarColorMap(calendars: GoogleCalendarListEntry[]) {
  const colors = new Map(calendars.map((calendar) => [calendar.id, calendar.color]));
  const primary = calendars.find((calendar) => calendar.primary);
  if (primary) colors.set("primary", primary.color);
  return colors;
}

/**
 * What one sync run knows of Google. `failedCalendarIds` were not read to the
 * end. Their events here are real, but one that is missing may just be unread;
 * `readUntil` says up to which start time a calendar was read, if at all.
 */
export type SyncSnapshot = { events: CalendarEvent[]; failedCalendarIds: string[]; readUntil: Record<string, string> };

/**
 * Events for a sync run, soonest first, the calendars taking turns page by page
 * so a very full one cannot keep the others from being read. Every copy of an
 * invite that sits on several calendars is kept: which one counts depends on
 * the jobs. An auth failure, or no calendar answering at all, fails the call.
 */
export async function listEventsForSync(accessToken: string, calendarIds: string[], range: { timeMin: string; timeMax: string }, timeZone: string, budget = new SyncBudget()): Promise<SyncSnapshot> {
  const calendars = [...new Set(calendarIds)].map((id) => ({ id, events: [] as CalendarEvent[], state: "open" as "open" | "read" | "failed", pageToken: undefined as string | undefined, answered: false }));
  // Small enough that every calendar's first page fits in the event limit.
  const pageSize = Math.max(100, Math.min(250, Math.floor(SYNC_LIMITS.events / Math.max(1, calendars.length))));
  let failure: unknown = null;
  for (;;) {
    const open = calendars.filter((calendar) => calendar.state === "open");
    if (open.length === 0 || !budget.canReadPage()) break;
    const pages = await settleWithConcurrency(open, SYNC_LIMITS.concurrency, async (calendar) => {
      const page = await readEventPage(accessToken, calendar.id, range, pageSize, calendar.pageToken, budget.pageSignal());
      budget.recordEvents(page.items?.length ?? 0);
      calendar.events.push(...readableEvents(page, calendar.id, timeZone));
      calendar.answered = true;
      calendar.pageToken = page.nextPageToken;
      if (!page.nextPageToken) calendar.state = "read";
    });
    for (const [index, page] of pages.entries()) {
      if (page.status === "fulfilled" || page.reason instanceof SyncBudgetExceeded) continue;
      if (page.reason instanceof GoogleAuthError) throw page.reason;
      open[index].state = "failed";
      failure ??= page.reason;
    }
  }
  if (calendars.length > 0 && !calendars.some((calendar) => calendar.answered)) throw failure ?? new SyncBudgetExceeded();

  const unfinished = calendars.filter((calendar) => calendar.state !== "read");
  return {
    events: calendars.flatMap((calendar) => calendar.events),
    failedCalendarIds: unfinished.map((calendar) => calendar.id),
    readUntil: Object.fromEntries(unfinished.flatMap((calendar) => { const last = calendar.events.at(-1); return last ? [[calendar.id, last.startsAt]] : []; })),
  };
}

/**
 * One event by id: whether an event missing from a sync fetch is really gone.
 * Deleted (404/410) or cancelled is "gone"; anything unreadable throws, so the
 * caller keeps the shift rather than guessing.
 */
export async function getEvent(accessToken: string, calendarId: string, eventId: string, timeZone: string, budget?: SyncBudget): Promise<CalendarEvent | "gone"> {
  const url = new URL(`${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
  url.search = new URLSearchParams({ fields: EVENT_FIELDS }).toString();
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: budget?.requestSignal() ?? AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (response.status === 404 || response.status === 410) return "gone";
  if (response.status === 401) throw new GoogleAuthError("expired");
  if (!response.ok) throw new Error(`Calendar API event returned ${response.status}`);
  const body = (await response.json()) as GoogleEventResource;
  if (body.status === "cancelled") return "gone";
  const event = normalizeGoogleEvent(body, calendarId, timeZone);
  if (!event) throw new Error("Calendar API event could not be read");
  return event;
}
