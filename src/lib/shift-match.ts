import type { CalendarEvent } from "./calendar-clash";

/**
 * People keep their work shifts in Google Calendar too, often in the same
 * calendar as their classes. A Google event that *is* one of their ShiftSentry
 * shifts must not be drawn twice or reported as clashing with itself, so this
 * decides when an event and a shift are the same thing:
 *
 *   - its start and its end are each within 15 minutes of the shift's, whatever
 *     the title (a work app's "Shift" or "Work"), or
 *   - it overlaps the shift and the job claims it (`jobForEvent`): its title
 *     contains one of the job's Google keywords (the job's name when unset),
 *     it has the job's Google event colour, or the job claims every event of
 *     the calendar it sits on.
 *
 * All-day and declined events are never a shift. The same claim lets an event
 * with no ShiftSentry shift yet suggest which job to add it as, and decides
 * which events Google sync turns into shifts (google-sync-plan.ts).
 */
export const MATCH_TOLERANCE_MS = 15 * 60_000;

/** Most title keywords one job can have, and the longest the saved list can be (`jobs.google_keyword`'s check). */
export const GOOGLE_KEYWORD_LIMIT = 10;
export const GOOGLE_KEYWORD_MAX_LENGTH = 200;

/**
 * How a job claims Google events. `keyword` is its title keywords, separated
 * by commas ("[Teams], ITS, Help desk"; the job name when unset, never split).
 * `googleColor` claims events given that Google event colour (1-11), for
 * people who colour their work events instead of tagging the title.
 * `calendarId` limits it to one calendar, and `wholeCalendar` makes every
 * timed event of that calendar the job's, whatever the title: a work app's
 * feed titles events by task or place, not by job.
 */
export type JobClaim = { name: string; keyword?: string | null; googleColor?: number | null; calendarId?: string | null; wholeCalendar?: boolean };
export type MatchShift = { id: string; jobName: string; keyword?: string | null; googleColor?: number | null; calendarId?: string | null; wholeCalendar?: boolean; startsAt: string; endsAt: string };
export type MatchJob = JobClaim & { id: string };

/** How far into a title keywords are looked for. */
const TITLE_SEARCH_LENGTH = 500;

/**
 * One job's title keywords, ready to test: `any` finds whether one of them is
 * there, `words` (longest first) which. Built once per keyword list and kept,
 * because a sync or a month of the calendar asks about every event for every
 * job. Keywords only: no event title stays in memory. The oldest lists go when
 * the cache is full.
 */
type KeywordMatcher = { any: RegExp | null; words: { length: number; pattern: RegExp }[] };
const MATCHER_CACHE_SIZE = 500;
const matchers = new Map<string, KeywordMatcher>();

/** One spelling for what looks the same: accents stored as separate marks, and curly apostrophes. */
const plainText = (text: string) => text.normalize("NFC").replace(/[\u2018\u2019\u02BC\uFF07]/g, "'");

/** Scripts written without spaces between words, so a word there has no edge to look for. */
const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\u30FC\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}";
const unspacedFirst = new RegExp(`^[${UNSPACED}]`, "u");
const unspacedLast = new RegExp(`[${UNSPACED}]$`, "u");
/** What may stand beside a word: anything but a letter, a number or a vowel sign, or a letter of an unspaced script. An emoji's own marks are no vowel signs. */
const EDGE = `[^\\p{L}\\p{N}\\p{M}]|[\\uFE00-\\uFE0F\\u20E3${UNSPACED}]`;

/** Whole words, case-insensitive. A vowel sign never comes loose from the letter before it. */
function wordPattern(word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return `${unspacedFirst.test(word) ? "" : `(?:^|${EDGE})`}${escaped}${unspacedLast.test(word) ? "(?!\\p{M})" : `(?:$|${EDGE})`}`;
}
const wordsPattern = (patterns: string[]) => new RegExp(patterns.map((pattern) => `(?:${pattern})`).join("|"), "iu");

function matcherFor(keywords: string[]): KeywordMatcher {
  const key = keywords.join("\n");
  const known = matchers.get(key);
  if (known) return known;
  // Shorter than two characters never matches: a one-letter keyword would claim half a calendar.
  const words = keywords.map((word) => plainText(word.trim())).filter((word) => word.length >= 2).sort((a, b) => b.length - a.length)
    .map((word) => ({ length: word.length, pattern: wordPattern(word) }));
  const matcher: KeywordMatcher = {
    any: words.length ? wordsPattern(words.map((word) => word.pattern)) : null,
    words: words.map((word) => ({ length: word.length, pattern: wordsPattern([word.pattern]) })),
  };
  if (matchers.size >= MATCHER_CACHE_SIZE) matchers.delete(matchers.keys().next().value!);
  matchers.set(key, matcher);
  return matcher;
}

/** The length of the longest of these keywords in the title, as whole words ("TA" in "TA shift", not in "Statistics"), or 0 when none is. */
function longestKeywordIn(title: string, keywords: string[]) {
  const { any, words } = matcherFor(keywords);
  const searched = plainText(title.slice(0, TITLE_SEARCH_LENGTH));
  if (!any?.test(searched)) return 0;
  return words.find((word) => word.pattern.test(searched))?.length ?? 0;
}

/**
 * A job's title keywords: the comma-separated list it saved, or its name when
 * it saved none. The name is never split, since "Sodexo, Inc." is one name.
 */
export function keywordsOf(job: { name: string; keyword?: string | null }) {
  const saved = job.keyword?.trim();
  if (!saved) return [job.name.trim()];
  return saved.split(",").map((word) => word.trim()).filter((word) => word.length > 0).slice(0, GOOGLE_KEYWORD_LIMIT);
}

/**
 * The keyword that keeps finding a job's events after a rename. A name with
 * commas would be split into several, so its longest part stands for it.
 */
export function keywordFromName(name: string) {
  return name.split(",").map((part) => part.trim()).sort((a, b) => b.length - a.length)[0] || null;
}

const keywordMatchLength = (title: string, job: { name: string; keyword?: string | null }) => longestKeywordIn(title, keywordsOf(job));
const distance = (event: CalendarEvent, shift: { startsAt: string; endsAt: string }) => Math.abs(Date.parse(event.startsAt) - Date.parse(shift.startsAt)) + Math.abs(Date.parse(event.endsAt) - Date.parse(shift.endsAt));

const claimsWholeCalendar = (event: CalendarEvent, job: JobClaim) => Boolean(job.wholeCalendar && job.calendarId && event.calendarId === job.calendarId);
const claimsByColor = (event: CalendarEvent, job: JobClaim) => Boolean(job.googleColor && event.colorId === job.googleColor);

type Span = { start: number; end: number };
export const spanOf = (item: { startsAt: string; endsAt: string }): Span => ({ start: Date.parse(item.startsAt), end: Date.parse(item.endsAt) });
/** Both ends within the tolerance: the same shift, whatever the title. */
export const isSameSpan = (a: Span, b: Span) => Math.abs(a.start - b.start) <= MATCH_TOLERANCE_MS && Math.abs(a.end - b.end) <= MATCH_TOLERANCE_MS;

type NamedJob = { name: string; keyword?: string | null };
const titleNamesJob = (event: CalendarEvent, job: NamedJob) => keywordMatchLength(event.title, job) > 0;

/** The spans are compared before the title, so only events near a shift are read for keywords. */
function isCopyOf(event: CalendarEvent, eventSpan: Span, shift: Omit<MatchShift, "id">, shiftSpan: Span, namesJob = titleNamesJob) {
  if (event.allDay || event.declined) return false;
  if (isSameSpan(eventSpan, shiftSpan)) return true;
  // Half-open, like `findClashes`: back to back is not an overlap.
  if (eventSpan.start >= shiftSpan.end || shiftSpan.start >= eventSpan.end) return false;
  const job = { ...shift, name: shift.jobName };
  return claimsByColor(event, job) || claimsWholeCalendar(event, job) || namesJob(event, job);
}

export function isSameShift(event: CalendarEvent, shift: Omit<MatchShift, "id">) {
  return isCopyOf(event, spanOf(event), shift, spanOf(shift));
}

/**
 * The job an event belongs to, or null. A job claims an event from its own
 * calendar (any of `allowedCalendarIds` when it names none; any at all when
 * that is omitted) by any of its keywords as whole words in the title, by the
 * event's Google colour, or by claiming the whole calendar. A keyword claim
 * beats a colour claim, which beats a whole-calendar one, so one calendar can
 * still be split between jobs; among keyword claims the longest matching
 * keyword wins ("Campus desk" over "Desk"). Jobs that claim it equally: the one
 * that already has the event's shift (`currentJobId`) keeps it, so a shift and
 * its pay never move between two jobs with the same keyword; then the name,
 * then the id, so the answer never depends on the order the jobs arrive in.
 */
export function jobForEvent<J extends MatchJob>(event: CalendarEvent, jobs: J[], allowedCalendarIds?: string[], currentJobId?: string): J | null {
  if (event.allDay || event.declined) return null;
  const onCalendar = (job: J) => (job.calendarId ? event.calendarId === job.calendarId : !allowedCalendarIds || allowedCalendarIds.includes(event.calendarId));
  return jobs
    .filter(onCalendar)
    .map((job) => ({ job, keyword: keywordMatchLength(event.title, job), color: claimsByColor(event, job) ? 1 : 0 }))
    .filter(({ job, keyword, color }) => keyword > 0 || color > 0 || claimsWholeCalendar(event, job))
    .sort((a, b) => b.keyword - a.keyword || b.color - a.color || Number(b.job.id === currentJobId) - Number(a.job.id === currentJobId) || a.job.name.localeCompare(b.job.name) || a.job.id.localeCompare(b.job.id))[0]?.job ?? null;
}

/** Event key (`calendarId:id`) → the id of the closest shift it is a copy of. */
export function matchEventsToShifts(events: CalendarEvent[], shifts: MatchShift[]) {
  const matches = new Map<string, string>();
  const spans = shifts.map((shift) => ({ shift, span: spanOf(shift) }));
  for (const event of events) {
    const eventSpan = spanOf(event);
    // One answer per job, however many of its shifts this event overlaps.
    const answers = new Map<string, boolean>();
    const namesJob = (_: CalendarEvent, job: NamedJob) => {
      const key = `${job.keyword ?? ""}\n${job.name}`;
      const known = answers.get(key) ?? titleNamesJob(event, job);
      answers.set(key, known);
      return known;
    };
    let best: MatchShift | null = null;
    for (const { shift, span } of spans) if (isCopyOf(event, eventSpan, shift, span, namesJob) && (!best || distance(event, shift) < distance(event, best))) best = shift;
    if (best) matches.set(`${event.calendarId}:${event.id}`, best.id);
  }
  return matches;
}

/** The job an unmatched event should be added as: the same claim the sync uses (`jobForEvent`). */
export function suggestJob(event: CalendarEvent, jobs: MatchJob[]): MatchJob | null {
  return jobForEvent(event, jobs);
}

const normalKeyword = (word: string) => plainText(word).trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The first other job that looks for one of this job's keywords in a calendar
 * both look in, for the note under the keywords on the job page. An event goes
 * to one job only, so one of the two would never get it.
 */
export function sharedKeyword(job: JobClaim, others: JobClaim[]): { keyword: string; jobName: string } | null {
  const mine = keywordsOf(job).filter((word) => word.length >= 2);
  for (const other of others) {
    if (job.calendarId && other.calendarId && job.calendarId !== other.calendarId) continue;
    const theirs = new Set(keywordsOf(other).map(normalKeyword));
    const keyword = mine.find((word) => theirs.has(normalKeyword(word)));
    if (keyword) return { keyword, jobName: other.name };
  }
  return null;
}
