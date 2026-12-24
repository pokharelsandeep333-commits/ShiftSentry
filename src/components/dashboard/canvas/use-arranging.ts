import { useSyncExternalStore } from "react";

/** The address that opens the canvas: Settings links to it, and it is only ever a hash, so no page loads for it. */
export const ARRANGE_HREF = "/#arrange";

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

export function useArranging() {
  return useSyncExternalStore(subscribe, () => window.location.hash === "#arrange", () => false);
}

/** Back to the Overview itself. `null` as the state, so the router takes the new address in (settings-dialog.tsx). */
export function stopArranging() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
