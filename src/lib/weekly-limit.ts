/** The hours in a week, which no weekly limit can pass. */
export const MAX_WEEKLY_HOURS = 168;

export const WEEKLY_LIMIT_MESSAGE = `Enter a weekly limit between 1 and ${MAX_WEEKLY_HOURS} hours, or leave it blank for no limit.`;

/**
 * Hours typed into a weekly limit field, as minutes. Blank is no limit. Digits
 * with an optional decimal part and nothing else: a stray "-" or "e" is an
 * error, never a limit quietly taken away.
 */
export function readWeeklyLimit(value: FormDataEntryValue | null): { minutes: number | null } | { error: string } {
  const raw = String(value ?? "").trim();
  if (!raw) return { minutes: null };
  const minutes = /^(?:\d+\.?\d*|\.\d+)$/.test(raw) ? Math.round(Number(raw) * 60) : 0;
  return minutes < 1 || minutes > MAX_WEEKLY_HOURS * 60 ? { error: WEEKLY_LIMIT_MESSAGE } : { minutes };
}
