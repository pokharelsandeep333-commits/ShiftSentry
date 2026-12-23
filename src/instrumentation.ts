import type { Instrumentation } from "next";
import { failureCode } from "@/lib/log-failure";

/**
 * Runs once when a server instance starts, before it answers requests.
 * Node only: the admin Supabase client is not for the edge runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reconcileAdminRoles } = await import("@/lib/admin-revocation");
  // Bounded, so a slow database never holds the server's start hostage.
  await Promise.race([reconcileAdminRoles(), new Promise((resolve) => setTimeout(resolve, 5_000))]);
}

/**
 * One line per request the server failed, with the reference the error page
 * shows, so the two can be matched. The route is its pattern (`/jobs/[id]`):
 * the real address, headers and error message can hold someone's data.
 */
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  const digest = (error as { digest?: unknown } | null)?.digest;
  const reference = typeof digest === "string" && /^[\w@.-]{1,64}$/.test(digest) ? digest : "none";
  console.error(`[request failed] ${context.routeType} ${context.routePath} ${failureCode(error)} reference=${reference}`);
};
