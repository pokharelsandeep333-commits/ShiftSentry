"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { textOn } from "@/components/calendar/item-style";
import { DotStage, mix } from "@/components/year/dots";
import type { Palette } from "@/components/year/shapes";
import { storySlides, type Slide } from "@/components/year/story-slides";
import styles from "@/components/year/year-story.module.css";
import { useDisplay } from "@/components/display-provider";
import type { YearStory } from "@/lib/year-story";

/** Held longer than this, a press is a pause and not a step. */
const HOLD_MS = 220;

/** Any color the page's tokens come to, as a number. */
function readColor(value: string, fallback = "#000000") {
  const paint = document.createElement("canvas").getContext("2d")!;
  paint.fillStyle = fallback;
  paint.fillStyle = value.trim();
  return parseInt(String(paint.fillStyle).slice(1), 16) || 0;
}

function readPalette(story: YearStory): Palette {
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string) => readColor(tokens.getPropertyValue(name));
  return {
    ink: token("--foreground"), accent: token("--primary"), onAccent: token("--primary-foreground"), success: token("--success"),
    faint: mix(token("--background"), token("--muted-foreground"), 0.34),
    jobs: story.jobs.map((job) => readColor(job.color)),
  };
}

/** `ground` and `ink` of a slide, as CSS. */
function colorsOf(slide: Slide, story: YearStory) {
  if (slide.ground === "accent") return { ground: "var(--primary)", ink: "var(--primary-foreground)" };
  if (slide.ground === "job") return { ground: story.jobs[0].color, ink: textOn(story.jobs[0].color) };
  return { ground: "var(--background)", ink: "var(--foreground)" };
}

/**
 * The year story: full screen, one figure at a time, moving on by itself. A tap
 * on the right or left, the arrow keys and the buttons step; holding, Space and
 * the pause button stop it. It plays whatever the device's animation setting,
 * like the rest of the app's motion.
 *
 * The clock of a slide is the CSS animation of its bar at the top: pausing
 * pauses that, and its end is what opens the next slide.
 */
export function YearStoryPlayer({ story, name, timeZone, close }: { story: YearStory; name: string | null; timeZone: string; close: string }) {
  const display = useDisplay();
  const router = useRouter();
  const [{ index, before }, setPlace] = useState({ index: 0, before: 0 });
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [away, setAway] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLElement>(null);
  const stage = useRef<DotStage | null>(null);
  const press = useRef<{ timer: number; held: boolean } | null>(null);

  const step = useCallback((to: (index: number) => number) => setPlace((place) => {
    const next = to(place.index);
    return next === place.index ? place : { index: next, before: place.index };
  }), []);
  const replay = useCallback(() => { setPaused(false); step(() => 0); }, [step]);
  const { weekStartsOn } = display;
  const slides = useMemo(() => storySlides({ story, display, timeZone, weekStartsOn, name, onReplay: replay, close }), [story, display, timeZone, weekStartsOn, name, replay, close]);
  const last = slides.length - 1;
  const forward = useCallback(() => step((at) => Math.min(last, at + 1)), [step, last]);
  const back = useCallback(() => step((at) => Math.max(0, at - 1)), [step]);

  const slide = slides[index];
  const colors = colorsOf(slide, story);
  const under = colorsOf(slides[before], story);
  const stopped = paused || held || away;

  useLayoutEffect(() => {
    const screen = root.current!;
    const dots = stage.current ??= new DotStage(canvas.current!);
    const draw = (still: boolean) => {
      const { width, height } = screen.getBoundingClientRect();
      dots.resize(width, height);
      const boxOf = (part: string) => {
        const { x, y, width, height } = screen.querySelector(part)?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0, height: 0 };
        return { x, y, width, height };
      };
      const box = boxOf("[data-figure]");
      const palette = readPalette(story);
      const ink = slide.ground === "plain" ? palette.ink : slide.ground === "accent" ? palette.onAccent : readColor(textOn(story.jobs[0].color));
      dots.show(slide.shape({ stage: { width, height }, box, words: boxOf("[data-words]"), story, palette }, ink), ink, still);
    };
    // A dot-written year needs its letters: until they are here, the last slide would draw them in another face.
    let live = true;
    draw(false);
    if (slide.id === "end" && !document.fonts.check('700 100px "Outfit Variable"')) void document.fonts.load('700 100px "Outfit Variable"').then(() => { if (live) draw(true); });
    let size = `${screen.clientWidth}x${screen.clientHeight}`;
    const watch = new ResizeObserver(() => {
      const next = `${screen.clientWidth}x${screen.clientHeight}`;
      if (next === size) return;
      size = next;
      draw(true);
    });
    watch.observe(screen);
    return () => { live = false; watch.disconnect(); };
  }, [slide, story]);

  useEffect(() => {
    void document.fonts.load('700 100px "Outfit Variable"');
    return () => { stage.current?.stop(); stage.current = null; };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const onControl = event.target instanceof Element && event.target.closest("a, button");
      if (event.key === "ArrowRight") forward();
      else if (event.key === "ArrowLeft") back();
      else if (event.key === " " && !onControl) { event.preventDefault(); setPaused((value) => !value); }
      else if (event.key === "Escape") router.push(close);
    };
    const onVisibility = () => setAway(document.hidden);
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onVisibility); };
  }, [forward, back, router, close]);

  const onControl = (event: PointerEvent) => event.target instanceof Element && event.target.closest("a, button") !== null;
  function down(event: PointerEvent) {
    if (onControl(event) || event.button !== 0) return;
    const held = { timer: 0, held: false };
    held.timer = window.setTimeout(() => { held.held = true; setHeld(true); }, HOLD_MS);
    press.current = held;
  }
  function letGo(event: PointerEvent, counts: boolean) {
    const was = press.current;
    if (!was) return;
    press.current = null;
    window.clearTimeout(was.timer);
    setHeld(false);
    if (!counts || was.held || onControl(event)) return;
    if (event.clientX < window.innerWidth * 0.3) back(); else forward();
  }

  return <main
    ref={root} data-one-screen aria-label={`Your ${story.year} in shifts`} aria-roledescription="story"
    className={styles.screen} data-slide={slide.id} data-stopped={stopped || undefined} data-ground={slide.ground}
    style={{ "--ground": colors.ground, "--under": under.ground, "--ink": colors.ink } as CSSProperties}
    onPointerDown={down} onPointerUp={(event) => letGo(event, true)} onPointerCancel={(event) => letGo(event, false)} onPointerLeave={(event) => letGo(event, false)}
  >
    {colors.ground !== under.ground && <div key={index} className={styles.flood} aria-hidden="true" />}
    <canvas ref={canvas} aria-hidden="true" className={styles.dots} />

    <div className={styles.top}>
      <div className={styles.bars} aria-hidden="true">{slides.map(({ id, seconds }, at) => <span key={id} data-done={at < index || (at === index && seconds === 0) || undefined}>
        {at === index && seconds > 0 && <i key={index} style={{ animationDuration: `${seconds}s` }} onAnimationEnd={forward} />}
      </span>)}</div>
      <div className={styles.controls}>
        <p aria-live="off"><span className="sr-only">Part </span>{index + 1} of {slides.length}</p>
        <button type="button" onClick={back} disabled={index === 0} aria-label="Back"><ChevronLeft aria-hidden="true" /></button>
        <button type="button" onClick={() => setPaused((value) => !value)} disabled={index === last} aria-label={paused ? "Play" : "Pause"}>{paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}</button>
        <button type="button" onClick={forward} disabled={index === last} aria-label="Next"><ChevronRight aria-hidden="true" /></button>
        <Link href={close} aria-label="Close"><X aria-hidden="true" /></Link>
      </div>
    </div>

    <section key={slide.id} className={styles.slide} data-wide={slide.wide || undefined} aria-live={stopped || index === last ? "polite" : "off"}>
      <div data-words className={styles.text}>{slide.content}</div>
      {!slide.wide && <div data-figure className={styles.picture} aria-hidden="true" />}
    </section>
  </main>;
}
