"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast-provider";
import { UNDO_MS, createDeletionQueue, type DeletionState, type ShiftDeletion } from "@/lib/shift-deletion";

type ShiftDeletionContext = {
  states: ReadonlyMap<string, DeletionState>;
  remove: (deletion: ShiftDeletion) => void;
  undo: (id: string) => void;
  /** Sends what is still waiting, for an action that must not count it. */
  settle: () => Promise<void>;
};

const NOTHING: ReadonlyMap<string, DeletionState> = new Map();
const Context = createContext<ShiftDeletionContext>({ states: NOTHING, remove: () => {}, undo: () => {}, settle: async () => {} });

/** `keepalive`: the browser finishes this one even when the tab is closing. */
async function send(deletion: ShiftDeletion) {
  const response = await fetch("/shifts/delete", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(deletion) });
  const answer = await response.json() as { status?: string };
  return answer.status === "ok";
}

/**
 * Delete with Undo. The delete waits (`createDeletionQueue`), its row fades,
 * and a toast offers Undo until it is sent. Moving to another page, switching
 * away or closing the tab sends it at once, so the next page never counts a
 * shift that was deleted. It sits in the app's layout because the row that
 * asked may be gone before the answer comes.
 */
export function ShiftDeletionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [queue] = useState(() => createDeletionQueue(send, (_, deleted) => {
    if (deleted) router.refresh();
    else toast("Couldn't delete the shift. Please try again.");
  }));
  const states = useSyncExternalStore(queue.subscribe, queue.read, () => NOTHING);

  useEffect(() => () => { void queue.flush(); }, [pathname, queue]);
  useEffect(() => {
    const leave = () => { if (document.visibilityState === "hidden") void queue.flush(); };
    const close = () => { void queue.flush(); };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", close);
    };
  }, [queue]);

  const [value] = useState(() => {
    const closers = new Map<string, () => void>();
    const undo = (id: string) => { closers.get(id)?.(); queue.undo(id); };
    return {
      undo,
      settle: queue.flush,
      remove(deletion: ShiftDeletion) {
        const close = toast(deletion.series ? "Repeating event removed. Google sync won’t add it again." : "Shift deleted", { action: { label: "Undo", onClick: () => undo(deletion.id) }, visibleMs: UNDO_MS });
        closers.set(deletion.id, close);
        queue.hold(deletion, close);
      },
    };
  });
  return <Context.Provider value={{ states, ...value }}>{children}</Context.Provider>;
}

export const useShiftDeletion = () => useContext(Context);
