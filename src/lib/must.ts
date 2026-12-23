import { failureCode } from "./log-failure";

/** A read that failed. It carries the code for the server log and nothing about the row. */
export class ReadError extends Error {
  readonly code: string;
  constructor(what: string, failure: unknown) {
    const code = failureCode(failure);
    super(`Couldn't read ${what} (${code}).`);
    this.name = "ReadError";
    this.code = code;
  }
}

/**
 * The data of a Supabase read, or the error page. A read that failed comes back
 * with `data: null`, exactly like a row that isn't there, so taking `data` alone
 * turns a database problem into "this shift doesn't exist" or "you have no jobs".
 * `null` from here means the row is really not there.
 *
 * A read the page can do without says so itself instead: it checks `error` and
 * draws the rest.
 */
export function must<Result extends { data: unknown; error: unknown }>(result: Result, what: string): Extract<Result, { error: null }>["data"] {
  if (result.error) throw new ReadError(what, result.error);
  return result.data as Extract<Result, { error: null }>["data"];
}
