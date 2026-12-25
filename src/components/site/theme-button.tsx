"use client";

import type { MouseEvent } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import { holdStill } from "./glass";

/**
 * Light or dark, the same stored choice the app's own toggle writes. The new
 * look opens as a circle from the button. Which icon shows is CSS, off the
 * `dark` class, so it is right on the first paint.
 */
export function ThemeButton({ className }: { className?: string }) {
  const { setTheme } = useTheme();

  function turn(event: MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const apply = () => setTheme(root.classList.contains("dark") ? "light" : "dark");
    if (typeof document.startViewTransition !== "function") return apply();
    const box = event.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.dataset.siteTurn = "";
    const release = holdStill();
    const transition = document.startViewTransition(apply);
    transition.ready.then(() => root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
      { duration: 650, easing: "cubic-bezier(.16,1,.3,1)", pseudoElement: "::view-transition-new(root)" },
    )).catch(() => undefined);
    transition.finished.catch(() => undefined).finally(() => { release(); delete root.dataset.siteTurn; });
  }

  return <button type="button" onClick={turn} className={cn("icon-btn", className)} aria-label="Switch between light and dark">
    <Sun aria-hidden="true" className="i-sun" /><Moon aria-hidden="true" className="i-moon" />
  </button>;
}
