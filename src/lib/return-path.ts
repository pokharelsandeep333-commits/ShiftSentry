import { validDate } from "./calendar-range";
import { readLogPlace, readShiftFilters, shiftLogHref } from "./shift-log";

/** The query parameter, and the form field, that says which page opened the shift form. */
export const RETURN_PARAM = "from";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type ReturnTarget = { href: string; label: "Overview" | "Shifts" | "Calendar" | "Jobs" | "Job settings" | "Pay periods" | "Report" | "Timesheet" };

/**
 * Where Save and Cancel go from the shift form: the page it was opened from,
 * at the same week, month, year or filters. The value comes from the address, so it
 * is only read, never followed. The answer is built again from the parts it
 * recognises, which keeps it inside these pages (each shows `ShiftSavedToast`).
 * Anything else, and a form opened with no page named, goes to the shift log.
 */
export function returnTarget(value: unknown): ReturnTarget {
  const given = typeof value === "string" ? value : "";
  if (given === "/") return { href: "/", label: "Overview" };
  const [pathname, query = ""] = given.split("?", 2);
  const params = new URLSearchParams(query);
  if (pathname === "/calendar") {
    const view = params.get("view") === "month" ? "month" : "week";
    const date = validDate(params.get("date") ?? undefined);
    return { href: `/calendar?view=${view}${date ? `&date=${date}` : ""}`, label: "Calendar" };
  }
  if (pathname === "/jobs") return { href: pathname, label: "Jobs" };
  if (pathname.startsWith("/jobs/") && UUID.test(pathname.slice(6, 42))) {
    const rest = pathname.slice(42);
    // A form opened before a job's overview went away still names the bare address.
    if (rest === "" || rest === "/settings") return { href: `${pathname.slice(0, 42)}/settings`, label: "Job settings" };
  }
  // Only the parts that look right are kept, and the page itself reads them again.
  const keep = (rules: Record<string, RegExp>) => {
    const kept = Object.entries(rules).flatMap(([name, rule]) => rule.test(params.get(name) ?? "") ? [[name, params.get(name)!]] : []);
    return kept.length ? `${pathname}?${new URLSearchParams(kept)}` : pathname;
  };
  if (pathname === "/pay-periods/timesheet") return { href: keep({ job: UUID, start: /^\d{4}-\d{2}-\d{2}$/, scope: /^job$/ }), label: "Timesheet" };
  if (pathname === "/pay-periods") return params.get("view") === "report"
    ? { href: keep({ view: /^report$/, year: /^\d{4}$/ }), label: "Report" }
    : { href: keep({ job: UUID, weeks: /^\d{1,4}$/ }), label: "Pay periods" };
  const read = (name: string) => (pathname === "/shifts" ? params.get(name) : null);
  return { href: shiftLogHref(readShiftFilters(read), readLogPlace(read)), label: "Shifts" };
}

function withParams(href: string, extra: Record<string, string>) {
  const [pathname, query = ""] = href.split("?", 2);
  const params = new URLSearchParams(query);
  for (const [name, value] of Object.entries(extra)) params.set(name, value);
  return `${pathname}?${params.toString()}`;
}

/** A link to the shift form that remembers the page it is on. */
export const withReturn = (href: string, from: string) => withParams(href, { [RETURN_PARAM]: from });

/** Back to that page, with what the save did for its toast (`shiftSavedMessage`). */
export const savedHref = (from: unknown, flags: Record<string, string>) => withParams(returnTarget(from).href, flags);
