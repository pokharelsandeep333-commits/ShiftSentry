import { closeMilestones } from "@/app/actions/work";
import { yearSeenId } from "@/lib/year-story-link";

/** Met in this tab. The Overview can be drawn again from the router's cache, from before the server knew. */
const met = new Set<number>();

/** The pop-up of this year was answered, or its story played: neither device nor tab opens with it again. */
export function yearMet(year: number) {
  met.add(year);
  // Nothing waits for this. If it fails, the pop-up is there again next time.
  closeMilestones([yearSeenId(year)]).catch(() => {});
}
export const wasYearMet = (year: number) => met.has(year);
