"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type SyntheticEvent } from "react";
import { Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DotStage } from "@/components/year/dots";
import { readPalette } from "@/components/year/palette";
import { adrift, numerals, scattered } from "@/components/year/shapes";
import { yearMet } from "@/components/year/year-met";
import styles from "@/components/year/year-notice.module.css";
import { cn } from "@/lib/utils";
import type { YearDots } from "@/lib/year-story";
import { storyHref } from "@/lib/year-story-link";

/** When the card is up (`rise` in the CSS), and when the dots set off for it. */
const CARD_MS = 780;
const GATHER_MS = 1800;
/** The dots are in place. A press beside the card before that was meant for the page. */
const SETTLED_MS = 3300;
const FLOOD_MS = 640;
const CLOSE_MS = 240;

type Phase = "opening" | "leaving" | "closing";

/**
 * "Your 2026 is complete": the page dims, the year's hours drift in at three
 * depths, a card rises among them and they land on it as the year's number.
 * Play my story opens the accent from the middle, the dots fly apart into the
 * places they have on the story's first part, and the story takes them over.
 * It plays whatever the device's animation setting, like the story.
 */
export function YearNoticeWindow({ story, onClosed }: { story: YearDots; onClosed: () => void }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("opening");
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<DotStage | null>(null);
  const opened = useRef(0);
  const title = useId();
  const { year } = story;
  const href = storyHref(year);

  useLayoutEffect(() => {
    const screen = dialog.current!;
    if (!screen.open) screen.showModal();
    opened.current = performance.now();
    const dots = stage.current = new DotStage(canvas.current!);
    const palette = readPalette(story);
    const size = () => ({ width: screen.clientWidth, height: screen.clientHeight });
    // By offset, not by rectangle: the card is still on its way up.
    const place = () => {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = card.current!;
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = figure.current!;
      return { card: { x, y, width, height }, box: { x: x + offsetLeft, y: y + offsetTop, width: offsetWidth, height: offsetHeight } };
    };
    const gather = (still: boolean) => {
      const { card, box } = place();
      dots.show({ ...numerals({ box, story, palette }), card }, palette.ink, still);
    };
    dots.resize(size().width, size().height);
    dots.show({ ...adrift({ stage: size(), story, palette }), card: { ...place().card, after: CARD_MS } }, palette.ink);
    let live = true;
    let gathered = false;
    // The number is drawn from the display font, so it has to be here first.
    const font = document.fonts.load('700 100px "Outfit Variable"').catch(() => {});
    const timer = window.setTimeout(() => void font.then(() => {
      if (!live || gathered) return;
      gathered = true;
      gather(false);
    }), GATHER_MS);
    let last = `${size().width}x${size().height}`;
    const watch = new ResizeObserver(() => {
      const next = `${size().width}x${size().height}`;
      if (next === last) return;
      last = next;
      gathered = true;
      dots.resize(size().width, size().height);
      gather(true);
    });
    watch.observe(screen);
    return () => { live = false; window.clearTimeout(timer); watch.disconnect(); dots.stop(); };
  }, [story]);

  useEffect(() => {
    if (phase !== "leaving" && phase !== "closing") return;
    const timer = window.setTimeout(() => {
      if (phase === "leaving") { stage.current?.handOver(); router.push(href); } else dialog.current?.close();
    }, phase === "leaving" ? FLOOD_MS : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [phase, router, href]);

  const later = useCallback(() => {
    if (phase !== "opening") return;
    yearMet(year);
    setPhase("closing");
  }, [phase, year]);

  function play(event: MouseEvent) {
    // A new tab or window opens the story on its own, and leaves this one be.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (phase !== "opening") return;
    setPhase("leaving");
    const { clientWidth: width, clientHeight: height } = dialog.current!;
    const palette = readPalette(story);
    const nowhere = { x: -99, y: -99, width: 0, height: 0 };
    stage.current?.show(scattered({ stage: { width, height }, box: nowhere, words: nowhere, story, palette }), palette.ink);
  }

  return <dialog
    ref={dialog} aria-labelledby={title} data-year-notice={year} data-phase={phase} className={styles.notice}
    onCancel={(event: SyntheticEvent) => { event.preventDefault(); later(); }}
    // The browser can close it past `cancel`, on a second Escape.
    onClose={() => { if (phase === "opening") yearMet(year); onClosed(); }}
    onClick={(event) => { if (event.target === dialog.current && performance.now() - opened.current > SETTLED_MS) later(); }}
    onPointerMove={(event: PointerEvent) => { if (event.pointerType === "mouse") stage.current?.look(event.clientX / window.innerWidth * 2 - 1, event.clientY / window.innerHeight * 2 - 1); }}
  >
    {/* The focus starts on the card, so a key meant for the page presses neither button. */}
    <div ref={card} tabIndex={-1} autoFocus className={styles.card}>
      <div ref={figure} className={styles.figure} aria-hidden="true" />
      <h2 id={title} className="font-display">Your {year} is complete</h2>
      <p>Every dot is {story.dotHours === 1 ? "an hour" : `${story.dotHours} hours`} of your work. See where they all went.</p>
      <div className={styles.choices}>
        <Link href={href} prefetch onClick={play} className={cn(buttonVariants({ size: "lg" }), styles.play)}><Play aria-hidden="true" className="size-4 fill-current" />Play my story</Link>
        <Button size="lg" variant="ghost" onClick={later}>Later</Button>
      </div>
      <p className={styles.note}>It stays on your Overview until January 31.</p>
    </div>
    <div className={styles.flood} aria-hidden="true" />
    <canvas ref={canvas} aria-hidden="true" className={styles.dots} />
  </dialog>;
}
