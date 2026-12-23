/** Short identifiers only: a Postgres or PostgREST code, an Auth error code, or an error's class name. */
const SAFE_CODE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$|^[0-9A-Z]{5}$/;

/**
 * What went wrong, as a code that can't carry anyone's data. Messages are never
 * used: a database message can quote the row that was refused.
 */
export function failureCode(failure: unknown): string {
  if (typeof failure === "string") return SAFE_CODE.test(failure) ? failure : "unknown";
  if (!failure || typeof failure !== "object") return "unknown";
  const { code, name, message } = failure as { code?: unknown; name?: unknown; message?: unknown };
  if (typeof code === "string" && SAFE_CODE.test(code)) return code;
  // The Supabase client reports a request that never got an answer with an empty
  // code and the thrown error's name in front of its message.
  if (typeof message === "string") {
    if (message.startsWith("AbortError")) return "timeout";
    if (message.startsWith("TypeError")) return "no-connection";
  }
  return typeof name === "string" && SAFE_CODE.test(name) ? name : "unknown";
}

/**
 * One line in the server log for a failure a person was only told about in
 * general words. `area` is written in the code, never built from input.
 */
export function logFailure(area: string, failure: unknown) {
  console.error(`[failure] ${area} ${failureCode(failure)}`);
}
