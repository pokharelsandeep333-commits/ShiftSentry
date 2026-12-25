"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Takes one-time parameters (`names`, space-separated) out of the address of a
 * page that saves in place. Through the router and not `history.replaceState`:
 * the router would go on holding the page under its old query, take the first
 * save after that for a move to another page, and scroll to the top.
 */
export function useDropParams(names: string, when: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!when) return;
    const url = new URL(window.location.href), had = url.search;
    for (const name of names.split(" ")) url.searchParams.delete(name);
    if (url.search !== had) router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [router, names, when]);
}
