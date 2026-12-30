import { ShiftLog } from "@/components/shifts/shift-log";
export const metadata = { title: "Shifts | ShiftSentry" };
export const dynamic = "force-dynamic";
export default function ShiftsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ShiftLog searchParams={searchParams} />;
}
