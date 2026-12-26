"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Clock3, Gauge, KeyRound, LayoutDashboard, Palette, ShieldCheck, UserRound, X, type LucideIcon } from "lucide-react";
import type { SETTINGS_SECTIONS, SettingsSectionId } from "@/components/settings/sections";
import { openingShown } from "@/components/settings/skeleton-mark";
import { confirmLeaving } from "@/components/settings/use-settings-form-dirty";
import { cn } from "@/lib/utils";
import { SETTINGS_HEADER_CLASS, SETTINGS_NAV_CLASS, SETTINGS_NAV_LIST_CLASS, SETTINGS_NAV_ROW_HEIGHT, SETTINGS_PANE_CLASS, SETTINGS_WINDOW_CLASS } from "@/components/settings/window-frame";

const ICONS: Record<SettingsSectionId, LucideIcon> = {
  profile: UserRound,
  week: Gauge,
  "break-periods": CalendarRange,
  "google-calendar": CalendarDays,
  "date-time": Clock3,
  dashboard: LayoutDashboard,
  appearance: Palette,
  password: KeyRound,
  account: ShieldCheck,
};

/** The width from which the menu and a section stand side by side. */
const WIDE = "(min-width: 64rem)";

/** Where the app shell records the last page that was not Settings, for Close. */
export const LAST_PAGE_KEY = "shiftsentry:last-page";

function subscribeToHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

const neverChanges = () => () => {};

/** The pane the hash names, if it is one of `paneIds` (space-separated). */
function paneFromHash(paneIds: string): SettingsSectionId | null {
  const hash = window.location.hash.slice(1);
  return hash && paneIds.split(" ").includes(hash) ? hash as SettingsSectionId : null;
}

/**
 * Writes the open pane into the address. The state argument is `null`, as in
 * saved-toast.tsx and sign-in-panel.tsx: Next's patched `replaceState` then
 * copies its own history state across and records the new URL in the router.
 * Passing `window.history.state` (which carries Next's `__NA` marker) made it
 * skip that step, so the router never learned the `#pane`, and the refresh
 * after each auto-save rewrote the address without it, closing the pane.
 */
function replaceSectionHash(id?: SettingsSectionId) {
  const url = new URL(window.location.href);
  url.hash = id ?? "";
  if (url.href === window.location.href) return;
  window.history.replaceState(null, "", url);
}

const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * The parts of a pane that arrive one after another: its heading, then each
 * group of controls (the children of the innermost single wrapper).
 */
function partsOf(pane: Element) {
  const [heading, ...rest] = pane.querySelector("section")?.children ?? [];
  let body: Element[] = rest;
  while (body.length === 1 && body[0].children.length && !body[0].matches("ul, fieldset")) body = [...body[0].children];
  return [heading, ...body].filter((part): part is HTMLElement => part instanceof HTMLElement && part.offsetHeight > 0);
}

/**
 * The animations here are made by hand (Web Animations), so they also run with
 * the computer's own animations turned off, and they end with nothing left on
 * the elements: a transform that stayed would trap the lists that open inside.
 */
function arrive(pane: Element, from: { x?: number; y?: number }) {
  partsOf(pane).forEach((part, index) => part.animate(
    [{ opacity: 0, transform: `translate(${from.x ?? 0}px, ${from.y ?? 0}px)` }, { opacity: 1, transform: "none" }],
    { duration: 520, delay: 80 + Math.min(index, 6) * 55, easing: EASE_OUT, fill: "backwards" },
  ));
}

type SettingsPane = (typeof SETTINGS_SECTIONS)[number] & { content: ReactNode };

/**
 * /settings as a window over the app: a sidebar beside the active pane on
 * desktop, and a section list that opens one pane at a time on smaller screens.
 * Sandeep asked for it after the long single page felt cluttered.
 *
 * It is a `<dialog>` rendered `open`, so the server HTML already shows it;
 * once hydrated it is reopened with `showModal()`, which puts it in the top
 * layer, makes the app behind it inert and traps focus. Escape (the dialog's
 * `cancel`), the Close button and a click on the dimmed backdrop all leave
 * without leaving a Settings entry in history: a step back when the page
 * behind is the app's, otherwise a replace with the last page that was not
 * Settings (`LAST_PAGE_KEY`, written by the app shell), or the dashboard.
 *
 * It opens with one short rise. After a click the loading skeleton plays it and
 * the window takes the skeleton's place, carrying on where it was if the page
 * came before the rise was over. A page straight from the server (a refresh) is
 * simply there.
 *
 * Panes are rendered on the server and only hidden here, so a half-filled form
 * keeps its values when you switch away and back. The open pane is component
 * state, seeded from the hash, so `/settings#google-calendar` still opens that
 * pane and a link that changes the hash later switches to it. Switching writes
 * the hash with `replaceState`, but the address is only a mirror: an auto-save
 * refreshes the page's data, and nothing in that refresh can close the pane.
 * Only Back (phones) or picking another pane changes it. The server can open a
 * pane after a return from Google even when the URL has no fragment.
 */
export function SettingsDialog({ panes, initial }: { panes: SettingsPane[]; initial: SettingsSectionId | null }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const paneRefs = useRef(new Map<SettingsSectionId, HTMLDivElement>());
  const navRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  // The pane you opened, once known. `undefined` means nothing has picked one
  // yet, so the hash (a deep link) or the server's pick decides.
  const [chosen, setChosen] = useState<SettingsSectionId | null | undefined>(undefined);
  const paneIds = panes.map((pane) => pane.id).join(" ");
  const hashPane = useSyncExternalStore(subscribeToHash, () => paneFromHash(paneIds), () => null);
  // Adopt a deep-linked pane as soon as hydration reads it, so a later refresh
  // that rewrites the address can't take it away.
  if (chosen === undefined && hashPane) setChosen(hashPane);
  // A new `initial` from the server (back from Google) opens its pane again.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (seenInitial !== initial) {
    setSeenInitial(initial);
    if (initial) setChosen(initial);
  }
  const section = chosen !== undefined ? chosen : hashPane ?? initial;
  const active = section ?? "profile";
  // The pane on its way out, drawn over the new one until it is gone (lg).
  const [leaving, setLeaving] = useState<SettingsSectionId | null>(null);
  // What was open before the last move someone made; null when the pane was
  // picked by the address or the server, which moves nothing.
  const movedFrom = useRef<{ section: SettingsSectionId | null; active: SettingsSectionId } | null>(null);
  const shown = useRef({ section, active });
  useLayoutEffect(() => { shown.current = { section, active }; });
  const show = useCallback((next: SettingsSectionId | null) => {
    if (next === shown.current.section) return;
    movedFrom.current = shown.current;
    setLeaving(next && next !== shown.current.active && window.matchMedia(WIDE).matches ? shown.current.active : null);
    setChosen(next);
  }, []);

  useEffect(() => {
    // Something else changed the hash while Settings is open (an in-app link
    // to /settings#break-periods): follow it. An empty hash never closes the
    // pane; Back is the only way out of one.
    function follow() {
      const next = paneFromHash(paneIds);
      if (next) show(next);
    }
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [paneIds, show]);

  const close = useCallback(() => {
    if (!confirmLeaving()) return;
    // Came here from a page of the app: step back, so Back afterwards does not
    // reopen Settings. Otherwise (a fresh load, a link from outside, back from
    // Google) replace this entry with the last app page, again leaving no
    // Settings entry behind. The Navigation API tells us what is behind us;
    // without it, replace.
    const navigation = (window as Window & { navigation?: { currentEntry?: { index: number }; entries?: () => { url: string | null }[] } }).navigation;
    const index = navigation?.currentEntry?.index ?? -1;
    const previous = index > 0 ? navigation?.entries?.()[index - 1]?.url : null;
    if (previous) {
      const url = new URL(previous);
      if (url.origin === window.location.origin && !url.pathname.startsWith("/settings")) { router.back(); return; }
    }
    let target = "/";
    try { target = window.sessionStorage.getItem(LAST_PAGE_KEY) ?? "/"; } catch { /* storage blocked: the dashboard */ }
    router.replace(target.startsWith("/") && !target.startsWith("//") ? target : "/");
  }, [router]);

  const fromServer = !useSyncExternalStore(neverChanges, () => true, () => false);
  const opened = useRef(false);
  useLayoutEffect(() => {
    // The first run decides; a page from the server hydrates with `fromServer` true.
    if (opened.current) return;
    opened.current = true;
    if (fromServer) return;
    const shown = openingShown();
    const open = (part: string, from: Keyframe, duration: number, easing: string) => {
      if (shown >= duration) return;
      const animation = dialogRef.current?.querySelector(part)?.animate([from, { opacity: 1, transform: "none" }], { duration, easing });
      if (animation) animation.currentTime = shown;
    };
    open(".settings-backdrop", { opacity: 0, transform: "none" }, 180, "ease-out");
    open(".settings-window", { opacity: 0, transform: "translateY(10px) scale(0.985)" }, 260, EASE_OUT);
  }, [fromServer]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.matches(":modal")) {
      dialog.close();
      dialog.showModal();
      // It would start on Close, with a ring round it. The heading says where you are.
      titleRef.current?.focus({ preventScroll: true });
    }
  }, []);

  useLayoutEffect(() => {
    const pane = paneRefs.current.get(active);
    pane?.scrollTo({ top: 0 });
    const from = movedFrom.current;
    movedFrom.current = null;
    if (!from || !pane) return;
    // Back on a section that was still leaving.
    pane.getAnimations().forEach((animation) => animation.cancel());
    if (!window.matchMedia(WIDE).matches) {
      // One screen at a time: a section comes in from the right, the list from the left.
      if (section) arrive(pane, { x: 36 });
      else navRef.current?.animate([{ opacity: 0, transform: "translateX(-28px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: EASE_OUT });
      return;
    }
    if (from.active === active) return;
    // Further down the menu comes from below, and the other way round.
    const order = paneIds.split(" ");
    const way = order.indexOf(active) > order.indexOf(from.active) ? 1 : -1;
    arrive(pane, { y: 56 * way });
    const old = paneRefs.current.get(from.active);
    old?.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${-44 * way}px)` }], { duration: 170, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" })
      .finished.then((animation) => { setLeaving((id) => (id === from.active ? null : id)); requestAnimationFrame(() => animation.cancel()); }, () => {});
    // The menu's highlight belongs to the open section's row; it sets off from the row it was on.
    const row = (id: string) => navRef.current?.querySelector<HTMLElement>(`a[href="#${id}"]`);
    const distance = (row(from.active)?.getBoundingClientRect().top ?? 0) - (row(active)?.getBoundingClientRect().top ?? 0);
    row(active)?.querySelector("[data-highlight]")?.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], { duration: 420, easing: EASE_OUT });
  }, [section, active, paneIds]);

  function choose(event: MouseEvent<HTMLAnchorElement>, id: SettingsSectionId) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(id);
    if (id === section) paneRefs.current.get(id)?.scrollTo({ top: 0 });
    replaceSectionHash(id);
    requestAnimationFrame(() => {
      if (backRef.current?.offsetWidth) document.getElementById(id)?.focus({ preventScroll: true });
    });
  }

  function showSections() {
    show(null);
    replaceSectionHash();
    requestAnimationFrame(() => {
      navRef.current?.querySelector<HTMLAnchorElement>(`a[href="#${section}"]`)?.focus();
    });
  }

  return <dialog
    ref={dialogRef}
    open
    aria-labelledby="settings-title"
    onCancel={(event) => { event.preventDefault(); close(); }}
    className="settings-dialog fixed inset-0 z-[60] m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-[var(--foreground)] lg:open:flex lg:open:items-center lg:open:justify-center"
  >
    <div className="settings-backdrop absolute inset-0" onClick={close} aria-hidden="true" />
    <div className={SETTINGS_WINDOW_CLASS}>
      <header className={SETTINGS_HEADER_CLASS}>
        <h1 ref={titleRef} id="settings-title" tabIndex={-1} className={cn("font-display outline-none text-2xl font-semibold lg:text-lg", section && "max-lg:sr-only")}>Settings</h1>
        {section && <button ref={backRef} type="button" onClick={showSections} aria-label="Back to Settings" className="press -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[var(--primary)] hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] lg:hidden">
          <ChevronLeft className="size-5" aria-hidden="true" />
          Settings
        </button>}
        <button type="button" onClick={close} aria-label="Close settings" className="press grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] lg:size-10">
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav ref={navRef} aria-label="Settings sections" className={cn(SETTINGS_NAV_CLASS, section && "max-lg:hidden")}>
          <ul className={SETTINGS_NAV_LIST_CLASS}>
            {panes.map((pane, index) => {
              const Icon = ICONS[pane.id];
              const current = pane.id === active;
              return <Fragment key={pane.id}>
                {index > 0 && panes[index - 1].group !== pane.group && <li aria-hidden="true" className="mx-3 my-2 hidden h-px bg-[var(--border)] lg:block" />}
                <li className={cn(index > 0 && "max-lg:border-t")}>
                  <a
                    href={`#${pane.id}`}
                    onClick={(event) => choose(event, pane.id)}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      SETTINGS_NAV_ROW_HEIGHT,
                      "press relative flex items-center gap-3 px-3.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary)] max-lg:hover:bg-[var(--surface-subtle)] lg:min-h-10 lg:rounded-xl lg:px-3 lg:py-0",
                      current ? "lg:font-semibold" : "lg:font-medium lg:text-[var(--muted-foreground)] lg:hover:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] lg:hover:text-[var(--foreground)]",
                    )}
                  >
                    {current && <span data-highlight aria-hidden="true" className="absolute inset-0 hidden rounded-xl bg-[var(--card)] shadow-[0_0_0_1px_var(--border)] lg:block" />}
                    <Icon className={cn("relative z-[1] size-5 shrink-0 max-lg:text-[var(--muted-foreground)] lg:size-[1.05rem]", current && "lg:text-[var(--primary)]")} aria-hidden="true" />
                    <span className="relative z-[1] min-w-0 flex-1">
                      <span className="block max-lg:text-[0.9375rem] max-lg:font-semibold">{pane.label}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-[var(--muted-foreground)] lg:hidden">{pane.summary}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-[var(--muted-foreground)] lg:hidden" aria-hidden="true" />
                  </a>
                </li>
              </Fragment>;
            })}
          </ul>
        </nav>
        {/* Each section has the whole space to itself and scrolls only if it must. */}
        <div className={cn("relative min-h-0 min-w-0 flex-1", !section && "max-lg:hidden")}>
          {panes.map((pane) => <div
            key={pane.id}
            ref={(element) => { if (element) paneRefs.current.set(pane.id, element); else paneRefs.current.delete(pane.id); }}
            hidden={pane.id !== active && pane.id !== leaving}
            inert={pane.id !== active}
            className={cn("absolute inset-0 overflow-y-auto overscroll-contain px-5 pt-6 pb-8 sm:px-8 lg:py-6", pane.id !== active && "pointer-events-none")}
          >
            <div className={SETTINGS_PANE_CLASS}>
              {pane.content}
            </div>
          </div>)}
        </div>
      </div>
    </div>
  </dialog>;
}
