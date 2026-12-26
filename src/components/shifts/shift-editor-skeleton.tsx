import { Skeleton, SkeletonWords } from "@/components/ui/skeleton";

/** Under "Add shift"; the page shows it too, so both take the same room. */
export const ADD_SHIFT_INTRO = "Pick the job and the times. You'll see your weekly totals before you save.";

/**
 * The add/edit page while it loads, block for block as tall as it (job chips,
 * the week of date tiles, the day track, the typed times, the unpaid break, the
 * footer): without its own skeleton the shift log's would stand in, and the
 * page would change shape on arrival.
 */
export function ShiftEditorSkeleton({ label, mode = "edit" }: { label: string; mode?: "create" | "edit" }) {
  const creating = mode === "create";
  return <div aria-busy="true" aria-live="polite" className="shift-page">
    <span className="sr-only">{label}</span>
    <div className="h-[42px] pt-1 lg:hidden"><Skeleton className="h-5 w-20 rounded-lg" /></div>
    <div className="mb-6">
      <Skeleton className="h-9 w-32 rounded-2xl" />
      {creating && <p className="mt-1.5 max-w-2xl text-sm leading-6"><SkeletonWords>{ADD_SHIFT_INTRO + " Show me how"}</SkeletonWords></p>}
    </div>
    <div className="shift-log shift-page-card"><div className="shift-composer" data-mode={mode}>
      <div className="composer-section composer-job"><Skeleton className="mb-3 h-[23px] w-12" /><div className="flex flex-wrap gap-2"><Skeleton className="h-11 w-36 rounded-full" /><Skeleton className="h-11 w-28 rounded-full" /></div></div>
      <div className="composer-section composer-when">
        <div className={`mb-3.5 flex items-center justify-between ${creating ? "h-11 sm:h-[34px]" : "h-[23px]"}`}><Skeleton className="h-5 w-14" />{creating && <Skeleton className="h-full w-56 rounded-full" />}</div>
        <div className="mb-2.5 flex h-11 items-center justify-between sm:h-9"><Skeleton className="h-4 w-28" /><Skeleton className="h-7 w-20" /></div>
        <div className="day-week-tiles">{Array.from({ length: 7 }, (_, day) => <Skeleton key={day} className="h-[59px] rounded-[14px] sm:h-[66px]" />)}</div>
        <Skeleton className="mt-[42px] h-[72px] rounded-[14px] sm:h-16" />
        <Skeleton className={`mt-2 w-52 max-w-full ${creating ? "h-10 sm:h-5" : "h-[22px]"}`} />
        <div className="composer-exact"><div className="shift-schedule-fields">{["start", "end"].map((field) => <div key={field} className={field === "end" ? "pb-[50px] sm:pb-[35px]" : undefined}><Skeleton className="mb-1.5 h-[17px] w-24" /><div className="shift-schedule-row"><Skeleton className="h-11 rounded-xl" /><Skeleton className="h-11 rounded-xl" /></div></div>)}</div></div>
        <Skeleton className="mb-2 mt-[18px] h-5 w-24" />
        <Skeleton className="h-[52px] max-w-[400px] rounded-xl max-sm:max-w-none sm:h-11" />
      </div>
      {creating && <div className="composer-section composer-repeat"><Skeleton className="mb-3 h-[23px] w-28" /><Skeleton className="h-[98px] w-full rounded-xl sm:h-[78px]" /></div>}
      <div className="composer-section composer-note"><div className="flex h-11 items-center sm:h-[39px]"><Skeleton className="h-5 w-20" /></div></div>
      <div className="composer-footer">
        <div className="composer-sum">{creating ? <><Skeleton className="h-[21px] w-40" /><Skeleton className="h-[18px] w-36" /></> : <><Skeleton className="h-[27px] w-52 sm:h-[31px]" /><Skeleton className="h-[18px] w-64" /><Skeleton className="h-[18px] w-48" /></>}</div>
        <div className="composer-actions"><Skeleton className="h-11 w-20 rounded-full" /><Skeleton className="h-11 rounded-full max-sm:flex-1 sm:w-[156px]" /></div>
      </div>
    </div></div>
  </div>;
}
