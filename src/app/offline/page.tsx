import { headers } from "next/headers";
import { WifiOff } from "lucide-react";
import { Brand } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

/**
 * Served by the service worker when a navigation fails. Deliberately static and
 * unauthenticated -- it is precached at install time, so it cannot call
 * `requireUser()` or read anything user-specific.
 */
export const metadata = { title: "Offline | ShiftSentry" };

/**
 * Goes back to the page that was asked for (this one is shown in its place, so
 * the address is still that page's) once the browser says the connection is
 * back, or once the server answers. Inline, because offline no script file may
 * be there to load.
 */
const RECOVER = `
addEventListener("online", function () { location.reload(); });
setInterval(function () {
  fetch("/api/health", { cache: "no-store" }).then(function (answer) { if (answer.ok && location.pathname !== "/offline") location.reload(); }, function () {});
}, 15000);
`;

export default async function OfflinePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center">
    <Brand />
    <span className="grid size-14 place-items-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--muted-foreground)]"><WifiOff className="size-6" /></span>
    <div className="space-y-2">
      <h1 className="font-display text-xl font-semibold">You&apos;re offline</h1>
      <p className="max-w-sm text-sm leading-6 text-[var(--muted-foreground)]">ShiftSentry needs a connection to load your shifts and earnings. It opens again as soon as you reconnect.</p>
    </div>
    {/* An empty address is this same page. A plain link, so it works with no script. */}
    <a href="" className={buttonVariants()}>Try again</a>
    <script nonce={nonce} dangerouslySetInnerHTML={{ __html: RECOVER }} />
  </main>;
}
