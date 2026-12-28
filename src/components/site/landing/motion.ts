import type Lenis from "lenis";
import capCard from "@/components/dashboard/classic/dashboard.module.css";
import { ACCENTS, accentPreference, applyAccent } from "@/lib/accent";
import { sidewaysWheel } from "@/lib/sideways-wheel";
import { ALERT_PERCENT, clockTime, dollars, duration, durationParts, PAY_CLIMB, PAY_CLIMB_CENTS, PAY_CLIMB_NOW, refusal, SATURDAY, SATURDAY_STARTS, SITE_JOBS, SITE_SHIFTS, toQuarter, WEEK_LIMIT_HOURS, weekNumbers, type SiteShift } from "@/lib/site-week";
import { between, clamp, follow, mix, pressSpring, settle, smooth } from "../ease";
import { glassIn, holdStill, isStill } from "../glass";

/**
 * The new landing's motion. ScrollCraft (`src/vendor/scrollcraft`) pins the
 * first act and brings its captions in and out; Lenis smooths the wheel; the
 * rest is here, as one function of where the page is scrolled to (`drive`),
 * written straight to inline styles. React renders none of it again.
 *
 * `t` is how many windows of the first act have gone by, 0 to 4.4:
 *   0 to 0.8    the Overview grows out of its frame until it fills the window
 *   1.0 to 1.4  its weekly limit card lets go and becomes the week's header
 *   1.4 to 3.0  the week plays, shift by shift (`PLAY`), zooming in on Saturday
 *   3.06 on     Saturday is the visitor's to drag
 * After it the pay sheet slides up over the week.
 *
 * Sizes are measured in `layout`, never while scrolling. Everything is taken
 * down by the function `startLanding` returns.
 */
type LenisClass = new (options: ConstructorParameters<typeof Lenis>[0]) => Lenis;
type Act = { el: HTMLElement; top: number; height: number; span: number };
type Engine = { layout: () => void; read: () => void; acts: Act[]; worlds: unknown[]; clips: unknown[] };
type ScrollCraft = { mount: (root: Element) => Engine; instances: Engine[] };

/** Phones, and tablets held upright; the same query as landing.css. */
const SMALL = "(max-width:760px),(max-width:1100px) and (orientation:portrait)";
/** The week as the scroll plays it: [t, hour of the week]. It hurries through the nights. */
const PLAY = [[1.4, 5], [1.46, 9], [1.68, 13], [1.76, 40], [1.98, 45], [2.08, 60], [2.28, 64], [2.38, 110], [2.58, 113], [2.7, 130], [2.98, 135], [9, 135]] as const;
const WEEK_AT = 3.25;
const LIVE_AT = 3.06;
/** How far each card floats above the page before it settles in, in pixels. */
const LIFT = { cap: 14, climb: 10, next: 12, payday: 8, recent: 6 } as const;
const CARDS = ["cap", "climb", "next", "payday", "recent"] as const;
const TWIN_REST = [52, 34, 44, 26, 20];

const shift3 = (x: number, y: number, z = 0) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(1)}px)`;

function hourAt(t: number) {
  if (t <= PLAY[0][0]) return PLAY[0][1];
  for (let index = 1; index < PLAY.length; index++) {
    const [from, start] = PLAY[index - 1], [to, end] = PLAY[index];
    if (t <= to) return mix(start, end, (t - from) / (to - from));
  }
  return 135;
}

export function startLanding(root: HTMLElement, LenisScroll: LenisClass) {
  const page = document.documentElement;
  const ends = new AbortController();
  const { signal } = ends;
  const el = (name: string) => {
    const found = root.querySelector<HTMLElement>(`[data-l="${name}"]`);
    if (!found) throw new Error(`The landing has no ${name}`);
    return found;
  };
  const all = (selector: string, inside: Element = root) => Array.from(inside.querySelectorAll<HTMLElement>(selector));
  const text = (node: HTMLElement, value: string) => { if (node.textContent !== value) node.textContent = value; };
  const small = matchMedia(SMALL);

  /* ---- the parts ---- */
  const act = el("act"), stage = act.querySelector<HTMLElement>(".stage")!, win = el("win"), pane = el("pane"), view = el("view"), sheet = el("sheet");
  const hero = el("hero"), meet = el("meet"), week = el("week"), dock = el("dock"), lane = el("lane"), track = el("track"), low = el("low"), total = el("total");
  const now = el("now"), nowTime = el("now-time"), saturday = el("saturday"), saturdayName = el("saturday-name"), verdict = el("verdict"), facts = el("facts");
  const dockCard = dock.querySelector("section")!;
  const segments = all("[data-seg]", dock), blocks = all("[data-shift]", track), chips = all("[data-job]", low), handles = all("[data-edge]", saturday);
  const backdrop = sheet.querySelector<HTMLElement>(".ov__bg")!;
  const parts = Object.fromEntries(all("[data-part]", sheet).map((node) => [node.dataset.part!, { el: node, x: 0, y: 0, w: 0, h: 0 }]));
  const says = { hours: el("hours"), percent: el("percent"), scheduled: el("scheduled"), left: el("left"), leftLabel: el("left-label"), count: el("count"), total: el("total-net"), span: el("span"), length: el("length"), refused: el("refused"), refusal: el("refusal"), fits: el("fits"), net: el("net"), week: el("week-hours") };
  const swipe = el("swipe"), tones = el("tones"), sheen = el("sheen"), toneSaid = el("tone-said");
  const payCard = el("pay-card"), payDrawn = el("pay-drawn"), payCursor = el("pay-cursor"), payNet = el("pay-net"), payNote = el("pay-note");
  const paySteps = all(".pay__step", payDrawn), payDays = all(".pay__days li", payCard);
  const clashRule = root.querySelector<HTMLElement>('[data-rule="clash"]')!, nightRule = root.querySelector<HTMLElement>('[data-rule="night"]')!, slipsRule = root.querySelector<HTMLElement>('[data-rule="slips"]')!;
  const clash = el("clash"), clashTime = el("clash-time"), clashSays = el("clash-says"), night = el("night"), nightBefore = el("night-before"), nightAfter = el("night-after");
  const slips = all(".slips__v li", slipsRule);
  const end = el("end"), endPage = el("end-page"), endWords = el("end-words"), curtainLeft = el("curtain-left"), curtainRight = el("curtain-right");

  /* The Overview at the end is a copy of the first. */
  const twin = sheet.cloneNode(true) as HTMLElement;
  for (const node of [twin, ...all("[data-l]", twin)]) node.removeAttribute("data-l");
  endPage.replaceChildren(twin);
  const twinCards = CARDS.map((name) => twin.querySelector<HTMLElement>(`[data-part="${name}"]`)!);
  for (const card of twinCards) card.style.setProperty("--up", "1");

  /* ---- the engine and the smooth scroll ---- */
  const craft = (window as unknown as { ScrollCraft: ScrollCraft }).ScrollCraft;
  const engine = craft.mount(root);
  const pinned = engine.acts[0];
  const lenis = new LenisScroll({ lerp: 0.12, autoRaf: false });
  lenis.on("scroll", () => engine.read());
  const glideTo = (y: number) => lenis.scrollTo(y, { duration: 1.6, force: true });

  /* ---- where everything sits ---- */
  const at = {
    vw: 0, vh: 0, small: false, wrap: 0, side: 0,
    /* the whole Overview: its size, and its scale and corner once it fills the window */
    width: 0, height: 0, scale: 1, left: 0, top: 0,
    /* the first screen: the frame, and the Overview's middle and scale in it */
    frame: { x: 0, y: 0, w: 0, h: 0, inset: 0 }, pose: { x: 0, y: 0, k: 1 },
    /* the week */
    dockHeight: 0, dockFacts: 0, dockScale: 1, dockLeft: 0, dockTop: 0, labels: [] as number[], day: 0, zoom: 1,
  };

  /** The largest the Overview can be, lifted cards included, in the frame beside the headline. */
  function fitFirstScreen(heroBottom: number) {
    const { vw, vh, small, side } = at;
    const words = Math.max(...all(".hero-line > span, p", hero).map((node) => node.getBoundingClientRect().width));
    const x = small ? 10 : hero.getBoundingClientRect().left + words + (vw < 1100 ? 26 : clamp(vw * 0.044, 40, 76));
    const frame = { x, y: small ? heroBottom + 18 : 84 + clamp((vh - 800) * 0.1, 0, 40), w: (small ? vw - 10 : vw - side) - x, h: 0, inset: small ? 0 : 10 };
    const bar = small ? 0 : 50, edge = small ? 8 : 10;
    const x0 = frame.x + edge, x1 = frame.x + frame.w - edge, y0 = frame.y + (small ? edge : bar);
    const corners: [number, number, number][] = [[0, 0, 0], [at.width, 0, 0], [0, at.height, 0], [at.width, at.height, 0]];
    for (const name of CARDS) for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) corners.push([parts[name].x + a * parts[name].w, parts[name].y + b * parts[name].h, LIFT[name] + 8]);
    // Seen in the stage's perspective, from its 50% 40%, 2200px away.
    const box = (X: number, Y: number, k: number) => {
      let left = 1e9, right = -1e9, top = 1e9;
      for (const [cx, cy, cz] of corners) {
        const near = 2200 / (2200 - cz * k / 0.57);
        const u = vw * 0.5 + (X + (cx - at.width / 2) * k - vw * 0.5) * near, v = vh * 0.4 + (Y + (cy - at.height / 2) * k - vh * 0.4) * near;
        if (small && v > vh + 60) continue;
        left = Math.min(left, u); right = Math.max(right, u); top = Math.min(top, v);
      }
      return { left, right, top };
    };
    let k = 0.4, X = (x0 + x1) / 2, Y = vh * 0.6;
    for (let round = 0; round < 40; round++) {
      const seen = box(X, Y, k);
      k = Math.min(k * mix(1, (x1 - x0) / (seen.right - seen.left), 0.6), 1);
      const next = box(X, Y, k);
      X += ((x0 + x1) / 2 - (next.left + next.right) / 2) * 0.8;
      Y += (y0 - next.top) * 0.8;
    }
    frame.h = vh + 60 - frame.y;
    if (!small) {
      // It always runs off the bottom of the screen: in a tall window it comes down a little, and then its page is longer.
      const missing = Math.max(0, vh + 16 - frame.y - bar - at.height * k), down = Math.min(missing, vh * 0.09);
      const longer = (missing - down) / k;
      if (longer) sheet.style.minHeight = `${at.height += longer}px`;
      frame.y += down;
      Y += down + longer * k / 2;
      frame.h = vh + 60 - frame.y;
      frame.inset = 0;
      pane.dataset.open = "";
    }
    at.frame = frame;
    at.pose = { x: X, y: Y, k };
    tones.style.left = `${((x0 + x1) / 2).toFixed(1)}px`;
    tones.style.bottom = small ? "" : `${vh - frame.y - bar + 6}px`;
  }

  /** The Overview behind the ending, from lying back (0) to standing (1). */
  function stand(up: number, mouseX: number, mouseY: number, time: number) {
    const top = endWords.offsetTop + endWords.offsetHeight + (at.small ? 34 : 40) + (1 - up) * 110;
    const size = at.scale * mix(0.8, at.small ? 0.96 : at.vh < 780 ? 0.87 : 0.93, up);
    twin.style.transform = `${shift3(at.vw / 2 - mouseX * 14, top)} rotateX(${(mix(64, at.small ? 14 : 20, up) - mouseY * 4).toFixed(2)}deg) rotateY(${(mouseX * 5).toFixed(2)}deg) scale(${size.toFixed(4)}) translate(${-at.width / 2}px,0)`;
    twinCards.forEach((card, index) => { card.style.transform = shift3(0, 0, mix(190, TWIN_REST[index], up) + Math.sin(time * 0.8 + index * 1.7) * 5); });
  }

  function layout() {
    const vw = at.vw = page.clientWidth, vh = at.vh = innerHeight, isSmall = at.small = small.matches;
    sheet.style.minHeight = "";
    twin.style.width = sheet.style.width = isSmall ? `${vw < 700 ? vw - 16 : Math.min(820, vw - 40)}px` : "";
    for (const part of Object.values(parts)) {
      let node: HTMLElement | null = part.el, x = 0, y = 0;
      part.w = node.offsetWidth;
      part.h = node.offsetHeight;
      while (node && node !== sheet) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
      part.x = x + part.w / 2;
      part.y = y + part.h / 2;
    }
    at.width = sheet.offsetWidth;
    at.height = sheet.offsetHeight;
    at.wrap = low.clientWidth - 2 * parseFloat(getComputedStyle(low).paddingLeft);
    at.side = (vw - at.wrap) / 2;
    at.scale = isSmall ? 1 : Math.min((at.wrap + 40) / at.width, clamp(vh / 760, 1.12, 1.5));
    at.left = (vw - at.width * at.scale) / 2;
    at.top = meet.offsetTop + meet.offsetHeight + (isSmall ? 18 : 20);
    fitFirstScreen(hero.offsetTop + hero.offsetHeight);

    const cap = parts.cap;
    dock.style.width = `${cap.w}px`;
    dockCard.style.height = "";
    at.dockHeight = dockCard.offsetHeight;
    // On a phone the card has to be low, so its two facts fold away as it docks.
    at.dockFacts = isSmall && cap.w < 600 ? facts.offsetHeight + 16 : 0;
    const docked = at.dockHeight - at.dockFacts;
    at.dockScale = isSmall ? (vw - 24) / cap.w : Math.min(vh * 0.262 / docked, (at.wrap - (vw < 1000 ? 210 : 300)) / cap.w, clamp(vh / 950, 1, 1.35));
    at.dockLeft = isSmall ? 12 : at.side;
    at.labels = blocks.map((block) => (block.firstElementChild as HTMLElement).scrollWidth + 46);
    const laneHeight = Math.round(isSmall ? clamp(vh * 0.128, 80, 120) : clamp(vh * (vh < 620 ? 0.137 : 0.16), 76, 220));
    at.day = Math.max(vw * (isSmall ? 1.75 : 0.66), isSmall ? 0 : 760);
    at.zoom = isSmall ? 1.9 : 1.75;
    const over = isSmall ? (vh < 760 ? 34 : 40) : clamp(vh * 0.07, 38, 64), under = isSmall ? (vh < 760 ? 14 : 22) : clamp(vh * 0.04, 18, 40);
    const first = isSmall ? 72 : 78, needs = docked * at.dockScale + over + 28 + laneHeight + under + low.offsetHeight;
    at.dockTop = first + Math.max(0, (vh - first - 14 - needs) * (isSmall ? 0.35 : 0.46));
    const laneTop = at.dockTop + docked * at.dockScale + over;
    total.style.right = `${at.side}px`;
    total.style.top = `${at.dockTop}px`;
    total.style.height = `${docked * at.dockScale}px`;
    lane.style.top = `${laneTop}px`;
    lane.style.setProperty("--lh", `${laneHeight}px`);
    low.style.top = `${laneTop + 28 + laneHeight + under}px`;

    // The ending is as tall as it needs to be to show the weekly limit, the whole climb and the next
    // shifts, and it stops in the gap under them.
    stand(1, 0, 0, 0);
    const from = end.getBoundingClientRect().top;
    const days = twin.querySelector(".ov__days")!.getBoundingClientRect().top - from;
    const payday = twinCards[3].getBoundingClientRect().top - from, next = twinCards[2].getBoundingClientRect().bottom - from;
    end.style.height = `${Math.round(isSmall ? days - 6 : Math.min(days - 4, Math.max(payday - 3, next + 4)))}px`;
    view.dataset.placed = tones.dataset.placed = "";
  }

  /* ---- the week's numbers, on the docked card and in the verdict ---- */
  let live = false;
  let mine: SiteShift = { ...SATURDAY };
  let saidHours = -1;

  function showNumbers(worked: number[], added: SiteShift | null) {
    const week = weekNumbers(worked, added);
    worked.forEach((hours, index) => {
      segments[index].style.width = `${toQuarter(hours) / WEEK_LIMIT_HOURS * 100}%`;
      segments[index].style.background = SITE_JOBS[SITE_SHIFTS[index].job].color;
    });
    const before = week.hours - week.saturdayHours;
    segments[4].style.width = `${clamp(week.saturdayHours, 0, WEEK_LIMIT_HOURS - before) / WEEK_LIMIT_HOURS * 100}%`;
    segments[4].style.background = SITE_JOBS[added?.job ?? 1].color;
    dock.dataset.tone = week.tone;
    dock.toggleAttribute("data-over", week.overWeek);
    if (week.percent >= ALERT_PERCENT) text(says.percent, `${week.percent}% of limit`);
    else if (week.overJob) text(says.percent, "Over the desk's limit");
    if (week.hours !== saidHours) {
      saidHours = week.hours;
      says.hours.replaceChildren(...durationParts(week.hours).flatMap(([value, unit], index) => {
        const small = document.createElement("span");
        small.className = capCard.capUnit;
        small.textContent = unit;
        return [`${index ? " " : ""}${value}`, small];
      }));
    }
    text(says.scheduled, `${duration(week.hours)} scheduled`);
    text(says.leftLabel, week.overWeek ? "Over limit" : "Remaining");
    text(says.left, duration(Math.abs(WEEK_LIMIT_HOURS - week.hours)));
    text(says.count, String(week.shifts));
    text(says.total, dollars(week.cents));
    if (!added) return;
    const why = refusal(week);
    text(says.span, `${clockTime(toQuarter(added.from))} to ${clockTime(toQuarter(added.to))}`);
    text(says.length, duration(week.saturdayHours));
    says.refused.hidden = !why;
    says.fits.hidden = Boolean(why);
    if (why) text(says.refusal, why);
    text(says.net, dollars(Math.round(week.saturdayHours * SITE_JOBS[added.job].netCentsPerHour)));
    text(says.week, `${duration(week.hours)} of ${WEEK_LIMIT_HOURS}h`);
    saturday.toggleAttribute("data-clash", Boolean(why));
  }

  function placeSaturday({ from, to, job }: SiteShift) {
    saturday.style.left = `${from / 168 * 100}%`;
    saturday.style.width = `${(to - from) / 168 * 100}%`;
    saturday.style.setProperty("--job", SITE_JOBS[job].color);
    text(saturdayName, SITE_JOBS[job].name);
    [from, to].forEach((hour, index) => {
      handles[index].setAttribute("aria-valuenow", String(Math.round((hour - SATURDAY_STARTS) * 60)));
      handles[index].setAttribute("aria-valuetext", clockTime(hour));
    });
  }

  /* ---- your turn: drag the shift, or either end of it, in quarter hours within Saturday ---- */
  const sunday = SATURDAY_STARTS + 24;
  let grab: { edge: string; x: number; from: number; to: number } | null = null;
  const pickJob = (job: number) => {
    mine.job = job === 0 ? 0 : 1;
    chips.forEach((chip, index) => { chip.setAttribute("aria-checked", String(index === job)); chip.tabIndex = index === job ? 0 : -1; });
  };
  saturday.addEventListener("pointerdown", (event) => {
    if (!live) return;
    const handle = (event.target as Element).closest<HTMLElement>("[data-edge]");
    grab = { edge: handle?.dataset.edge ?? "all", x: event.clientX, from: mine.from, to: mine.to };
    saturday.setPointerCapture(event.pointerId);
    handle?.focus({ preventScroll: true });
    event.preventDefault();
  }, { signal });
  saturday.addEventListener("pointermove", (event) => {
    if (!grab) return;
    const moved = toQuarter((event.clientX - grab.x) / (at.day * at.zoom) * 24);
    if (grab.edge === "start") mine.from = clamp(grab.from + moved, SATURDAY_STARTS, mine.to - 0.25);
    else if (grab.edge === "end") mine.to = clamp(grab.to + moved, mine.from + 0.25, sunday);
    else {
      const within = clamp(moved, SATURDAY_STARTS - grab.from, sunday - grab.to);
      mine.from = grab.from + within;
      mine.to = grab.to + within;
    }
  }, { signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) saturday.addEventListener(type, () => { grab = null; }, { signal });
  const KEYS: Record<string, number> = { ArrowLeft: -0.25, ArrowDown: -0.25, ArrowRight: 0.25, ArrowUp: 0.25, PageUp: 1, PageDown: -1 };
  for (const handle of handles) handle.addEventListener("keydown", (event) => {
    const by = KEYS[event.key];
    if (!by || !live) return;
    event.preventDefault();
    if (handle.dataset.edge === "start") mine.from = clamp(mine.from + by, SATURDAY_STARTS, mine.to - 0.25);
    else mine.to = clamp(mine.to + by, mine.from + 0.25, sunday);
  }, { signal });
  chips.forEach((chip, index) => {
    chip.addEventListener("click", () => pickJob(index), { signal });
    chip.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      pickJob(1 - index);
      chips[1 - index].focus();
    }, { signal });
  });
  // Tabbing to the week's controls from further up brings them on screen, ready to use.
  week.addEventListener("focusin", () => { if (!live) lenis.scrollTo(pinned.top + at.vh * WEEK_AT, { immediate: true, force: true }); }, { signal });

  /* ---- the mouse: a little light and lean, and the Overview's depth ---- */
  let mouseX = 0, mouseY = 0, aimX = 0, aimY = 0;
  let t = 0;
  // Real mouse movement only: some laptops with a touch screen say they have no mouse.
  const lean = { x: 0, y: 0, toX: 0, toY: 0, leaning: false };
  const press = pressSpring();
  let pressed = false, pressedUntil = 0;
  addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    aimX = event.clientX / innerWidth - 0.5;
    aimY = event.clientY / innerHeight - 0.5;
    if (t > 1) return;
    const area = t < 0.35 ? at.frame : { x: at.left, y: at.top, w: at.width * at.scale, h: at.vh - at.top };
    const height = Math.min(area.h, at.vh - area.y);
    const x = (event.clientX - area.x - area.w / 2) / (area.w / 2), y = (event.clientY - area.y - height / 2) / (height / 2);
    const near = Math.abs(x) < 1.6 && Math.abs(y) < 1.6;
    lean.toX = near ? clamp(x, -1, 1) : 0;
    lean.toY = near ? clamp(y, -1, 1) : 0;
  }, { passive: true, signal });
  page.addEventListener("pointerleave", () => { lean.toX = lean.toY = 0; }, { signal });
  const onLink = (event: Event) => Boolean((event.target as Element).closest("a, .hero__copy button"));
  act.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || event.button || t > 1 || onLink(event)) return;
    pressed = true;
    pressedUntil = performance.now() + 150;
  }, { signal });
  act.addEventListener("click", (event) => { if ((event as PointerEvent).pointerType === "touch" && t < 1 && !onLink(event)) pressedUntil = performance.now() + 150; }, { signal });
  for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, () => { pressed = false; }, { signal });

  /** The side of the Overview under the mouse sinks back, and a press pushes the whole of it in a little. */
  function sink(time: number, seconds: number) {
    const share = follow(0.0035, seconds);
    const amount = 5 * (1 - smooth(between(t, 0.03, 0.3))) + 2 * smooth(between(t, 0.72, 0.84)) * (1 - smooth(between(t, 0.88, 0.98)));
    lean.x += (lean.toX - lean.x) * share;
    lean.y += (lean.toY - lean.y) * share;
    const deep = press.step(pressed || time < pressedUntil, seconds);
    const x = -lean.y * amount * (1 + deep * 0.45), y = lean.x * amount * (1 + deep * 0.45), z = -46 * deep * Math.min(1, amount / 2);
    if (Math.abs(x) + Math.abs(y) < 0.004 && Math.abs(z) < 0.05) {
      if (lean.leaning) { lean.leaning = false; win.style.transform = ""; }
      return;
    }
    const { frame } = at, framed = t < 0.5;
    lean.leaning = true;
    win.style.transformOrigin = `${(framed ? frame.x + frame.w / 2 : at.vw / 2).toFixed(1)}px ${(framed ? frame.y + Math.min(frame.h, at.vh - frame.y) / 2 : at.vh / 2).toFixed(1)}px`;
    win.style.transform = `perspective(1100px) translateZ(${z.toFixed(2)}px) rotateX(${x.toFixed(3)}deg) rotateY(${y.toFixed(3)}deg)`;
  }

  /* ---- the first act ---- */
  const began = performance.now();
  let clock = 0;

  function driveOverview(time: number, dockShare: number) {
    const { vw, vh, frame, pose, small } = at;
    const arrive = settle((time - began) / 1250, 4);
    const away = smooth(between(t, 0.03, 0.27));
    hero.style.opacity = (1 - away).toFixed(3);
    hero.style.transform = away ? shift3(0, -away * 60) : "";
    hero.style.visibility = away > 0.99 ? "hidden" : "";
    hero.style.pointerEvents = away > 0.5 ? "none" : "";
    const met = smooth(between(t, 0.5, 0.76)), gone = smooth(between(t, 0.98, 1.14));
    meet.style.opacity = (met * (1 - gone)).toFixed(3);
    meet.style.transform = shift3(0, (1 - met) * 30 - gone * 30);
    const off = t > 0.2;
    tones.classList.toggle("off", off);
    swipe.classList.toggle("off", off);

    const framed = 1 - smooth(between(t, 0.03, 0.82)), leaving = between(t, 0.98, 1.22);
    const x = mix(at.left + at.width * at.scale / 2, pose.x, framed), y = mix(at.top + at.height * at.scale / 2, pose.y + (1 - arrive) * 140, framed);
    sheet.style.transform = framed > 0.0005
      ? `${shift3(x, y)} scale(${mix(at.scale, pose.k, framed).toFixed(4)}) translate(${-at.width / 2}px,${-at.height / 2}px)`
      : `${shift3(at.left, at.top)} scale(${at.scale.toFixed(4)})`;
    sheet.style.visibility = leaving >= 1 && dockShare >= 1 ? "hidden" : "";
    sheet.style.opacity = arrive.toFixed(3);

    // The frame opens until it is the whole window, and what is in it is cut to its shape on the way.
    const open = smooth(between(t, 0.04, 0.72)), shown = 1 - smooth(between(t, 0.5, 0.76));
    const left = mix(frame.x, -2, open), top = mix(frame.y, -2, open), width = mix(frame.w, vw + 4, open), height = mix(frame.h, vh + 4, open), round = mix(small ? 26 : 32, 0, open), inset = frame.inset * (1 - open);
    Object.assign(pane.style, { display: "block", opacity: (shown * arrive).toFixed(3), left: `${left.toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${width.toFixed(1)}px`, height: `${height.toFixed(1)}px`, borderRadius: `${round.toFixed(1)}px` });
    view.style.clipPath = open < 1 ? `inset(${[top, vw - left - width + inset, vh - top - height + inset, left + inset].map((edge) => `${Math.max(0, edge).toFixed(1)}px`).join(" ")} round ${Math.max(0, round - inset * 0.8).toFixed(1)}px)` : "";

    backdrop.style.opacity = (1 - leaving).toFixed(3);
    for (const name of ["side", "head"]) parts[name].el.style.opacity = (1 - leaving).toFixed(3);
    CARDS.forEach((name, index) => {
      const { style } = parts[name].el;
      const wait = [0, 0.06, 0.1, 0.04, 0.08][index];
      const up = (1 - smooth(between(t, 0.03 + wait, 0.72 + wait))), landed = settle((time - began) / 1000 - index * 0.14, 4);
      const drop = name === "cap" ? 0 : smooth(between(t, 0.98 + index * 0.03, 1.2 + index * 0.03));
      style.opacity = (1 - drop).toFixed(3);
      style.setProperty("--up", (up * landed).toFixed(3));
      style.transform = shift3(0, drop * 120, (LIFT[name] * pose.k / 0.57 * landed + Math.sin(clock * 0.8 + index * 1.7) * 3) * up);
    });
  }

  function driveWeek(dockShare: number) {
    const { vw } = at;
    const on = t > 1;
    week.style.visibility = on ? "visible" : "hidden";
    parts.cap.el.style.visibility = on ? "hidden" : "";
    if (!on) { live = false; return; }

    // The limit card leaves the page and becomes the week's header.
    const cap = parts.cap;
    dock.style.transform = `${shift3(mix(at.left + (cap.x - cap.w / 2) * at.scale, at.dockLeft, dockShare), mix(at.top + (cap.y - cap.h / 2) * at.scale, at.dockTop, dockShare))} scale(${mix(at.scale, at.dockScale, dockShare).toFixed(4)})`;
    if (at.dockFacts) {
      dockCard.style.height = `${(at.dockHeight - at.dockFacts * dockShare).toFixed(1)}px`;
      dockCard.style.overflow = "hidden";
      facts.style.opacity = (1 - between(dockShare, 0, 0.6)).toFixed(3);
    }
    const arrive = settle(between(t, 1.22, 1.48));
    lane.style.opacity = low.style.opacity = arrive.toFixed(3);
    total.style.opacity = between(t, 1.24, 1.44).toFixed(3);

    // The lane slides under a line that stands still, then comes closer for Saturday.
    const hour = hourAt(t), zoomed = smooth(between(t, 2.5, 2.78)), day = at.day * mix(1, at.zoom, zoomed), middle = mix(hour, 132.3, zoomed);
    lane.style.setProperty("--dw", `${day.toFixed(1)}px`);
    track.style.transform = shift3(vw / 2 - middle / 24 * day + (1 - arrive) * vw * 0.5, 0);
    const line = vw / 2 + (hour - middle) / 24 * day;
    now.style.transform = shift3(line, 0);
    nowTime.style.marginLeft = `${(clamp(line, 62, vw - 62) - line).toFixed(1)}px`;
    text(nowTime, clockTime(toQuarter(hour), true));
    const isLive = t > LIVE_AT;
    if (isLive !== live) {
      live = isLive;
      lane.classList.toggle("live", live);
      mine = { ...SATURDAY };
      pickJob(SATURDAY.job);
    }
    now.style.opacity = live ? "0" : arrive.toFixed(3);

    // Before the week plays, the card still holds the hours it had on the page, and they drain away.
    const drained = 1 - smooth(between(t, 1.08, 1.38));
    const played = SITE_SHIFTS.map(({ from, to }) => clamp(hour - from, 0, to - from));
    blocks.forEach((block, index) => {
      const hours = t < 1.4 ? 0 : played[index];
      block.style.width = `${hours / 168 * 100}%`;
      block.toggleAttribute("data-off", hours < 0.12);
      (block.firstElementChild as HTMLElement).style.opacity = between(hours / 24 * day, at.labels[index], at.labels[index] + 24).toFixed(2);
    });
    const added: SiteShift | null = live ? mine : hour >= SATURDAY.from + 0.05 ? { ...SATURDAY, to: Math.max(SATURDAY.from + 0.25, hour) } : null;
    saturday.toggleAttribute("data-off", !added);
    if (added) {
      placeSaturday(added);
      saturdayName.style.opacity = between((added.to - added.from) / 24 * day, saturdayName.scrollWidth + 24, saturdayName.scrollWidth + 44).toFixed(2);
    }
    showNumbers(t < 1.4 ? SITE_SHIFTS.map(({ from, to }) => (to - from) * drained) : played, added);
    const said = smooth(between(t, 2.8, 2.98));
    verdict.style.opacity = said.toFixed(3);
    verdict.style.visibility = said < 0.01 ? "hidden" : "";
  }

  /* ---- the sections after it. `passing` is how far one has come through the window, or -1 while it is out of sight ---- */
  function passing(node: HTMLElement) {
    const { top, bottom, height } = node.getBoundingClientRect();
    return bottom < -50 || top > at.vh + 50 ? -1 : (at.vh - top) / (at.vh + height);
  }

  function driveSections(time: number) {
    let p = passing(payCard);
    if (p >= 0) {
      const x = between(p, 0.12, 0.4) * 1000;
      let index = 1;
      while (index < PAY_CLIMB.length - 1 && PAY_CLIMB[index][0] < x) index++;
      const [x0, y0] = PAY_CLIMB[index - 1], [x1, y1] = PAY_CLIMB[index], y = mix(y0, y1, between(x, x0, x1)), percent = x / 10;
      payDrawn.style.setProperty("--x", `${percent.toFixed(2)}%`);
      payCursor.style.left = `${percent.toFixed(2)}%`;
      payCursor.style.setProperty("--dot", `${y.toFixed(2)}%`);
      payCursor.style.opacity = percent > 0.3 && percent < 99.5 ? "1" : "0";
      text(payNet, dollars(Math.round((94 - y) / 80 * PAY_CLIMB_CENTS)));
      text(payNote, percent <= PAY_CLIMB_NOW ? "earned so far, after tax" : "by Sunday, if you work what's planned");
      for (const step of paySteps) step.classList.toggle("on", Number(step.dataset.at) <= percent + 0.2);
      const today = Math.min(6, Math.floor(percent / (100 / 7)));
      payDays.forEach((day, each) => day.classList.toggle("on", each === today));
    }
    p = passing(clashRule);
    if (p >= 0) {
      const starts = toQuarter(mix(17, 15, smooth(between(p, 0.4, 0.56)))), clashes = starts < 17;
      clash.style.left = `${(starts - 12) * 10}%`;
      clash.toggleAttribute("data-clash", clashes);
      clashSays.classList.toggle("on", clashes);
      text(clashTime, `${clockTime(starts)} to ${clockTime(starts + 4)}`);
    }
    p = passing(nightRule);
    if (p >= 0) {
      const hours = toQuarter(6 * smooth(between(p, 0.24, 0.56)));
      night.style.width = `${hours / 12 * 100}%`;
      night.style.visibility = hours < 0.2 ? "hidden" : "";
      (night.firstElementChild as HTMLElement).style.opacity = String(between(hours, 1.5, 2.5));
      text(nightBefore, duration(Math.min(2, hours)));
      text(nightAfter, duration(Math.max(0, hours - 2)));
    }
    p = passing(slipsRule);
    if (p >= 0) {
      const low = 1 - settle(between(p, 0.08, 0.46));
      slips.forEach((slip, index) => { slip.style.transform = shift3(0, low * (index ? 170 : 110)); });
    }
    const ending = end.getBoundingClientRect();
    if (ending.bottom > -50 && ending.top < at.vh + 50) {
      p = (at.vh - ending.top) / (at.vh + clamp(at.vh * 0.94, 496, 752));
      const parted = smooth(between(p, 0.2, 0.5)) * 101;
      curtainLeft.style.transform = `translate3d(${(-parted).toFixed(2)}%,0,0)`;
      curtainRight.style.transform = `translate3d(${parted.toFixed(2)}%,0,0)`;
      stand(settle(between(p, 0.14, 0.56)), mouseX, mouseY, time / 1000);
    }
  }

  /* ---- one frame ---- */
  let frame = 0, last = 0, lastY = -1, jump = true;
  function tick(time: number) {
    frame = requestAnimationFrame(tick);
    const seconds = Math.min(0.05, (time - last) / 1000) || 0.016;
    last = time;
    lenis.raf(time);
    const y = scrollY, still = isStill();
    // While a color or light and dark are crossing the page, only a scroll moves anything.
    if (still && y === lastY) return;
    lastY = y;
    if (!still) {
      clock += seconds;
      mouseX += (aimX - mouseX) * follow(0.0025, seconds);
      mouseY += (aimY - mouseY) * follow(0.0025, seconds);
    }
    const target = clamp((y - pinned.top) / at.vh, 0, pinned.span - 1);
    t = jump ? target : t + (target - t) * follow(0.0004, seconds);
    if (Math.abs(t - target) < 0.0004) t = target;
    jump = false;
    if (y < pinned.top + pinned.height) {
      if (!still) sink(time, seconds);
      const docked = smooth(between(t, 1.04, 1.4));
      driveOverview(time, docked);
      driveWeek(docked);
      glassIn(stage.querySelector(".glass"))?.aim(mix(at.small ? 0.6 : 0.74, mix(0.25, 0.8, between(t, 1.4, 2.9)), docked), mix(at.small ? 0.3 : 0.5, 0.35, docked));
    }
    driveSections(time);
  }

  /* ---- the color themes. A preview, as on the current landing: nothing is saved, and `LandingMotion` puts the saved one back on leaving ---- */
  const dots = all("[data-tone]", tones);
  let tone = Math.max(0, ACCENTS.findIndex(({ id }) => id === accentPreference.read()));
  const markTone = () => dots.forEach((dot, index) => { if (index === tone) dot.setAttribute("aria-current", "true"); else dot.removeAttribute("aria-current"); });
  function setTone(index: number) {
    const next = clamp(index, 0, ACCENTS.length - 1);
    if (next === tone) return;
    const way = next > tone ? "forward" : "back";
    tone = next;
    markTone();
    toneSaid.textContent = `${ACCENTS[next].label} theme`;
    const apply = () => { applyAccent(ACCENTS[next].id); sheen.classList.add("on"); };
    sheen.classList.remove("on");
    if (typeof document.startViewTransition !== "function") { apply(); sheen.classList.remove("on"); return; }
    page.dataset.themeSweep = page.dataset.siteSweep = way;
    const release = holdStill();
    const sweep = document.startViewTransition(apply);
    sweep.ready.catch(() => undefined);
    sweep.finished.catch(() => undefined).finally(() => {
      release();
      if (tone !== next) return;
      delete page.dataset.themeSweep;
      delete page.dataset.siteSweep;
      sheen.classList.remove("on");
    });
  }
  markTone();
  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => setTone(index), { signal });
    dot.addEventListener("keydown", (event) => {
      const next = dots[index + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] ?? 0)];
      if (next === dot || !next) return;
      event.preventDefault();
      next.focus();
      next.click();
    }, { signal });
  });
  // While a color crosses the page the browser gives clicks to the page itself, so a second pick is matched by its place.
  page.addEventListener("click", (event) => {
    if (event.target !== page || !isStill()) return;
    for (const dot of dots) {
      const { left, right, top, bottom } = dot.getBoundingClientRect();
      if (event.clientX > left && event.clientX < right && event.clientY > top && event.clientY < bottom) dot.click();
    }
  }, { signal });

  let hold: { x: number; at: number; moved: number } | null = null;
  swipe.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    hold = { x: event.clientX, at: performance.now(), moved: 0 };
    swipe.setPointerCapture(event.pointerId);
    swipe.classList.add("on");
  }, { signal });
  swipe.addEventListener("pointermove", (event) => { if (hold) hold.moved = event.clientX - hold.x; }, { signal });
  const drop = (event: PointerEvent) => {
    if (!hold) return;
    const { moved, at: from } = hold, speed = moved / Math.max(60, performance.now() - from);
    hold = null;
    swipe.classList.remove("on");
    if (event.type !== "pointercancel" && (Math.abs(moved) > 70 || (Math.abs(moved) > 18 && Math.abs(speed) > 0.45))) setTone(tone + (moved < 0 ? 1 : -1));
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) swipe.addEventListener(type, drop, { signal });
  // A sideways scroll on a trackpad, or a tilted wheel, does the same, one color for each push. While a color crosses
  // the page the browser gives the scroll to the page itself, so it is caught on the window: left to Lenis, the tail of
  // the push moved the page under the sweep, and every frame of it was drawn again.
  const pushed = sidewaysWheel();
  addEventListener("wheel", (event) => {
    if (swipe.classList.contains("off") || !(act.contains(event.target as Node) || (event.target === page && isStill()))) return;
    const turned = event.shiftKey && !event.deltaX;
    const { taken, step } = pushed({ dx: turned ? event.deltaY : event.deltaX, dy: turned ? 0 : event.deltaY, at: event.timeStamp, heard: performance.now(), busy: isStill() });
    if (!taken) return;
    event.preventDefault();
    event.stopPropagation();
    if (!step) return;
    // What is left of a scroll up or down would move the page under the sweep too.
    lenis.scrollTo(scrollY, { immediate: true, force: true });
    setTone(tone + step);
  }, { passive: false, capture: true, signal });

  /* ---- links to a place on this page glide there ---- */
  const placeOf = (id: string) => {
    if (id === "week") return pinned.top + at.vh * WEEK_AT;
    const section = document.getElementById(id);
    return section && section.getBoundingClientRect().top + scrollY - 88 + parseFloat(getComputedStyle(section).paddingTop);
  };
  root.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest("a");
    const href = link?.getAttribute("href");
    if (!link || !href || "leaves" in link.dataset || !(href === "/" || href.startsWith("#") || href.startsWith("/#"))) return;
    const id = href.split("#")[1], y = id ? placeOf(id) : 0;
    if (y === null) return;
    // Seen here before Next's own click handler, which leaves a prevented click alone.
    event.preventDefault();
    history.replaceState(null, "", id ? `#${id}` : location.pathname + location.search);
    glideTo(y);
  }, { capture: true, signal });

  /* ---- start, and keep up with the window ---- */
  const relayout = () => { layout(); engine.layout(); lenis.resize(); jump = true; };
  let width = innerWidth;
  addEventListener("resize", () => {
    // A phone's address bar changes the height while you scroll; laying out again then would make the page jump.
    if (small.matches && innerWidth === width) return;
    width = innerWidth;
    relayout();
  }, { signal });
  addEventListener("load", relayout, { signal });
  relayout();
  document.fonts?.ready.then(() => { if (!signal.aborted) relayout(); });
  root.dataset.engine = "on";
  frame = requestAnimationFrame(tick);

  return () => {
    ends.abort();
    cancelAnimationFrame(frame);
    lenis.destroy();
    twin.remove();
    // The engine has no teardown: with its lists empty, its scroll and resize handlers loop over nothing.
    engine.acts.length = engine.worlds.length = engine.clips.length = 0;
    const mounted = craft.instances.indexOf(engine);
    if (mounted >= 0) craft.instances.splice(mounted, 1);
    page.classList.remove("sc-ready");
    delete page.dataset.themeSweep;
    delete page.dataset.siteSweep;
    delete root.dataset.engine;
  };
}
