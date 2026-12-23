"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Clock3, KeyRound, LayoutDashboard, Palette, ShieldCheck, X, type LucideIcon } from "lucide-react";
import type { SETTINGS_SECTIONS, SettingsSectionId } from "@/components/settings/sections";
import { confirmLeaving } from "@/components/settings/use-settings-form-dirty";
import { cn } from "@/lib/utils";
import { SETTINGS_HEADER_CLASS, SETTINGS_NAV_CLASS, SETTINGS_NAV_LIST_CLASS, SETTINGS_NAV_ROW_HEIGHT, SETTINGS_PANE_CLASS, SETTINGS_WINDOW_CLASS } from "@/components/settings/window-frame";

const ICONS: Record<SettingsSectionId, LucideIcon> = {
  week: CalendarClock,
  "break-periods": CalendarRange,
  "google-calendar": CalendarDays,
  "date-time": Clock3,
  dashboard: LayoutDashboard,
  appearance: Palette,
  password: KeyRound,
  account: ShieldCheck,
};

const SettingsPaneActive = createContext(true);

export function useSettingsPaneActive() {
  return useContext(SettingsPaneActive);
}

/** Where the app shell records the last page that was not Settings, for Close. */
export const LAST_PAGE_KEY = "shiftsentry:last-page";

function subscribeToHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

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
  const contentRef = useRef<HTMLDivElement>(null);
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
  const active = section ?? "week";

  useEffect(() => {
    // Something else changed the hash while Settings is open (an in-app link
    // to /settings#break-periods): follow it. An empty hash never closes the
    // pane; Back is the only way out of one.
    function follow() {
      const next = paneFromHash(paneIds);
      if (next) setChosen(next);
    }
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [paneIds]);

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
    contentRef.current?.scrollTo({ top: 0 });
  }, [section]);

  function choose(event: MouseEvent<HTMLAnchorElement>, id: SettingsSectionId) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setChosen(id);
    if (id === section) contentRef.current?.scrollTo({ top: 0 });
    replaceSectionHash(id);
    requestAnimationFrame(() => {
      if (backRef.current?.offsetWidth) document.getElementById(id)?.focus({ preventScroll: true });
    });
  }

  function showSections() {
    setChosen(null);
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
                      "press flex items-center gap-3 px-3.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary)] max-lg:hover:bg-[var(--surface-subtle)] lg:min-h-10 lg:rounded-xl lg:px-3 lg:py-0",
                      current ? "lg:bg-[var(--card)] lg:font-semibold lg:shadow-[0_0_0_1px_var(--border)]" : "lg:font-medium lg:text-[var(--muted-foreground)] lg:hover:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] lg:hover:text-[var(--foreground)]",
                    )}
                  >
                    <Icon className={cn("size-5 shrink-0 max-lg:text-[var(--muted-foreground)] lg:size-[1.05rem]", current && "lg:text-[var(--primary)]")} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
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
        <div ref={contentRef} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-6 pb-8 sm:px-8 lg:py-7", active === "dashboard" && "px-3.5 sm:px-5 lg:py-5", !section && "max-lg:hidden")}>
          {panes.map((pane) => <div key={pane.id} hidden={pane.id !== active} className={SETTINGS_PANE_CLASS}>
            <SettingsPaneActive.Provider value={pane.id === active}>{pane.content}</SettingsPaneActive.Provider>
          </div>)}
        </div>
      </div>
    </div>
  </dialog>;
}
