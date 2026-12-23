/** The rules the database refuses a write under. What a screen says about one is that screen's own. */
export type Refusal = "global-limit" | "job-limit" | "bad-span" | "not-your-job" | "over-100-percent" | "bad-break" | "row-limit" | "duplicate" | "overlap";

/**
 * The codes from 20261223200000_refusal_codes.sql and, for SH006,
 * 20261223210000_unpaid_breaks.sql, and the two Postgres itself
 * gives a shift logged twice and an overlap. A rule is known by its code, so its
 * wording in the database can change.
 */
const BY_CODE: Record<string, Refusal> = {
  SH001: "global-limit",
  SH002: "job-limit",
  SH003: "bad-span",
  SH004: "not-your-job",
  SH005: "over-100-percent",
  SH006: "bad-break",
  SH010: "row-limit",
  "23505": "duplicate",
  "23P01": "overlap",
};

/** How the same rules read in a database from before those codes, where they share a general one. */
const BY_WORDS: [code: string, words: string, refusal: Refusal][] = [
  ["P0001", "global weekly limit", "global-limit"],
  ["P0001", "job weekly limit", "job-limit"],
  ["P0001", "longer than zero", "bad-span"],
  ["P0001", "one of your jobs", "not-your-job"],
  ["P0001", "together cannot exceed 100%", "over-100-percent"],
  ["23514", " can keep up to ", "row-limit"],
  ["23514", " can have up to ", "row-limit"],
];

function parts(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return { code: typeof code === "string" ? code : "", message: typeof message === "string" ? message : "" };
}

/** Which rule refused a write. Null for anything else, such as a lost connection. */
export function refusalOf(error: unknown): Refusal | null {
  const { code, message } = parts(error);
  if (Object.hasOwn(BY_CODE, code)) return BY_CODE[code];
  return BY_WORDS.find((known) => known[0] === code && message.includes(known[1]))?.[2] ?? null;
}

/** The database's own words when an account is at a row limit. They name the limit and are written for the person who reads them. */
export function rowLimitMessage(error: unknown) {
  return refusalOf(error) === "row-limit" ? parts(error).message : null;
}
