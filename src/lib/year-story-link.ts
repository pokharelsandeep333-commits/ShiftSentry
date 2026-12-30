/** A year's story (`/year/[year]`). Opened from the Report tab or the year on Shifts, it closes back to it. A module of its own, so a page with the link loads nothing of the story. */
export function storyHref(year: number, from?: "report" | "shifts") {
  return `/year/${year}${from ? `?from=${from}` : ""}`;
}

/** Kept in `profiles.milestones_seen` once someone has met the pop-up of a year's story, or played it. */
export const yearSeenId = (year: number) => `year:${year}`;
