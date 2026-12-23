import type { SessionProfile } from "@/lib/session-context";

/**
 * The proxy's last good answer from `get_session_context()`, per user, kept in
 * this server's memory for up to a minute so a page change or a prefetch does
 * not ask the database again (2026-12-06; about 100 ms a request, and the
 * dashboard alone triggers some 25 prefetches).
 *
 * Only an answer that lets the user in is kept: the current agreement held,
 * the account enabled and no deletion pending. Anything else is asked afresh
 * every time, so a redirect to /accept-terms, /account-disabled or /account is
 * never served from here.
 *
 * Kept on the server, never in a cookie: no new browser storage (which the
 * Cookies page would have to cover, meaning a new legal version), and the
 * profile never travels with every request. The key is the `sub` of a JWT the
 * proxy has just verified with `getClaims`, so a visitor can only ever be
 * handed their own entry.
 *
 * Every change the app makes to these answers clears the entry at once
 * (`forgetSession`): accepting terms, saving settings, an admin disabling,
 * enabling or deleting an account, deletion itself, and the allowlist's role
 * sync in `getSignedInProfile`. They run in the same process as the proxy,
 * hence the store on `globalThis` (the proxy and the app are bundled
 * separately, so a module-level Map would be two Maps). What can still lag by
 * up to `SESSION_CACHE_TTL_MS` is a change made outside the app: SQL in the
 * Supabase dashboard, or a legal version published while this server is still
 * up (a deploy restarts it, which empties the store). The database enforces
 * both regardless: restrictive `is_account_enabled()` policies on every table
 * of personal data and the agreement trigger on every write.
 */
export const SESSION_CACHE_TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;

/** When each of these users was last forgotten, for `cacheSession`. Counted, not timed. */
const FORGOTTEN_KEY = "__shiftsentrySessionForgotten";
type Entry = { profile: SessionProfile; expiresAt: number };
const STORE_KEY = "__shiftsentrySessionCache";
type Holder = typeof globalThis & { [STORE_KEY]?: Map<string, Entry>; [FORGOTTEN_KEY]?: { count: number; of: Map<string, number> } };

function store() {
  const holder = globalThis as Holder;
  holder[STORE_KEY] ??= new Map();
  return holder[STORE_KEY];
}

function forgotten() {
  const holder = globalThis as Holder;
  holder[FORGOTTEN_KEY] ??= { count: 0, of: new Map() };
  return holder[FORGOTTEN_KEY];
}

/**
 * Taken before asking the database and handed to `cacheSession` with the
 * answer. An account disabled in between was already forgotten, so an answer
 * from before that must not be kept.
 */
export const sessionMark = () => forgotten().count;

/** The cached profile for this verified user, or null when there is none or it has expired. */
export function readCachedSession(userId: string, now = Date.now()): SessionProfile | null {
  const entries = store();
  const entry = entries.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    entries.delete(userId);
    return null;
  }
  return entry.profile;
}

/** Keeps a profile that was just let in. Ignores one that is disabled or pending deletion. */
export function cacheSession(profile: SessionProfile, now = Date.now(), mark = sessionMark()) {
  if (profile.disabled_at || profile.deletion_pending_at) return;
  if ((forgotten().of.get(profile.id) ?? 0) > mark) return;
  const entries = store();
  entries.delete(profile.id);
  entries.set(profile.id, { profile, expiresAt: now + SESSION_CACHE_TTL_MS });
  if (entries.size <= MAX_ENTRIES) return;
  for (const [id, entry] of entries) if (entry.expiresAt <= now) entries.delete(id);
  // Still full: drop the oldest (a Map keeps insertion order, and a refresh re-inserts).
  for (const id of entries.keys()) {
    if (entries.size <= MAX_ENTRIES) break;
    entries.delete(id);
  }
}

/** Drops these users' entries, so their next request asks the database. Call it after any change to a profile or agreement. */
export function forgetSession(...userIds: string[]) {
  const entries = store();
  const { of } = forgotten();
  for (const id of userIds) {
    entries.delete(id);
    of.delete(id);
    of.set(id, ++forgotten().count);
  }
  // Only the latest matter: an answer is on its way for seconds, not for longer.
  for (const id of of.keys()) {
    if (of.size <= MAX_ENTRIES) break;
    of.delete(id);
  }
}
