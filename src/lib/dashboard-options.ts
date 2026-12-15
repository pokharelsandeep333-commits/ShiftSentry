import { z } from "zod";
import { CARDS, type CardId } from "./display-preferences";

export const HISTORY_JOB_LIMIT = 50;
export const CARD_WIDTHS = ["auto", "pair", "full"] as const;
export const EARNINGS_DEFAULTS = ["remember", "week", "thisMonth", "payPeriod"] as const;

export const dashboardOptionsSchema = z.strictObject({
  widths: z.partialRecord(z.enum(CARDS), z.enum(CARD_WIDTHS)).optional(),
  capDetail: z.enum(["compact", "standard", "detailed"]).optional(),
  recentCount: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
  nextCount: z.union([z.literal(1), z.literal(3), z.literal(4)]).optional(),
  earningsDefault: z.enum(EARNINGS_DEFAULTS).optional(),
  historyJobs: z.array(z.uuid()).max(HISTORY_JOB_LIMIT).optional(),
});

export type DashboardOptions = z.infer<typeof dashboardOptionsSchema>;
export type CardWidths = Partial<Record<CardId, typeof CARD_WIDTHS[number]>>;

export function dashboardOptionsFor(value: unknown): DashboardOptions {
  const parsed = dashboardOptionsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

export function missingDashboardOptionsColumn(error: { code: string; message: string } | null) {
  return error !== null && (error.code === "42703" || error.code === "PGRST204")
    && error.message.includes("dashboard_options");
}
