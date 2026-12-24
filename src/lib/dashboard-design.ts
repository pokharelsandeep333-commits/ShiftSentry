import type { CardWidths, DashboardOptions } from "./dashboard-options";
import { CARDS, DEFAULT_DESIGN, type CardId, type DashboardDesign } from "./display-preferences";

// Apart from dashboard-options.ts so that drawing the Overview does not bring
// zod (about 60 KB) to the browser.

/** The design to draw: the viewer's pick, or the default. */
export function designFor({ design }: DashboardOptions): DashboardDesign {
  return design ?? DEFAULT_DESIGN;
}

export const DESIGN_NAMES: Record<DashboardDesign, string> = { classic: "Classic", clean: "Clean", bold: "Bold", flow: "Flow" };

/** What decides the Overview: the cards shown, in order, and everything about how they are drawn. */
export type DashboardConfiguration = { cards: CardId[]; options: DashboardOptions };

const isOriginalOrder = (cards: CardId[]) => cards.join() === CARDS.join();

/** Splits what belongs to the design being used from what every design shares. Only what was set is kept. */
function split({ cards, options }: DashboardConfiguration) {
  const { layout, widths, capDetail, recentCount, nextCount, ...shared } = options;
  const own = { cards: isOriginalOrder(cards) ? undefined : cards, layout, widths, capDetail, recentCount, nextCount };
  return { shared, own: Object.fromEntries(Object.entries(own).filter(([, value]) => value !== undefined)) as Partial<typeof own> };
}

/** Whether the viewer changed anything about the design they use: its cards, their places and sizes, or their detail. */
export function isArranged(configuration: DashboardConfiguration) {
  return Object.keys(split(configuration).own).length > 0;
}

/** The design being used, back to how it comes. The other designs stay as they are. */
export function resetDesign(configuration: DashboardConfiguration): DashboardConfiguration {
  return { cards: [...CARDS], options: split(configuration).shared };
}

/**
 * Another design, as the viewer last left it, or as it comes. The one they
 * leave is put away with its arrangement, so nothing done to one design ever
 * shows in another.
 */
export function switchDesign(configuration: DashboardConfiguration, design: DashboardDesign): DashboardConfiguration {
  const from = designFor(configuration.options);
  if (design === from) return { ...configuration, options: { ...configuration.options, design } };
  const { shared: { otherDesigns, ...shared }, own } = split(configuration);
  const others = { ...otherDesigns, [from]: own };
  const { cards = [...CARDS], ...arrangement } = others[design] ?? {};
  delete others[design];
  if (Object.keys(own).length === 0) delete others[from];
  return { cards, options: { ...shared, ...arrangement, design, ...(Object.keys(others).length > 0 && { otherDesigns: others }) } };
}

/** The compact cap card is a single line, so it takes its own row instead of
 *  stretching to the pay card's height. A width the viewer chose still wins.
 *  Classic and Flow always give the cap card its own row. */
export function layoutWidths(options: DashboardOptions): CardWidths | undefined {
  const { widths, capDetail } = options;
  const design = designFor(options);
  return (design === "clean" || design === "bold") && capDetail === "compact" && (widths?.cap ?? "auto") === "auto" ? { ...widths, cap: "full" } : widths;
}
