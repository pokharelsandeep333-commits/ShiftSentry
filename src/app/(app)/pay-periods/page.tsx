import { displayFor } from "@/lib/display-preferences";
import { EarningsReportView } from "@/components/pay-periods/earnings-report-view";
import { PayOverviewView } from "@/components/pay-periods/pay-overview";
import { ShiftSavedToast } from "@/components/shifts/shift-saved-toast";
import { requireUser } from "@/lib/auth";
import { getEarningsReport } from "@/lib/earnings-report-data";
import { getPayOverview } from "@/lib/pay-history";
import { clampPayWeeks } from "@/lib/pay-overview";

export const metadata = { title: "Pay periods | ShiftSentry" };
export const dynamic = "force-dynamic";

const single = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function PayPeriodsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireUser();
  const params = await searchParams;
  if (single(params.view) === "report") {
    const generatedAt = new Date();
    const data = await getEarningsReport(profile, single(params.year), generatedAt);
    return <><ShiftSavedToast params={params} /><EarningsReportView display={displayFor(profile)} data={data} viewerName={profile.display_name || profile.email} timeZone={profile.time_zone} generatedAt={generatedAt} /></>;
  }
  const data = await getPayOverview(profile, single(params.job), clampPayWeeks(single(params.weeks)));
  return <><ShiftSavedToast params={params} /><PayOverviewView display={displayFor(profile)} data={data} /></>;
}
