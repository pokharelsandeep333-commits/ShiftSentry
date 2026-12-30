import { UNPAID_BREAK_CHOICES, UNPAID_BREAK_TOO_LONG } from "@/lib/unpaid-break";
import { z } from "zod";
import { WEEK_NOTE_MAX } from "./week-notes";
import { GAME_SETTINGS_BOUNDS, IMPOSTER_HINTS, WORD_DIFFICULTIES, normalizeGameCode } from "@/lib/game";
import { PAY_FREQUENCIES, isCalendarDate } from "@/lib/pay-period";
import { MAX_WEEKLY_HOURS, WEEKLY_LIMIT_MESSAGE } from "@/lib/weekly-limit";
import { GOOGLE_KEYWORD_LIMIT, GOOGLE_KEYWORD_MAX_LENGTH } from "@/lib/shift-match";

export const resourceIdSchema = z.string().uuid("Invalid resource identifier.");

const WEEK_START_MESSAGE = "Choose the day your week starts.";
export const weekStartsOnSchema = z.coerce.number({ error: WEEK_START_MESSAGE }).int(WEEK_START_MESSAGE).min(0, WEEK_START_MESSAGE).max(6, WEEK_START_MESSAGE);

/** A weekly limit in minutes. The forms ask for hours, so the message speaks of hours. */
const weeklyLimit = z.coerce.number({ error: WEEKLY_LIMIT_MESSAGE }).int(WEEKLY_LIMIT_MESSAGE).min(1, WEEKLY_LIMIT_MESSAGE).max(MAX_WEEKLY_HOURS * 60, WEEKLY_LIMIT_MESSAGE).nullable().optional();

function breakDate(message: string) {
  return z.string({ error: message }).refine((value) => !value.startsWith("0000-") && isCalendarDate(value), message);
}

export const plannedPaySchema = z.object({ jobId: resourceIdSchema, from: breakDate("Choose the day the new pay starts.") });

export const breakPeriodSchema = z.object({
  startDate: breakDate("Enter a valid start date."),
  endDate: breakDate("Enter a valid end date."),
  weeklyLimitMinutes: z.number({ error: "Enter a weekly break limit." }).int().min(1, "The limit must be at least one minute.").max(MAX_WEEKLY_HOURS * 60, `The limit can't be more than ${MAX_WEEKLY_HOURS} hours, a whole week.`),
  label: z.string().trim().max(100, "Use 100 characters or fewer for the label."),
}).refine(({ startDate, endDate }) => startDate <= endDate, {
  message: "End date must be on or after the start date.",
  path: ["endDate"],
});

export const breakPeriodConfirmationSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const breakPeriodImpactWeeksSchema = z.array(z.object({
  week_start: z.string(),
  scheduled_minutes: z.number().int(),
  cap_minutes: z.number().int(),
})).min(1);

const TIME_ZONE_MESSAGE = "Choose a time zone from the list.";

export const profileSettingsSchema = z.object({
  displayName: z.string().trim().max(100, "Use 100 characters or fewer for your name.").optional(),
  timeZone: z.string({ error: TIME_ZONE_MESSAGE }).trim().min(1, TIME_ZONE_MESSAGE).max(100, TIME_ZONE_MESSAGE).refine((value) => {
    try { Intl.DateTimeFormat(undefined, { timeZone: value }); return true; } catch { return false; }
  }, TIME_ZONE_MESSAGE),
  weekStartsOn: weekStartsOnSchema,
  globalWeeklyLimitMinutes: weeklyLimit,
});

const unpaidBreak = z.literal(UNPAID_BREAK_CHOICES, "Choose one of the unpaid breaks.");

export const jobSchema = z.object({
  name: z.string().trim().min(1, "Job name is required.").max(80, "Use 80 characters or fewer for the job name."),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use a six-character hex color."),
  weeklyLimitMinutes: weeklyLimit,
  hourlyRateCents: z.coerce.number().int().min(0).max(1_000_000, "The hourly rate can't be more than $10,000."),
  taxRateBasisPoints: z.coerce.number().int().min(0).max(10_000),
  usualUnpaidBreakMinutes: unpaidBreak,
});

export const deductionSchema = z.object({
  jobId: z.string().uuid(),
  name: z.string().trim().min(1, "Deduction name is required.").max(80, "Use 80 characters or fewer for the name."),
  rateBasisPoints: z.coerce.number().int().min(1, "Enter a rate above 0%.").max(10_000),
});

/**
 * A form posts each line break as two characters (CRLF) while the textarea
 * counts one, so a note is folded to LF before its length is checked, or one
 * that fits on screen would be refused.
 */
export function foldNewlines(text: string) {
  return text.replace(/\r\n?/g, "\n");
}

/** Matches `shifts.notes`'s check. */
export const SHIFT_NOTE_MAX = 500;

/** Matches `shifts_date_range`. */
const SHIFT_DATE_RANGE = [new Date("1900-01-01T00:00:00Z"), new Date("2200-01-01T00:00:00Z")];

export const shiftSchema = z.object({
  jobId: z.string({ error: "Choose one of your jobs." }).uuid("Choose one of your jobs."),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  unpaidBreakMinutes: unpaidBreak,
  notes: z.string().overwrite(foldNewlines).trim().max(SHIFT_NOTE_MAX, `Keep the note to ${SHIFT_NOTE_MAX} characters or fewer.`).optional(),
}).refine((shift) => shift.endsAt > shift.startsAt, {
  message: "End time must be after start time.",
  path: ["endsAt"],
}).refine((shift) => shift.endsAt.getTime() - shift.startsAt.getTime() <= 24 * 60 * 60 * 1000, {
  message: "A shift cannot exceed 24 hours.",
  path: ["endsAt"],
}).refine((shift) => shift.startsAt >= SHIFT_DATE_RANGE[0] && shift.endsAt < SHIFT_DATE_RANGE[1], {
  message: "Enter a date between 1900 and 2199.",
  path: ["startsAt"],
}).refine((shift) => shift.unpaidBreakMinutes === 0 || shift.endsAt.getTime() - shift.startsAt.getTime() > shift.unpaidBreakMinutes * 60_000, {
  message: UNPAID_BREAK_TOO_LONG,
  path: ["unpaidBreakMinutes"],
});

/**
 * A running timer's `started_at` exactly as PostgREST returned it, carried
 * through a form or link and matched back with `.eq("started_at", …)`. Kept as
 * the original string because it has microseconds, which a JS Date would drop
 * and the equality would then miss.
 */
export const timerStartedAtSchema = z.string().max(40).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/).refine((value) => !Number.isNaN(Date.parse(value)));

/**
 * An invite code as typed. Validated before it reaches the database rather than
 * after, so a mistyped character is answered by the form instead of by
 * `join_game_room` reporting that no such game exists -- which is true but reads
 * as "the game is gone" when the real problem is a typo.
 */
export const gameCodeSchema = z.string()
  .trim()
  .refine((value) => normalizeGameCode(value) !== null, "A game code is six characters, like 7KQ2MP.")
  .transform((value) => normalizeGameCode(value) as string);

/**
 * The name on your seat, set from inside the lobby. Required here because the
 * only way to reach this is the rename control: the create and join paths send
 * nothing and let the database fall back to the profile name.
 */
export const gameSeatNameSchema = z.string().trim()
  .min(1, "Enter a name.")
  .max(40, "Keep it under 40 characters.");

export const gameRoomSettingsSchema = z.object({
  roomId: z.string().uuid(),
  imposterHint: z.enum(IMPOSTER_HINTS),
  hideRoles: z.boolean(),
  imposterFinalGuess: z.boolean(),
  imposterCount: z.coerce.number().int()
    .min(GAME_SETTINGS_BOUNDS.imposterCount.min)
    .max(GAME_SETTINGS_BOUNDS.imposterCount.max),
  cluePasses: z.coerce.number().int()
    .min(GAME_SETTINGS_BOUNDS.cluePasses.min)
    .max(GAME_SETTINGS_BOUNDS.cluePasses.max),
  maxPlayers: z.coerce.number().int()
    .min(GAME_SETTINGS_BOUNDS.maxPlayers.min)
    .max(GAME_SETTINGS_BOUNDS.maxPlayers.max),
  banRepeatClues: z.boolean(),
  discussionPhase: z.boolean(),
  wordDifficulty: z.enum(WORD_DIFFICULTIES),
  categoryFilter: z.string().trim().min(2).max(40).nullable(),
}).refine((settings) => !settings.hideRoles || settings.imposterHint === "DECOY", {
  // Mirrors game_rooms_hide_roles_needs_decoy. The form keeps the two in step as
  // you change them, so reaching this means the request did not come from it.
  message: "Roles can only be hidden when the imposter gets a decoy word.",
  path: ["hideRoles"],
});

/**
 * A clue is deliberately short. The game is one word each; a cap of 40 leaves
 * room for "smells like autumn" without letting anyone paste a paragraph that
 * describes the answer outright.
 */
export const gameClueSchema = z.string().trim()
  .min(1, "Enter a clue.")
  .max(40, "Keep your clue under 40 characters.");

export const gameGuessSchema = z.string().trim()
  .min(1, "Enter the word you think it was.")
  .max(40, "That is longer than any word in the game.");

/**
 * A job's Google Calendar settings. An empty keyword means "use the job name";
 * an empty colour means "colour is not used"; an empty calendar means "any
 * selected calendar"; the sync checkbox is absent
 * from the form data when unticked.
 */
const optionalTrimmed = (max: number) => z.preprocess((value) => (typeof value === "string" && value.trim() ? value.trim() : null), z.string().max(max).nullable());
/** Shown when the primary calendar is chosen for "every event is a shift": it holds classes and the rest of a life too. */
export const WHOLE_PRIMARY_CALENDAR_MESSAGE = "Your primary calendar has more than shifts in it. Choose a calendar used only for this job, or use a title keyword.";

/**
 * Title keywords, comma-separated. Blank pieces are dropped and the rest saved
 * as "a, b, c", so what the form shows back is tidy; none at all means "use
 * the job name". Each must be 2 characters or more, the shortest that matching
 * (`longestKeywordIn` in shift-match.ts) accepts.
 */
const googleKeywords = z.preprocess(
  (value) => {
    const words = typeof value === "string" ? value.split(",").map((word) => word.trim()).filter((word) => word.length > 0) : [];
    return words.length ? words : null;
  },
  z.array(z.string()).nullable()
    .refine((words) => words === null || words.every((word) => word.length >= 2), "Each keyword needs at least 2 characters.")
    .refine((words) => words === null || words.length <= GOOGLE_KEYWORD_LIMIT, `Use ${GOOGLE_KEYWORD_LIMIT} keywords or fewer.`)
    .transform((words) => (words === null ? null : words.join(", ")))
    .refine((value) => value === null || value.length <= GOOGLE_KEYWORD_MAX_LENGTH, `Keep the keywords under ${GOOGLE_KEYWORD_MAX_LENGTH} characters in all.`),
);

export const jobGoogleSettingsSchema = z.object({
  jobId: z.string().uuid(),
  keyword: googleKeywords,
  // Google's event colour ids, 1 to 11 (google-event-colors.ts); blank is None.
  googleColor: z.preprocess((value) => (typeof value === "string" && value.trim() ? Number(value) : null), z.number({ message: "Choose one of Google's event colors." }).int("Choose one of Google's event colors.").min(1, "Choose one of Google's event colors.").max(11, "Choose one of Google's event colors.").nullable()),
  calendarId: optionalTrimmed(255),
  wholeCalendar: z.preprocess((value) => value === "on", z.boolean()),
  sync: z.preprocess((value) => value === "on", z.boolean()),
}).superRefine((value, context) => {
  // jobs_google_whole_calendar_needs_calendar holds the first rule in the database too.
  if (value.wholeCalendar && value.calendarId === null) context.addIssue({ code: "custom", path: ["wholeCalendar"], message: "Choose one calendar above to take every event from." });
  if (value.wholeCalendar && value.calendarId === "primary") context.addIssue({ code: "custom", path: ["wholeCalendar"], message: WHOLE_PRIMARY_CALENDAR_MESSAGE });
});

const optionalWholeNumber = (min: number, max: number, message: string) => z.preprocess(
  // Digits only: Number() would also read "1e1" and " ".
  (value) => (typeof value === "string" && value.trim() ? (/^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN) : null),
  z.number({ message }).int(message).min(min, message).max(max, message).nullable(),
);

/**
 * A job's pay schedule as the job form posts it, turned into the columns
 * `jobs_pay_schedule_shape` accepts. The form only posts the fields for the
 * frequency chosen, but anything else is dropped here regardless, so a stale
 * anchor date can never ride along with a monthly schedule. No schedule clears
 * the payday too, which the constraint requires.
 */
export const payScheduleFormSchema = z.object({
  frequency: z.enum(PAY_FREQUENCIES, { message: "Choose how often this job pays." }),
  anchorDate: optionalTrimmed(10),
  monthDay: optionalWholeNumber(1, 31, "Choose a day of the month between 1 and 31."),
  paydayOffsetDays: optionalWholeNumber(0, 31, "Enter a payday between 0 and 31 days after the period ends, or leave it blank."),
}).superRefine((value, context) => {
  if (value.frequency === "monthly" && value.monthDay === null) {
    context.addIssue({ code: "custom", path: ["monthDay"], message: "Choose the day of the month a pay period starts." });
  }
  const weekly = value.frequency !== "none" && value.frequency !== "monthly";
  if (weekly && (value.anchorDate === null || !isCalendarDate(value.anchorDate) || value.anchorDate < "2000-01-01" || value.anchorDate > "2100-12-31")) {
    context.addIssue({ code: "custom", path: ["anchorDate"], message: "Enter a date one of this job's pay periods started, such as the first day on your last paystub." });
  }
}).transform((value) => {
  if (value.frequency === "none") return { pay_schedule: "none", pay_interval_weeks: null, pay_anchor_date: null, pay_month_day: null, payday_offset_days: null };
  if (value.frequency === "monthly") return { pay_schedule: "monthly_day", pay_interval_weeks: null, pay_anchor_date: null, pay_month_day: value.monthDay, payday_offset_days: value.paydayOffsetDays };
  return { pay_schedule: "every_n_weeks", pay_interval_weeks: Number(value.frequency.slice(0, -1)), pay_anchor_date: value.anchorDate, pay_month_day: null, payday_offset_days: value.paydayOffsetDays };
});


/**
 * A shift-log week note, its line breaks folded before the length check
 * (`foldNewlines`). Empty means "remove".
 * Whether `weekStart` starts a week depends on the profile, so the action checks
 * that (isWeekStart in week-notes.ts).
 */
export const weekNoteSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "That week could not be found."),
  body: z.preprocess((value) => (typeof value === "string" ? foldNewlines(value).trim() : ""), z.string().max(WEEK_NOTE_MAX, `Keep the note to ${WEEK_NOTE_MAX.toLocaleString("en-US")} characters or fewer.`)),
  legacyId: z.preprocess((value) => (typeof value === "string" && value ? value : null), z.string().uuid().nullable()),
});
