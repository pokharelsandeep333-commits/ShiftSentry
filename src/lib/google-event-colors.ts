/**
 * Google Calendar's fixed event colours, by the id the API sends as
 * `colorId` ("1" to "11"), in the order Google Calendar's own colour menu
 * lists them. The hex values are the ones that menu draws (the API's
 * `/colors` endpoint still returns an older, paler set), so the swatch a
 * person picks here looks like the one they chose on the event.
 *
 * A plain module so server and client code can both read it.
 */
export const GOOGLE_EVENT_COLORS: { id: number; name: string; hex: string }[] = [
  { id: 11, name: "Tomato", hex: "#d50000" },
  { id: 4, name: "Flamingo", hex: "#e67c73" },
  { id: 6, name: "Tangerine", hex: "#f4511e" },
  { id: 5, name: "Banana", hex: "#f6bf26" },
  { id: 2, name: "Sage", hex: "#33b679" },
  { id: 10, name: "Basil", hex: "#0b8043" },
  { id: 7, name: "Peacock", hex: "#039be5" },
  { id: 9, name: "Blueberry", hex: "#3f51b5" },
  { id: 1, name: "Lavender", hex: "#7986cb" },
  { id: 3, name: "Grape", hex: "#8e24aa" },
  { id: 8, name: "Graphite", hex: "#616161" },
];

export function googleEventColorName(id: number | null | undefined) {
  return GOOGLE_EVENT_COLORS.find((color) => color.id === id)?.name ?? null;
}
