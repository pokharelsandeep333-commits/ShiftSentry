import type { CardWidths, DashboardOptions } from "./dashboard-options";
import { DEFAULT_DESIGN, type DashboardDesign } from "./display-preferences";

// Apart from dashboard-options.ts so that drawing the Overview does not bring
// zod (about 60 KB) to the browser.

/** The design to draw: the viewer's pick, or the default. */
export function designFor({ design }: DashboardOptions): DashboardDesign {
  return design ?? DEFAULT_DESIGN;
}

/** The compact cap card is a single line, so it takes its own row instead of
 *  stretching to the pay card's height. A width the viewer chose still wins.
 *  Classic and Flow always give the cap card its own row. */
export function layoutWidths(options: DashboardOptions): CardWidths | undefined {
  const { widths, capDetail } = options;
  const design = designFor(options);
  return (design === "clean" || design === "bold") && capDetail === "compact" && (widths?.cap ?? "auto") === "auto" ? { ...widths, cap: "full" } : widths;
}
