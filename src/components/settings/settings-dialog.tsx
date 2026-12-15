"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Clock3, LayoutDashboard, Palette, ShieldCheck, X, type LucideIcon } from "lucide-react";
import type { SETTINGS_SECTIONS, SettingsSectionId } from "@/components/settings/sections";
import { cn } from "@/lib/utils";
import { SETTINGS_HEADER_CLASS, SETTINGS_NAV_CLASS, SETTINGS_NAV_LIST_CLASS, SETTINGS_NAV_ROW_HEIGHT, SETTINGS_PANE_CLASS, SETTINGS_WINDOW_CLASS } from "@/components/settings/window-frame";

const ICONS: Record<SettingsSectionId, LucideIcon> = {
  week: CalendarClock,
  "break-periods": CalendarRange,
  "google-calendar": CalendarDays,
  "date-time": Clock3,
  dashboard: LayoutDashboard,
  appearance: Palette,
  account: ShieldCheck,
};

/** Where the app shell records the last page that was not Settings, for Close. */
export const LAST_PAGE_KEY = "shiftsentry:last-page";

function subscribeToHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function replaceSectionHash(id?: SettingsSectionId) {
  const url = new URL(window.location.href);
  const oldURL = url.href;
  url.hash = id ?? "";
  if (url.href === oldURL) return;
  window.history.replaceState(window.history.state, "", url);
  // replaceState does not emit hashchange, which also handles incoming deep links.
  window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: url.href }));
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
 * keeps its values when you switch away and back. The active pane follows the
 * hash, so `/settings#google-calendar` still opens that pane; switching
 * rewrites the hash with `replaceState`. The server can open a pane after a
 * save or a return from Google even when the URL has no fragment.
 */
export function SettingsDialog({ panes, initial }: { panes: SettingsPane[]; initial: SettingsSectionId | null }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash.slice(1), () => "");
  const [dismissedInitial, setDismissedInitial] = useState<SettingsSectionId | null>(null);
  const section = panes.find((pane) => pane.id === hash)?.id ?? (dismissedInitial === initial ? null : initial);
  const active = section ?? "week";

  const close = useCallback(() => {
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
    }
  }, []);

  useLayoutEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [section]);

  function choose(event: MouseEvent<HTMLAnchorElement>, id: SettingsSectionId) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setDismissedInitial(null);
    if (id === section) contentRef.current?.scrollTo({ top: 0 });
    replaceSectionHash(id);
    requestAnimationFrame(() => {
      if (backRef.current?.offsetWidth) document.getElementById(id)?.focus({ preventScroll: true });
    });
  }

  function showSections() {
    setDismissedInitial(initial);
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
        <h1 id="settings-title" className={cn("font-display text-2xl font-semibold lg:text-lg", section && "max-lg:sr-only")}>Settings</h1>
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
        <div ref={contentRef} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-6 pb-8 sm:px-8 lg:py-7", !section && "max-lg:hidden")}>
          {panes.map((pane) => <div key={pane.id} hidden={pane.id !== active} className={SETTINGS_PANE_CLASS}>{pane.content}</div>)}
        </div>
      </div>
    </div>
  </dialog>;
}
