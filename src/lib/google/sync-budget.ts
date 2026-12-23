/**
 * How much one sync run may do. Admission spacing (claim_google_shift_sync) and
 * per-request timeouts do not bound that; this does.
 *
 * Running out never throws a run away: whatever is left waits for the next run,
 * and each part has its own share, so a long list of calendars cannot use up the
 * checks for missing events, nor a slow Google the time to save shifts.
 */
export const SYNC_LIMITS = {
  calendars: 25,
  /** Active jobs one run syncs, by name. */
  jobs: 50,
  concurrency: 4,
  /** Every request to Google, of which at most `pages` read calendars; the rest check missing events. */
  requests: 50,
  pages: 35,
  events: 2_500,
  writes: 200,
  /** Reading Google stops here, which leaves the rest of `durationMs` for the writes. */
  readMs: 9_000,
  durationMs: 15_000,
} as const;

const OPERATION_MS = 3_000;

/** This run's share is used up. The caller stops that part and leaves the rest for the next run. */
export class SyncBudgetExceeded extends Error {
  constructor() {
    super("Google sync work limit reached.");
    this.name = "SyncBudgetExceeded";
  }
}

export class SyncBudget {
  private readonly startedAt: number;
  private requests = 0;
  private pages = 0;
  private events = 0;
  private writes = 0;

  constructor(private readonly clock: () => number = Date.now) {
    this.startedAt = clock();
  }

  private timeLeft(limit: number) {
    return this.startedAt + limit - this.clock();
  }

  private signal(limit: number) {
    return AbortSignal.timeout(Math.max(1, Math.min(OPERATION_MS, this.timeLeft(limit))));
  }

  canReadPage() {
    return this.pages < SYNC_LIMITS.pages && this.events < SYNC_LIMITS.events && this.requestsLeft() > 0;
  }

  /** Admits one page of a calendar's events. */
  pageSignal() {
    if (!this.canReadPage()) throw new SyncBudgetExceeded();
    this.pages += 1;
    return this.requestSignal();
  }

  recordEvents(count: number) {
    this.events += count;
  }

  requestsLeft() {
    return this.timeLeft(SYNC_LIMITS.readMs) > 0 ? SYNC_LIMITS.requests - this.requests : 0;
  }

  /** Admits one request to Google. */
  requestSignal() {
    if (this.requestsLeft() <= 0) throw new SyncBudgetExceeded();
    this.requests += 1;
    return this.signal(SYNC_LIMITS.readMs);
  }

  writesLeft() {
    return this.timeLeft(SYNC_LIMITS.durationMs) > 0 ? SYNC_LIMITS.writes - this.writes : 0;
  }

  /** Admits one write to the database. */
  writeSignal() {
    if (this.writesLeft() <= 0) throw new SyncBudgetExceeded();
    this.writes += 1;
    return this.signal(SYNC_LIMITS.durationMs);
  }
}

/**
 * The calendars one run reads, in the order given: the ones picked in Settings,
 * then the ones jobs name. Past the limit the jobs' own calendars go first, and
 * `left` are not read.
 */
export function calendarsToRead(selected: readonly string[], named: readonly string[]) {
  const all = [...new Set([...selected, ...named])];
  if (all.length <= SYNC_LIMITS.calendars) return { ids: all, left: [] as string[] };
  const byNeed = [...new Set([...named, ...selected])];
  return { ids: byNeed.slice(0, SYNC_LIMITS.calendars), left: byNeed.slice(SYNC_LIMITS.calendars) };
}

/** How often the turn moves on: the shortest time between two runs of one user. */
const TURN_MS = 30_000;

/**
 * What this run takes from a list too long for it: the first half of the room
 * for the soonest items, the other half for a stretch of the rest that moves on
 * from run to run. So items that fail every time cannot keep the ones behind
 * them waiting for good.
 */
export function pickForRun<T>(soonestFirst: readonly T[], room: number, now: Date): T[] {
  if (soonestFirst.length <= room) return [...soonestFirst];
  if (room <= 0) return [];
  const first = Math.ceil(room / 2);
  const rest = soonestFirst.slice(first);
  const turn = room - first;
  if (turn === 0) return soonestFirst.slice(0, first);
  const start = (Math.floor(now.getTime() / TURN_MS) * turn) % rest.length;
  return [...soonestFirst.slice(0, first), ...Array.from({ length: turn }, (_, index) => rest[(start + index) % rest.length])];
}
