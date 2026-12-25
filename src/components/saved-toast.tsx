"use client";

import { useEffect } from "react";
import { useDropParams } from "@/lib/use-drop-params";
import { useToast } from "@/components/ui/toast-provider";

/**
 * Fires a confirmation toast for a `?saved=1` redirect, then strips the flag
 * from the URL so a refresh or back-navigation does not replay it. Server
 * Actions that redirect away from the form they submitted use this instead of
 * holding state across the navigation. `stay` is for a page that saves in
 * place, where the router has to be told too (`useDropParams`).
 */
export function SavedToast({ message, clearParams = ["saved"], stay = false }: { message: string; clearParams?: string[]; stay?: boolean }) {
  const { toast } = useToast();
  const flags = clearParams.join(" ");
  useDropParams(flags, stay);

  useEffect(() => { toast(message); }, [message, toast]);
  useEffect(() => {
    if (stay) return;
    const url = new URL(window.location.href);
    for (const flag of flags.split(" ")) url.searchParams.delete(flag);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [flags, stay]);

  return null;
}
