"use client";

import { usePathname } from "next/navigation";
import { AdminPageSkeleton } from "@/components/route-skeletons";

/** A move between admin sections: the menu stays, so this is the page under it. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading admin</span>
    <AdminPageSkeleton pathname={usePathname()} />
  </div>;
}
