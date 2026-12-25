/**
 * The short guides: tips shown one at a time on the page they are about. The
 * first job and the first shift open theirs by themselves; the rest wait for
 * "Show me how". Nothing about them is stored: whether one is new to someone is
 * read from what the account holds.
 */
export const GUIDES = {
  job: ["name", "rate", "tax", "save"],
  shift: ["day", "hours", "save"],
  "pay-period": ["often", "start", "payday"],
  google: ["connect", "calendars", "shifts"],
  "job-google": ["words", "where", "sync"],
} as const;

export type GuideId = keyof typeof GUIDES;
export type GuideStep<Id extends GuideId = GuideId> = (typeof GUIDES)[Id][number];
export type GuideAt = { guide: GuideId; step: GuideStep };

/** The query parameter that opens a guide on the page it is on. */
export const GUIDE_PARAM = "guide";

export const guideFrom = (value: unknown): GuideId | null => (typeof value === "string" && Object.hasOwn(GUIDES, value) ? value as GuideId : null);
export const guideAt = <Id extends GuideId>(guide: Id, step: GuideStep<Id> = GUIDES[guide][0]): GuideAt => ({ guide, step });
export const stepIndex = ({ guide, step }: GuideAt) => (GUIDES[guide] as readonly GuideStep[]).indexOf(step);

/** The step after this one, or null at the end. */
export function nextStep(at: GuideAt): GuideAt | null {
  const step = (GUIDES[at.guide] as readonly GuideStep[])[stepIndex(at) + 1];
  return step ? { guide: at.guide, step } : null;
}

/**
 * What opens once a guide ends that interrupted another. A new job has its name
 * and rate by its third tip, so all that is left to show is its button.
 * Anything earlier is let go of, rather than pulling the page back up to it.
 */
export function resumeAfter(interrupted: GuideAt | null): GuideAt | null {
  return interrupted?.guide === "job" && stepIndex(interrupted) >= 2 ? guideAt("job", "save") : null;
}

/** The address of a page with one of its guides open. */
export function guideHref(href: string, guide: GuideId) {
  const [address, hash] = href.split("#", 2);
  return `${address}${address.includes("?") ? "&" : "?"}${GUIDE_PARAM}=${guide}${hash ? `#${hash}` : ""}`;
}

/** What the Help menu offers, by the address that finds the right page (`/how-to/[topic]`). */
export const HOW_TO = [
  { topic: "job", label: "Add a job" },
  { topic: "shift", label: "Plan a shift" },
  { topic: "pay-period", label: "Set your pay period" },
  { topic: "google", label: "Connect Google Calendar" },
  { topic: "job-google", label: "Turn events into shifts" },
] as const satisfies readonly { topic: GuideId; label: string }[];

type HowToJob = { id: string; scheduled: boolean; synced: boolean };

/** The page a guide runs on for this account. Where a job is needed first, or Google, that comes first. */
export function howToHref(topic: GuideId, { jobs, google }: { jobs: HowToJob[]; google: "off" | "not-connected" | "connected" }) {
  const connect = guideHref("/settings#google-calendar", "google");
  if (topic === "job" || (topic !== "google" && !jobs.length)) return guideHref("/jobs/new", "job");
  if (topic === "shift") return guideHref("/shifts/new", "shift");
  if (topic === "pay-period") return guideHref(`/jobs/${(jobs.find((job) => !job.scheduled) ?? jobs[0]).id}/settings#pay-period`, "pay-period");
  if (google === "off") return "/";
  if (topic === "google" || google === "not-connected") return connect;
  return guideHref(`/jobs/${(jobs.find((job) => !job.synced) ?? jobs[0]).id}/settings#google-calendar`, "job-google");
}
