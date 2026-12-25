"use client";

import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";

/**
 * Words rise in as they scroll into view: the direct children of this element,
 * one after another (`gap` ms apart). The distance, timing and curve are
 * ScrollCraft's reveals, as on the current landing.
 *
 * The server's HTML is plain, visible text. After hydration only what still
 * waits below the window is hidden, so nothing on screen ever blinks out, and
 * without JavaScript nothing is hidden at all. Once risen, the children are
 * ordinary elements again.
 */
export function Reveal({ as: Tag = "div", className, gap = 90, children }: { as?: ElementType; className?: string; gap?: number; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || element.getBoundingClientRect().top < window.innerHeight) return;
    const kids = Array.from(element.children) as HTMLElement[];
    let timer: number | undefined;
    kids.forEach((kid, index) => kid.style.setProperty("--rise-n", String(index)));
    const rest = () => {
      delete element.dataset.rise;
      for (const kid of kids) kid.style.removeProperty("--rise-n");
    };
    element.dataset.rise = "wait";
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      element.dataset.rise = "in";
      timer = window.setTimeout(rest, 950 + kids.length * gap);
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.01 });
    seen.observe(element);
    return () => { seen.disconnect(); window.clearTimeout(timer); rest(); };
  }, [gap]);

  return <Tag ref={ref} className={className} style={gap === 90 ? undefined : { "--rise-gap": `${gap}ms` } as CSSProperties}>{children}</Tag>;
}
