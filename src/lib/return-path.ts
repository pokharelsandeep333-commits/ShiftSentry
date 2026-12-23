import { validDate } from "./calendar-range";
import { clampWeeks, readShiftFilters, shiftLogHref } from "./shift-log";

/** The query parameter, and the form field, that says which page opened the shift form. */
export const RETURN_PARAM = "from";

export type ReturnTarget = { href: string; label: "Overview" | "Shifts" | "Calendar" | "Job" };

/**
 * Where Save and Cancel go from the shift form: the page it was opened from,
 * at the same week, month or filters. The value comes from the address, so it
 * is only read, never followed. The answer is built again from the parts it
 * recognises, which keeps it inside these four pages. Anything else, and a
 * form opened with no page named, goes to the shift log.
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
  if (/^\/jobs\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pathname)) return { href: pathname, label: "Job" };
  const read = (name: string) => (pathname === "/shifts" ? params.get(name) : null);
  return { href: shiftLogHref(clampWeeks(read("weeks")), readShiftFilters(read)), label: "Shifts" };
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
