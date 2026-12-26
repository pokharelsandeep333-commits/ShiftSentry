"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { clamp, follow, pressSpring } from "../ease";
import { glassIn } from "../glass";
import { openDial } from "./watch-dial";

/**
 * The middle of the new sign-in page: the glass circle with its watch dial, and
 * the box over it. The box leans a little towards the mouse and gives under a
 * press, the circle drifts behind it, and the light in the glass moves to the
 * field being filled in. All of it is decoration on top of an ordinary form.
 */
export function SignInStage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = stage.current;
    const box = root?.querySelector<HTMLElement>(".sign-in-box");
    const disc = root?.querySelector<HTMLElement>(".hero-disc");
    if (!root || !box || !disc) return;
    const ends = new AbortController();
    const { signal } = ends;
    const dial = openDial(disc.parentElement!, disc, box);
    const glass = glassIn(root.parentElement!.querySelector(".glass"));

    let mouseX = 0, mouseY = 0, aimX = 0, aimY = 0;
    let leanX = 0, leanY = 0, toX = 0, toY = 0;
    let lightX = 0.5, lightY = 0.5;
    const press = pressSpring();
    let pressed = false, pressedUntil = 0;

    // Real mouse movement only: some laptops with a touch screen say they have no mouse.
    addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      aimX = event.clientX / innerWidth - 0.5;
      aimY = event.clientY / innerHeight - 0.5;
    }, { passive: true, signal });
    // It leans only while the mouse is over it, so it stands straight the rest of the time.
    box.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const { left, top, width, height } = box.getBoundingClientRect();
      toX = clamp((event.clientX - left - width / 2) / (width / 2), -1, 1);
      toY = clamp((event.clientY - top - height / 2) / (height / 2), -1, 1);
    }, { passive: true, signal });
    box.addEventListener("pointerleave", () => { toX = toY = 0; }, { signal });
    root.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch" || event.button || (event.target as Element).closest("a, button, input, label")) return;
      pressed = true;
      pressedUntil = performance.now() + 150;
    }, { signal });
    for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, () => { pressed = false; }, { signal });

    let frame = 0, last = 0;
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const seconds = Math.min(0.05, (now - last) / 1000) || 0.016;
      last = now;
      mouseX += (aimX - mouseX) * follow(0.0025, seconds);
      mouseY += (aimY - mouseY) * follow(0.0025, seconds);
      const share = follow(0.02, seconds), field = document.activeElement?.id;
      const email = field === "email", password = field === "password";
      lightX += ((email ? 0.4 : password ? 0.6 : 0.5) - lightX) * share;
      lightY += ((email ? 0.66 : 0.5) - lightY) * share;
      glass?.aim(lightX + mouseX * 0.22, lightY - mouseY * 0.18);

      // Never while someone is typing in it.
      const leans = email || password ? 0 : 1;
      leanX += (toX * leans - leanX) * share;
      leanY += (toY * leans - leanY) * share;
      const depth = press.step(pressed || now < pressedUntil, seconds);
      const flat = Math.abs(leanX) + Math.abs(leanY) < 0.006 && Math.abs(depth) < 0.004;
      box!.style.transform = flat ? "" : `perspective(1200px) translateZ(${(-34 * depth).toFixed(2)}px) rotateX(${(-leanY * 3).toFixed(3)}deg) rotateY(${(leanX * 3).toFixed(3)}deg)`;
      const drift = `translate3d(${(-mouseX * 18).toFixed(2)}px,${(-mouseY * 12).toFixed(2)}px,0)`;
      disc!.style.transform = drift;
      if (!dial) return;
      dial.canvas.style.transform = drift;
      dial.draw(now, seconds, mouseX, mouseY);
    }
    frame = requestAnimationFrame(tick);
    addEventListener("resize", () => dial?.fit(), { signal });
    return () => {
      ends.abort();
      cancelAnimationFrame(frame);
      dial?.close();
    };
  }, []);

  return <main ref={stage} className="relative flex flex-1 items-center justify-center px-4 py-6 sm:py-8 short:sm:py-4">
    <div aria-hidden="true" className="site-lens pointer-events-none absolute left-1/2 top-1/2 hidden aspect-square -translate-x-1/2 -translate-y-1/2 sm:block">
      <div className="hero-disc absolute inset-0 rounded-full" />
    </div>
    <div className="sign-in-box welcome-tint relative w-full max-w-[27rem] rounded-[1.75rem] p-6 sm:p-8">{children}</div>
  </main>;
}
