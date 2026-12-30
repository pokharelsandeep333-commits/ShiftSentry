import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DisplayProvider } from "@/components/display-provider";
import { YearStoryPlayer } from "@/components/year/year-story";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { cardsFor, formatsFor } from "@/lib/display-preferences";
import { reportHref } from "@/lib/earnings-report";
import { shiftLogHref } from "@/lib/shift-log";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { finishedYear } from "@/lib/year-story";
import { getYearStory } from "@/lib/year-story-data";

export const metadata = { title: "Your year in shifts | ShiftSentry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** A year's story, full screen and outside the app's shell. `from=report` and `from=shifts` send Close back to the Report tab and the year on Shifts. */
export default async function YearPage({ params, searchParams }: { params: Promise<{ year: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const { year: asked } = await params;
  if (!/^(?:19|20|21)\d{2}$/.test(asked)) notFound();
  const year = Number(asked);
  const { from } = await searchParams;
  const close = from === "report" ? reportHref("/pay-periods", year) : from === "shifts" ? shiftLogHref({ show: "all", job: "" }, { view: "year", at: String(year), open: "" }) : "/";
  const profile = await requireUser();
  const now = new Date();
  const story = await getYearStory(profile, year, now);

  if (!story) return <main data-one-screen className="app-canvas grid min-h-dvh place-content-center justify-items-center gap-4 px-6 text-center">
    <h1 className="font-display text-3xl font-semibold">No story for {year}</h1>
    <p className="max-w-sm text-[var(--muted-foreground)]">There are no worked shifts in {year}, so there is nothing to tell yet.</p>
    <Link href={close} className={buttonVariants()}>Go back</Link>
  </main>;

  return <DisplayProvider formats={formatsFor(profile)} weekStartsOn={profile.week_starts_on} cards={cardsFor(profile.dashboard_cards)} dashboardOptions={dashboardOptionsFor(profile.dashboard_options)}>
    <YearStoryPlayer story={story} name={profile.display_name?.trim().split(/\s+/)[0] || null} timeZone={profile.time_zone} close={close} news={year === finishedYear(now, profile.time_zone)} />
  </DisplayProvider>;
}
