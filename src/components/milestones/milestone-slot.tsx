import { MilestoneCard } from "@/components/milestones/milestone-card";
import type { MilestoneFacts } from "@/lib/milestones";
import { getNewMilestones } from "@/lib/milestones-server";
import { logFailure } from "@/lib/log-failure";

/**
 * A milestone reached in the last two weeks, shown on the Overview until its
 * card is closed. Under its own Suspense boundary: the page never waits for it,
 * and a failed read shows nothing.
 */
export async function MilestoneSlot({ profile, facts }: { profile: { id: string; time_zone: string; week_starts_on: number }; facts: MilestoneFacts }) {
  const milestones = await getNewMilestones(profile, facts).catch((error) => { logFailure("milestones.read", error); return []; });
  return milestones.length > 0 ? <MilestoneCard milestones={milestones} timeZone={profile.time_zone} /> : null;
}
