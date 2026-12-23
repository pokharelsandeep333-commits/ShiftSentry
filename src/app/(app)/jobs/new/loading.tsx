import { JobSectionSkeleton } from "@/components/jobs/job-form-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/** The back link, heading and the one form card of the new-job page. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading</span>
    <Skeleton className="mb-3 h-5 w-16 lg:hidden" />
    <div className="mb-6"><Skeleton className="h-9 w-48 rounded-2xl" /><Skeleton className="mt-2.5 h-4 w-[28rem] max-w-full" /></div>
    <div className="max-w-3xl"><JobSectionSkeleton fields={5} /></div>
  </div>;
}
