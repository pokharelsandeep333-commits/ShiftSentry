"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Runs the health checks again, in place. */
export function CheckAgain() {
  const router = useRouter();
  const [checking, start] = useTransition();
  return <Button type="button" variant="outline" disabled={checking} onClick={() => start(() => router.refresh())}>
    <RefreshCw aria-hidden="true" className={checking ? "size-4 animate-spin" : "size-4"} />Check again
  </Button>;
}
