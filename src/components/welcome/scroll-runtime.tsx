"use client";

import { useEffect } from "react";

/**
 * Starts ScrollCraft on the landing, which adds scroll and pointer motion on
 * top of the page's own CSS motion without changing its layout:
 * - the hero is a flow act: the 3D art drifts up a little faster than the
 *   page and the copy a little slower as it scrolls away, and the copy fades
 *   out as it leaves; the side of the art under a mouse sinks back (the
 *   buttons have no magnet: it pulled one into the other);
 * - the dashboard shot is a flow act too: its tilt-up is driven by the act's
 *   progress (`--sc-p`), so it plays in every browser, not only those with
 *   CSS scroll timelines, and it tilts gently under a mouse the same way;
 * - inside each panel below, the content rises in as it enters: the heading
 *   first, then the steps, rule cards or questions one after another. The
 *   panels themselves stay put: fading a whole panel costs a repaint of a
 *   screen-sized layer, and measured scrolling dropped frames when they did.
 * The attributes (`data-sc-*`) are in the landing's markup; the styles are the
 * ScrollCraft block in globals.css, all keyed on `data-engine` on the page.
 *
 * The engine (`src/vendor/scrollcraft`, vendored, MIT) has two local changes:
 * it ignores `prefers-reduced-motion`, like the rest of the app, and its tilt
 * starts at the first real mouse movement instead of asking a media query,
 * which some laptops with a touch screen answer as if they had no mouse. It is
 * a plain script that sets `window.ScrollCraft`, imported here, after hydration,
 * so it rides the page's own nonce'd bundle under the strict CSP instead of
 * needing a script tag. Its own stylesheet is not used: it restyles the whole
 * document, and the few rules this page needs are scoped in globals.css.
 *
 * This renders inside the landing's lower `<Suspense>` boundary, so its effect
 * runs once that content has hydrated: the engine only adds classes and inline
 * styles to elements React has already hydrated and never re-renders. The
 * footer has a boundary of its own, so it has no reveal.
 *
 * Until the engine mounts, and with no JavaScript, nothing is hidden and the
 * page is exactly the plain landing.
 *
 * The engine has no teardown. On unmount its act lists are emptied (its scroll
 * and resize handlers then loop over nothing) and the class it puts on
 * `<html>` is removed. Once a mouse has moved, its pointer loop keeps running
 * for the life of the tab.
 */
type EngineApi = { layout: () => void; acts: unknown[]; worlds: unknown[]; clips: unknown[] };
type Engine = { mount: (root: Element) => EngineApi; instances: EngineApi[] };

declare global {
  interface Window { ScrollCraft?: Engine }
}

export function ScrollRuntime() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".welcome-page");
    if (!root) return;
    let cancelled = false;
    let api: EngineApi | null = null;
    const relayout = () => api?.layout();

    import("@/vendor/scrollcraft/scrollcraft.js").then(() => {
      const engine = window.ScrollCraft;
      if (cancelled || !engine) return;
      // Anything already on screen, or scrolled past (a reload partway down, a
      // link to #week), is marked shown before the hiding styles apply, so it
      // never blinks out and fades back in.
      for (const el of root.querySelectorAll<HTMLElement>("[data-sc-in]")) {
        if (el.getBoundingClientRect().top >= innerHeight) continue;
        el.classList.add("sc-in");
        if (el.hasAttribute("data-sc-stagger")) for (const kid of el.children) kid.classList.add("sc-in");
      }
      root.dataset.engine = "on";
      api = engine.mount(root);
      // An opened question changes the height of everything below it, and late
      // images or fonts can move the acts.
      root.addEventListener("toggle", relayout, true);
      addEventListener("load", relayout);
    }).catch(() => {
      // The engine failed to load: the plain page stays, fully readable.
    });

    return () => {
      cancelled = true;
      root.removeEventListener("toggle", relayout, true);
      removeEventListener("load", relayout);
      if (api) {
        api.acts.length = 0;
        api.worlds.length = 0;
        api.clips.length = 0;
        const list = window.ScrollCraft?.instances;
        if (list) list.splice(list.indexOf(api), 1);
      }
      delete root.dataset.engine;
      document.documentElement.classList.remove("sc-ready");
    };
  }, []);

  return null;
}
