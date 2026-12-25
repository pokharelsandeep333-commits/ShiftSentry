/** `current` is the design the public pages had on 2026-12-25, `new` the one drawn that day. */
export type PublicDesign = "current" | "new";
export const PUBLIC_DESIGNS = ["current", "new"] as const satisfies readonly PublicDesign[];
/** What visitors get until an admin chooses, and when the choice can't be read. The migration starts on it too. */
export const DEFAULT_DESIGN: PublicDesign = "new";

/** How long an answer is used before the database is asked again. */
export const KEEP_MS = 60_000;
/** After a read that failed: soon enough to recover, rare enough not to pile onto a database in trouble. */
export const RETRY_MS = 10_000;

/**
 * The site's design in this server's memory, so opening a public page doesn't
 * cost a trip to the database. Only the first visit after a start waits for one.
 * After that a visitor gets the answer kept here, and an old one is asked again
 * behind them.
 *
 * The one place that changes it, the admin action, runs in this process and
 * hands its choice over at once (`keepPublicDesign`). Only a change made in the
 * Supabase dashboard waits for the next read.
 *
 * On `globalThis` for the reason in session-cache.ts: the action and the pages
 * can be bundled apart.
 */
type Memory = { kept: { design: PublicDesign; until: number } | null; asking: Promise<PublicDesign> | null };
const KEY = "__shiftsentryPublicDesign";

function memory() {
  const holder = globalThis as typeof globalThis & { [KEY]?: Memory };
  return holder[KEY] ??= { kept: null, asking: null };
}

/** The design an admin has just saved. An answer still on its way is older, and is dropped. */
export function keepPublicDesign(design: PublicDesign, now = Date.now()) {
  Object.assign(memory(), { kept: { design, until: now + KEEP_MS }, asking: null } satisfies Memory);
}

/** Forgets everything, as a restart does. For tests. */
export function forgetPublicDesign() {
  Object.assign(memory(), { kept: null, asking: null } satisfies Memory);
}

/**
 * The design to draw. Never rejects: when the database can't be asked, the last
 * design it gave stays, and without one it is the default.
 */
export function rememberedPublicDesign(ask: () => Promise<PublicDesign>, now: () => number = Date.now): Promise<PublicDesign> {
  const store = memory();
  if (!store.asking && (!store.kept || store.kept.until <= now())) {
    const asking: Promise<PublicDesign> = ask().then(
      (design) => ({ design, until: now() + KEEP_MS }),
      () => ({ design: store.kept?.design ?? DEFAULT_DESIGN, until: now() + RETRY_MS }),
    ).then((answer) => {
      if (store.asking === asking) Object.assign(store, { kept: answer, asking: null });
      return store.kept?.design ?? answer.design;
    });
    store.asking = asking;
  }
  return store.kept ? Promise.resolve(store.kept.design) : store.asking!;
}
