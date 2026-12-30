import { mix } from "@/components/year/dots";
import type { Palette } from "@/components/year/shapes";
import type { YearDots } from "@/lib/year-story";

/** Any color the page's tokens come to, as a number. */
export function readColor(value: string, fallback = "#000000") {
  const paint = document.createElement("canvas").getContext("2d")!;
  paint.fillStyle = fallback;
  paint.fillStyle = value.trim();
  return parseInt(String(paint.fillStyle).slice(1), 16) || 0;
}

export function readPalette(story: YearDots): Palette {
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string) => readColor(tokens.getPropertyValue(name));
  return {
    ink: token("--foreground"), accent: token("--primary"), onAccent: token("--primary-foreground"), success: token("--success"),
    faint: mix(token("--background"), token("--muted-foreground"), 0.34),
    jobs: story.jobs.map((job) => readColor(job.color)),
  };
}
