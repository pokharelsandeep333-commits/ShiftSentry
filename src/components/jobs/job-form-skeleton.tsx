import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** A job's page above its tabs' content, the same on both, so switching between them moves nothing. */
export function JobHeadingSkeleton() {
  return <>
    <Skeleton className="mb-6 mt-3 h-5 w-16 lg:hidden" />
    <div className="mb-5 flex items-center gap-3.5"><Skeleton className="size-10 shrink-0 rounded-[0.625rem]" /><div><Skeleton className="h-7 w-48" /><Skeleton className="mt-2 h-4 w-56" /></div></div>
    <Skeleton className="mb-5 h-12 w-60 rounded-full sm:h-9 sm:w-52" />
  </>;
}

/** One section card of form fields, for the new-job and job pages' loading states. */
export function JobSectionSkeleton({ fields }: { fields: number }) {
  return <Card>
    <div className="flex items-start gap-3.5 p-5 sm:p-6">
      <Skeleton className="size-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1"><Skeleton className="h-5 w-36" /><Skeleton className="mt-2 h-4 w-80 max-w-full" /></div>
    </div>
    <CardContent className="grid gap-5">
      {Array.from({ length: fields }, (_, field) => <div key={field}><Skeleton className="mb-2 h-3.5 w-32" /><Skeleton className="h-11 w-full rounded-xl" /></div>)}
    </CardContent>
  </Card>;
}
