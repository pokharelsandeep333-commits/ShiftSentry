/**
 * The Settings window's size and placement, shared by the real window
 * (`settings-dialog.tsx`) and its loading skeleton (`/settings/loading.tsx`).
 * They drifted once and the window visibly jumped from the skeleton's size to
 * its own as it loaded. A plain module, so the server-rendered skeleton can
 * import it: a value exported from a "use client" file reaches the server only
 * as a reference.
 *
 * Centred on `lg` and up with a 40px margin, at most 66rem by 48rem (Sandeep
 * found 62x46 too small and 70x52 too big, 2026-11-23); full
 * screen on phones. Sized against `100%`, not `100vw`, which counts the
 * scrollbar and pushed the window off-centre.
 */
export const SETTINGS_WINDOW_CLASS = "settings-window relative flex h-full w-full flex-col overflow-hidden bg-[var(--card)] max-lg:[padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)] lg:h-[min(48rem,calc(100dvh-5rem))] lg:w-[min(66rem,calc(100%-5rem))] lg:rounded-[1.25rem] lg:border";

export const SETTINGS_HEADER_CLASS = "flex h-16 shrink-0 items-center justify-between gap-4 border-b px-5 lg:px-6";
export const SETTINGS_NAV_CLASS = "min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--background)] p-5 max-lg:[@media(max-height:30rem)]:py-3 lg:w-60 lg:flex-none lg:border-r lg:bg-[var(--surface-subtle)] lg:p-3";
export const SETTINGS_NAV_LIST_CLASS = "mx-auto max-w-3xl rounded-2xl border bg-[var(--card)] max-lg:overflow-hidden lg:isolate lg:flex lg:flex-col lg:gap-0.5 lg:rounded-none lg:border-0 lg:bg-transparent";
export const SETTINGS_NAV_ROW_HEIGHT = "min-h-16 max-lg:[@media(max-height:30rem)]:min-h-14";

/** The pane content column inside the window. */
export const SETTINGS_PANE_CLASS = "mx-auto max-w-3xl";
