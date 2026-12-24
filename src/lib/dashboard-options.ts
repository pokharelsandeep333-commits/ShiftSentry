// Checks saved options with zod, so components import only types from here:
// what they need to draw is in dashboard-design.ts, and zod stays on the server.
import { z } from "zod";
import { CARDS, DESIGNS, type CardId } from "./display-preferences";

export const HISTORY_JOB_LIMIT = 50;
export const CARD_WIDTHS = ["auto", "pair", "full"] as const;
export const EARNINGS_DEFAULTS = ["remember", "week", "thisMonth", "payPeriod"] as const;

const whole = (from: number, to: number) => z.number().int().min(from).max(to);
/** One card of a layout the viewer arranged: column, row, width and height (dashboard-layout.ts). */
const placeSchema = z.tuple([whole(0, 11), whole(0, 4_000), whole(1, 12), whole(1, 200)]).refine(([x, , w]) => x + w <= 12);

export const dashboardOptionsSchema = z.strictObject({
  /** The Overview design the viewer picked: `flow` is the default, one column
   *  with the next shifts beside it, `classic` the original, `clean` the flat
   *  redesign, `bold` that one with the week on an ink panel. Left out until
   *  they pick; read it with `designFor`. */
  design: z.enum(DESIGNS).optional(),
  widths: z.partialRecord(z.enum(CARDS), z.enum(CARD_WIDTHS)).optional(),
  capDetail: z.enum(["compact", "standard", "detailed"]).optional(),
  recentCount: whole(3, 10).optional(),
  nextCount: whole(1, 4).optional(),
  earningsDefault: z.enum(EARNINGS_DEFAULTS).optional(),
  historyJobs: z.array(z.uuid()).max(HISTORY_JOB_LIMIT).optional(),
  /** Where each card sits on a computer, once the viewer has arranged them. Left
   *  out, the design places them. Phones follow the order of the cards alone. */
  layout: z.partialRecord(z.enum(CARDS), placeSchema).optional(),
});

export type DashboardOptions = z.infer<typeof dashboardOptionsSchema>;
export type DashboardLayout = NonNullable<DashboardOptions["layout"]>;
export type CardWidths = Partial<Record<CardId, typeof CARD_WIDTHS[number]>>;

export function dashboardOptionsFor(value: unknown): DashboardOptions {
  const parsed = dashboardOptionsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

export function missingDashboardOptionsColumn(error: { code: string; message: string } | null) {
  return error !== null && (error.code === "42703" || error.code === "PGRST204")
    && error.message.includes("dashboard_options");
}
