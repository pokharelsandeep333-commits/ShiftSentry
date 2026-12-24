import assert from "node:assert/strict";
import { test } from "node:test";
import { CARDS, DEFAULT_FORMATS, DESIGNS, cardsFor, dashboardRows, displayFor, formatsFor, hideCard, placeCard, type CardId } from "./display-preferences";
import { parseDurationToMinutes } from "../components/shifts/time-parsing";
import { designFor, isArranged, layoutWidths, resetDesign, switchDesign } from "./dashboard-design";
import { dashboardOptionsFor, dashboardOptionsSchema, missingDashboardOptionsColumn } from "./dashboard-options";
import { dashboardPreviewData } from "./dashboard-preview";

test("defaults preserve the original dashboard and formats", () => {
  assert.deepEqual(formatsFor({ time_format: "other", date_format: "x" }), DEFAULT_FORMATS);
  const display = displayFor({});
  assert.equal(display.dayLabel("2026-12-18"), "Dec 18, 2026");
  assert.equal(display.formatMinutes(270), "4h 30m");
  assert.equal(display.stamp("2026-12-18T18:00Z", "America/Chicago", "h:mm a"), "12:00 PM");
  assert.deepEqual(dashboardRows(cardsFor(), true, true, false, {}, "classic"), [["cap"], ["climb", "next", "payday"], ["earnings", "history"], ["periods"], ["recent"], ["clock"]]);
});

test("flow is the design until the viewer picks one", () => {
  assert.equal(designFor({}), "flow");
  assert.equal(designFor(dashboardOptionsFor(undefined)), "flow");
  for (const design of DESIGNS) assert.equal(designFor(dashboardOptionsFor({ design })), design);
});

test("each design keeps its own rows and gives every card one place", () => {
  assert.deepEqual(dashboardRows(cardsFor(), true, true, false, {}, "clean"),
    [["cap", "climb"], ["next", "payday"], ["earnings", "history"], ["periods"], ["recent"], ["clock"]]);
  assert.deepEqual(dashboardRows(cardsFor(), true, true, false, {}, "bold"), dashboardRows(cardsFor(), true, true, false, {}, "clean"));
  // Flow has one column of cards, with only Up next and Payday together beside it.
  assert.deepEqual(dashboardRows(cardsFor(), true, true, false, {}, "flow"), [["cap"], ["climb"], ["next", "payday"], ["earnings"], ["history"], ["periods"], ["recent"], ["clock"]]);
  assert.deepEqual(dashboardRows(["payday", "next", "cap"], true, true, false, {}, "flow"), [["payday", "next"], ["cap"]]);
  assert.deepEqual(dashboardRows(["climb", "payday", "next"], true, true, false, {}, "classic"), [["climb", "payday"], ["next"]]);
  for (let mask = 1; mask < 2 ** CARDS.length; mask++) {
    const cards: CardId[] = CARDS.filter((_, i) => mask & (1 << i));
    for (const design of DESIGNS) assert.deepEqual(dashboardRows(cards, true, true, false, {}, design).flat(), cards);
  }
});

test("a compact cap card takes a full row only in Clean and Bold", () => {
  assert.deepEqual(layoutWidths({ design: "clean", capDetail: "compact", widths: { next: "pair" } }), { next: "pair", cap: "full" });
  assert.deepEqual(layoutWidths({ design: "bold", capDetail: "compact", widths: { cap: "pair" } }), { cap: "pair" });
  assert.equal(layoutWidths({ design: "clean", capDetail: "standard" }), undefined);
  assert.equal(layoutWidths({ capDetail: "compact" }), undefined);
  assert.equal(layoutWidths({ design: "flow", capDetail: "compact" }), undefined);
});

test("numeric formats use local dates and 24-hour time without changing date keys", () => {
  const display = displayFor({ date_format: "dmy", time_format: "24h" });
  assert.equal(display.stamp("2026-12-18T03:05Z", "America/Chicago", "EEE, MMM d, h:mm a"), "Thu, 17/12/2026, 21:05");
  assert.equal(display.stamp("2026-12-18T06:00Z", "America/Chicago", "h:mm a"), "00:00");
  assert.equal(display.stamp("2026-12-18T03:05Z", "America/Chicago", "yyyy-MM-dd"), "2026-12-17");
  assert.equal(display.formatPayPeriod({ start: "2026-12-28", end: "2027-01-04" }), "28/12/2026 – 03/01/2027");
  assert.equal(displayFor({ date_format: "mdy" }).dayLabel("2026-12-18"), "12/18/2026");
  assert.equal(displayFor({ date_format: "iso" }).dayLabel("2026-12-18"), "2026-12-18");
});

test("decimal hours preserve every editable minute when parsed", () => {
  const display = displayFor({ hours_format: "decimal" });
  assert.equal(display.formatMinutes(270), "4.5h");
  for (let minutes = 0; minutes <= 1440; minutes++) assert.equal(parseDurationToMinutes(display.formatMinutes(minutes)), minutes);
});

test("saved cards are ordered and validated", () => {
  for (const invalid of [[], ["cap", "cap"], ["other"], ["constructor"]]) assert.deepEqual(cardsFor(invalid), CARDS);
  assert.deepEqual(cardsFor(["recent", "clock", "cap"]), ["recent", "clock", "cap"]);
});

test("rows keep every visible card exactly once and keep a running clock reachable", () => {
  assert.deepEqual(dashboardRows(["cap", "periods"], false, true, true), [["clock"], ["cap"]]);
  assert.deepEqual(dashboardRows(["periods", "clock"], false, false, false), []);
  for (let mask = 1; mask < 2 ** CARDS.length; mask++) {
    const cards: CardId[] = CARDS.filter((_, i) => mask & (1 << i));
    assert.deepEqual(dashboardRows(cards, true, true, false).flat(), cards);
    assert.deepEqual(dashboardRows(cards.reverse(), true, true, false).flat(), cards);
  }
});

test("the canvas adds and hides cards without losing or doubling one", () => {
  const cards: CardId[] = ["cap", "climb", "next", "recent"];
  assert.deepEqual(placeCard(cards, "recent", 0), ["recent", "cap", "climb", "next"]);
  assert.deepEqual(placeCard(cards, "cap", 3), ["climb", "next", "recent", "cap"]);
  assert.deepEqual(placeCard(cards, "cap", 99), ["climb", "next", "recent", "cap"]);
  assert.deepEqual(placeCard(cards, "next", -4), ["next", "cap", "climb", "recent"]);
  // From the hidden tray: inserted, not swapped.
  assert.deepEqual(placeCard(cards, "earnings", 2), ["cap", "climb", "earnings", "next", "recent"]);
  assert.deepEqual(hideCard(cards, "climb"), ["cap", "next", "recent"]);
  assert.deepEqual(hideCard(cards, "earnings"), cards);
  assert.deepEqual(hideCard(["clock"], "clock"), ["clock"]);
  assert.deepEqual(cards, ["cap", "climb", "next", "recent"]);
  for (const id of CARDS) for (let index = -1; index <= CARDS.length + 1; index++) {
    const placed = placeCard(cards, id, index);
    assert.equal(new Set(placed).size, placed.length);
    assert.ok(placed.includes(id));
    assert.deepEqual(cardsFor(placed), placed);
  }
});

test("manual widths override legacy pairs and retain reading order when a card is absent", () => {
  const cards = cardsFor(["next", "clock", "earnings", "history", "cap"]);
  const widths = { next: "pair", history: "full" } as const;
  assert.deepEqual(dashboardRows(cards, true, true, false, widths), [["next", "clock"], ["earnings"], ["history"], ["cap"]]);
  assert.deepEqual(dashboardRows(cards, true, false, false, widths), [["next", "earnings"], ["history"], ["cap"]]);
  assert.deepEqual(dashboardRows(["recent"], true, true, true, { clock: "full" }), [["clock"], ["recent"]]);
});

test("dashboard preferences accept only known controls and restore legacy defaults", () => {
  const options = { design: "classic", widths: { next: "pair" }, nextCount: 3, earningsDefault: "payPeriod" };
  assert.deepEqual(dashboardOptionsFor(options), options);
  assert.deepEqual(dashboardOptionsFor({ design: "bold" }), { design: "bold" });
  assert.deepEqual(dashboardOptionsFor(undefined), {});
  for (const value of [{ design: "new" }, { capDetail: "short" }, { widths: { unknown: "full" } }, { recentCount: 11 }, { historyJobs: ["other"] }]) {
    assert.equal(dashboardOptionsSchema.safeParse(value).success, false);
  }
});

test("each design keeps its own cards, layout and detail", () => {
  const original = { cards: [...CARDS], options: {} };
  const flow = { cards: CARDS.filter((id) => id !== "recent"), options: { layout: { cap: [0, 0, 6, 13] as [number, number, number, number] }, capDetail: "compact" as const, earningsDefault: "week" as const } };
  assert.equal(isArranged(original), false);
  assert.equal(isArranged({ cards: [...CARDS], options: { design: "bold", earningsDefault: "week" } }), false);
  assert.equal(isArranged(flow), true);

  // Another design opens as it comes, and shares only what is no arrangement.
  const classic = switchDesign(flow, "classic");
  assert.deepEqual(classic.cards, [...CARDS]);
  assert.equal(isArranged(classic), false);
  assert.deepEqual(classic.options, { design: "classic", earningsDefault: "week", otherDesigns: { flow: { cards: flow.cards, layout: flow.options.layout, capDetail: "compact" } } });

  // Arranging it, or putting it back, leaves the first alone, which comes back as it was left.
  const arranged = { cards: ["clock", "cap"] as CardId[], options: { ...classic.options, recentCount: 10 } };
  const back = switchDesign(arranged, "flow");
  assert.deepEqual(back, { cards: flow.cards, options: { ...flow.options, design: "flow", otherDesigns: { classic: { cards: ["clock", "cap"], recentCount: 10 } } } });
  assert.deepEqual(switchDesign(back, "classic"), arranged);
  assert.deepEqual(switchDesign(resetDesign(back), "classic").options, { design: "classic", earningsDefault: "week", recentCount: 10 });
  assert.deepEqual(resetDesign(arranged), classic);

  // Whatever is made this way can be stored, and picking the design in use changes nothing.
  for (const { options } of [classic, arranged, back, switchDesign(back, "bold")]) assert.deepEqual(dashboardOptionsFor(JSON.parse(JSON.stringify(options))), options);
  assert.deepEqual(switchDesign(original, "flow"), { cards: [...CARDS], options: { design: "flow" } });
  for (const otherDesigns of [{ other: {} }, { flow: { cards: [] } }, { flow: { cards: ["cap", "cap"] } }, { flow: { design: "bold" } }, { flow: { recentCount: 11 } }]) {
    assert.equal(dashboardOptionsSchema.safeParse({ otherDesigns }).success, false);
  }
});

test("only a missing dashboard options column triggers compatibility mode", () => {
  assert.equal(missingDashboardOptionsColumn({ code: "42703", message: "column profiles.dashboard_options does not exist" }), true);
  assert.equal(missingDashboardOptionsColumn({ code: "PGRST204", message: "Could not find the 'dashboard_options' column of 'profiles' in the schema cache" }), true);
  assert.equal(missingDashboardOptionsColumn({ code: "42703", message: "column profiles.dashboard_cards does not exist" }), false);
  assert.equal(missingDashboardOptionsColumn({ code: "42501", message: "access denied to dashboard_options" }), false);
  assert.equal(missingDashboardOptionsColumn(null), false);
});

test("the preview provides full-length examples and a real current pay period", () => {
  const job = { id: "b33966a1-f182-4e13-ad08-7bfd385770e4", name: "Library", color: "#123456" };
  const preview = dashboardPreviewData([job]);
  assert.equal(preview.upcomingShifts.length, 4);
  assert.equal(preview.recentShifts.length, 10);
  assert.equal(preview.monthlyJobAllocation.series[0].id, job.id);
  assert.ok(preview.payPeriods[0].current.worked.netCents > 0);
});
