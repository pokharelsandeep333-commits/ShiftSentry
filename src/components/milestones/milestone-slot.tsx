import { MilestoneCard } from "@/components/milestones/milestone-card";
import type { MilestoneFacts } from "@/lib/milestones";
import { getNewMilestones } from "@/lib/milestones-server";
import { YearNotice } from "@/components/year/year-notice";
import { logFailure } from "@/lib/log-failure";
import { getYearNotice } from "@/lib/year-story-data";

/**
 * A milestone reached in the last two weeks, shown on the Overview until its
 * card is closed. Under its own Suspense boundary: the page never waits for it,
 * and a failed read shows nothing. In January the pop-up of the finished year
 * comes first, once, and has the page to itself: a milestone waits a visit.
 */
export async function MilestoneSlot({ profile, facts, finishedYear }: { profile: { id: string; time_zone: string; week_starts_on: number }; facts: MilestoneFacts; finishedYear: number | null }) {
  const notice = finishedYear && await getYearNotice(profile, finishedYear, new Date()).catch((error) => { logFailure("year.notice", error); return null; });
  if (notice) return <YearNotice story={notice} />;
  const milestones = await getNewMilestones(profile, facts).catch((error) => { logFailure("milestones.read", error); return []; });
  return milestones.length > 0 ? <MilestoneCard milestones={milestones} timeZone={profile.time_zone} /> : null;
}
