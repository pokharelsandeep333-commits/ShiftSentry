import type { ResolvedCheck, SyncIssue, SyncJob, SyncPlan } from "@/lib/google-sync-plan";
import type { Refusal } from "@/lib/refusal";
import { SyncBudgetExceeded, pickForRun, type SyncBudget } from "./sync-budget";

/** What the database made of one write: how many rows changed, the rule it was refused under (null for no known rule), or no answer at all. */
export type WriteOutcome = { rows: number } | { refused: Refusal | null } | { unanswered: true };

type Times = { startsAt: string; endsAt: string };
type EventLink = { calendarId: string; eventId: string };

/** The writes a run makes, one shift each. `shift-writes.ts` runs them through the RLS client; the tests against a list. */
export type ShiftWrites = {
  remove(shiftId: string, signal: AbortSignal): Promise<WriteOutcome>;
  unlink(shiftId: string, signal: AbortSignal): Promise<WriteOutcome>;
  move(item: { shiftId: string; jobId: string } & Times, signal: AbortSignal): Promise<WriteOutcome>;
  /** `made`: a shift sync let go of earlier, so it has no link to replace. */
  relink(item: { shiftId: string; jobId: string; made?: true } & Times & EventLink, signal: AbortSignal): Promise<WriteOutcome>;
  /** Only the link: `from` is the event a typed shift is linked to now, if any, and `made` marks a shift that is sync's own. */
  adopt(item: { shiftId: string; from?: string; made?: true } & EventLink, signal: AbortSignal): Promise<WriteOutcome>;
  create(item: { jobId: string; unpaidBreakMinutes: number } & Times & EventLink, signal: AbortSignal): Promise<WriteOutcome>;
};

/** A database that stops answering ends the run after this many tries, rather than using up its time on each. */
const MAX_UNANSWERED = 3;

/** The rules as the Calendar page lists them (SYNC_REASONS in admin-integrations.ts holds the same list). */
const REASONS: Partial<Record<Refusal, string>> = {
  "global-limit": "over your weekly limit",
  "job-limit": "over this job's weekly limit",
  overlap: "overlaps another shift",
  duplicate: "already logged",
  "bad-span": "longer than 24 hours",
  "bad-break": "no longer than its unpaid break",
};

function reasonFor(refusal: Refusal | null) {
  return (refusal && REASONS[refusal]) ?? "couldn't be saved";
}

/**
 * Carries out a plan one shift at a time, so stopping anywhere leaves only whole
 * steps behind: every shift is as it was or as Google has it, and the next run
 * plans the rest from there.
 *
 * Removals go first, then moves, then additions, so a republished schedule does
 * not collide with the shifts it replaces. A move the database refuses is tried
 * again after the others, for as long as one of them went through: back-to-back
 * shifts that slide together make room for each other, whatever their order.
 *
 * `more` means something is left for the next run.
 */
export async function applyPlan(writes: ShiftWrites, budget: SyncBudget, jobs: SyncJob[], { plan, resolved }: { plan: SyncPlan; resolved: ResolvedCheck[] }, now: Date): Promise<{ issues: SyncIssue[]; changed: number; more: boolean }> {
  const jobName = new Map(jobs.map((job) => [job.id, job.name]));
  const issues: SyncIssue[] = [...plan.issues];
  const report = (item: { jobId: string } & Times, reason: string) => issues.push({ jobName: jobName.get(item.jobId) ?? "Shift", startsAt: item.startsAt, endsAt: item.endsAt, reason });
  let changed = 0;
  let unanswered = 0;

  async function attempt(write: (signal: AbortSignal) => Promise<WriteOutcome>): Promise<WriteOutcome> {
    const outcome = await write(budget.writeSignal());
    if ("rows" in outcome) changed += outcome.rows;
    if ("unanswered" in outcome && ++unanswered >= MAX_UNANSWERED) throw new SyncBudgetExceeded();
    return outcome;
  }

  type Move = { jobId: string; run: (signal: AbortSignal) => Promise<WriteOutcome> } & Times;
  const moves: Move[] = [
    ...resolved.flatMap(({ pending, resolution }): Move[] => {
      if (resolution.action !== "update") return [];
      const { jobId, startsAt, endsAt } = resolution;
      return [{ jobId, startsAt, endsAt, run: (signal) => writes.move({ shiftId: pending.shiftId, jobId, startsAt, endsAt }, signal) }];
    }),
    ...plan.update.map((item): Move => ({ ...item, run: (signal) => writes.move(item, signal) })),
    ...plan.relink.map((item): Move => ({ ...item, run: (signal) => writes.relink(item, signal) })),
  ];
  const refused = new Map<Move, Refusal | null>();

  let finished = false;
  try {
    for (const { pending, resolution } of resolved) {
      if (resolution.action === "delete") await attempt((signal) => writes.remove(pending.shiftId, signal));
      else if (resolution.action === "detach") await attempt((signal) => writes.unlink(pending.shiftId, signal));
    }

    for (const { shiftId } of plan.release) await attempt((signal) => writes.unlink(shiftId, signal));

    let waiting = moves;
    while (waiting.length > 0) {
      const before = changed;
      for (const move of waiting) {
        const outcome = await attempt(move.run);
        if ("refused" in outcome) refused.set(move, outcome.refused); else refused.delete(move);
      }
      waiting = changed > before ? [...refused.keys()] : [];
    }

    for (const item of plan.adopt) {
      const outcome = await attempt((signal) => writes.adopt(item, signal));
      if ("refused" in outcome || ("rows" in outcome && outcome.rows === 0)) report(item, "couldn't be linked to its Google event");
    }

    const creates = pickForRun(plan.create, budget.writesLeft(), now);
    for (const item of creates) {
      const outcome = await attempt((signal) => writes.create(item, signal));
      if ("refused" in outcome) report(item, reasonFor(outcome.refused));
    }
    finished = creates.length === plan.create.length && unanswered === 0;
  } catch (error) {
    // Out of room, or the database stopped answering: the rest is for the next run.
    if (!(error instanceof SyncBudgetExceeded)) throw error;
  }
  for (const [move, refusal] of refused) report(move, reasonFor(refusal));
  return { issues, changed, more: !finished };
}
