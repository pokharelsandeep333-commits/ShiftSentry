/** A year's story (`/year/[year]`). Opened from the Report tab, it closes back to it. A module of its own, so a page with the link loads nothing of the story. */
export function storyHref(year: number, from?: "report") {
  return `/year/${year}${from ? `?from=${from}` : ""}`;
}
