import { Skeleton } from "@/components/ui/skeleton";
import { SETTINGS_SECTIONS } from "@/components/settings/sections";
import { SkeletonMark } from "@/components/settings/skeleton-mark";
import { SETTINGS_HEADER_CLASS, SETTINGS_NAV_CLASS, SETTINGS_NAV_LIST_CLASS, SETTINGS_NAV_ROW_HEIGHT, SETTINGS_PANE_CLASS, SETTINGS_WINDOW_CLASS } from "@/components/settings/window-frame";
import { cn } from "@/lib/utils";

/** The section list on smaller screens and the full window, open on Profile, on desktop. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite" className="fixed inset-0 z-[60] lg:flex lg:items-center lg:justify-center">
    <span className="sr-only">Loading settings</span>
    <SkeletonMark />
    <div className="settings-backdrop absolute inset-0" aria-hidden="true" />
    <div className={SETTINGS_WINDOW_CLASS}>
      <div className={SETTINGS_HEADER_CLASS}><Skeleton className="h-6 w-24 lg:h-5" /><Skeleton className="size-11 rounded-full lg:size-10" /></div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className={SETTINGS_NAV_CLASS}>
          <div className={SETTINGS_NAV_LIST_CLASS}>
            {SETTINGS_SECTIONS.map(({ id }, index) => <div key={id} className={cn(SETTINGS_NAV_ROW_HEIGHT, "flex items-center gap-3 px-3.5 lg:h-10 lg:min-h-0 lg:px-0", index > 0 && "max-lg:border-t")}>
              <Skeleton className="size-5 shrink-0 lg:hidden" />
              <div className="w-full max-lg:space-y-2">
                <Skeleton className="h-4 w-36 max-w-full lg:h-10 lg:w-full lg:rounded-xl" />
                <Skeleton className="h-3 w-44 max-w-full lg:hidden" />
              </div>
            </div>)}
          </div>
        </div>
        <div className="hidden flex-1 px-8 py-6 lg:block">
          <div className={`${SETTINGS_PANE_CLASS} grid gap-5`}>
            <div><Skeleton className="h-8 w-40" /><Skeleton className="mt-2 h-4 w-80 max-w-full" /></div>
            <div className="flex items-center gap-5"><Skeleton className="size-20 rounded-full" /><div><Skeleton className="h-10 w-32 rounded-xl" /><Skeleton className="mt-2 h-4 w-72" /></div></div>
            <div className="grid grid-cols-2 gap-6">{[0, 1].map((field) => <div key={field}><Skeleton className="mb-2 h-4 w-28" /><Skeleton className="h-11 w-full rounded-xl" /></div>)}</div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
