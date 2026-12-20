import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { earningsReportCsv } from "@/lib/earnings-report";
import { getEarningsReport } from "@/lib/earnings-report-data";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const allowExport = createRateLimiter({ limit: 10, windowMs: 60_000 });
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/**
 * The earnings report on screen as CSV. A plain GET through the same
 * RLS-scoped loader as the page; it writes nothing. Rate limited per account
 * because each download pages a whole year of shifts. The file name carries
 * the year only, never a job name.
 */
export async function GET(request: Request) {
  const profile = await requireUser();
  if (!allowExport(profile.id)) return new NextResponse("Too many downloads. Try again in a minute.", { status: 429, headers: { ...headers, "Retry-After": "60" } });

  const generatedAt = new Date();
  let data;
  try {
    data = await getEarningsReport(profile, new URL(request.url).searchParams.get("year") ?? undefined, generatedAt);
  } catch (error) {
    console.error("earnings report export failed", error instanceof Error ? error.message : "unknown error");
    return new NextResponse("The report could not be prepared. Please try again.", { status: 503, headers });
  }

  return new NextResponse(earningsReportCsv(data.report, { timeZone: profile.time_zone, generatedAt }), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="shiftsentry-earnings-${data.report.year}.csv"`,
    },
  });
}
