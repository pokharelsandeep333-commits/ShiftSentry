import { AdminUserSkeleton } from "@/components/route-skeletons";

/** One account, opened from a list. The admin boundary above does not answer here, because the section stays Users. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading account</span>
    <AdminUserSkeleton />
  </div>;
}
