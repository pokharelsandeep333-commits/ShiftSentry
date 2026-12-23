"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { roomPollResult } from "@/lib/game";

/**
 * Keeps a game screen current, and tells the room this player is still here.
 *
 * Two mechanisms, and the split is deliberate.
 *
 * Realtime carries a doorbell. `broadcast_game_change` sends the name of the
 * table that changed and nothing else, so when one arrives the response is to
 * re-run the server render -- the same RLS-scoped queries as a normal page load.
 * No game data travels over the socket, which is what keeps the secrecy rules in
 * one place instead of two. See 20260907150000_imposter_realtime_signals.sql.
 *
 * The timer stays, because presence has to be refreshed either way and because
 * the socket is the part most likely to fail: a strict CSP, a proxy that drops
 * websockets, a project with Realtime turned off. If the channel is up the timer
 * slows to a heartbeat; if it never connects the screen is exactly as live as it
 * was before Realtime existed. Nothing about the game depends on the socket
 * working -- it only makes it faster.
 *
 * The heartbeat goes straight from the browser to PostgREST, not through a
 * Server Action. It used to be one, and Next.js serialises Server Actions: a tap
 * on "End game" queued behind whichever poll was in flight and looked dead for a
 * second or two on a phone. Calling `poll_game_room` on the browser client costs
 * the Next server nothing and cannot block a button. The function is security
 * definer and scopes itself to `auth.uid()`, so the browser holds no more
 * authority here than the page did.
 *
 * The timer refreshes only when the room's fingerprint differs from the one the
 * page was drawn from. An idle room costs one cheap query and no render at all,
 * and a refresh that fails is simply tried again at the next tick.
 */

/** Heartbeat only: Realtime is delivering the updates. Under PRESENCE_WINDOW_MS. */
const LIVE_INTERVAL_MS = 10_000;

/** Realtime is not connected, so this interval is what makes the screen move. */
const FALLBACK_INTERVAL_MS = 2_500;

/** Signals arriving this close together share one refresh. Short enough to feel instant. */
const REFRESH_COALESCE_MS = 250;

export function GameLive({ roomId, initialVersion }: {
  roomId: string;
  /** The room's fingerprint, read by the server before it read the room. */
  initialVersion: string | null;
}) {
  const router = useRouter();
  const [live, setLive] = useState(false);

  // What is on screen. A ref, because the fingerprint drives whether to refresh,
  // never what to draw. Each server render brings its own.
  const drawnVersion = useRef(initialVersion);
  useEffect(() => { drawnVersion.current = initialVersion; }, [initialVersion]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const supabase = createClient();

    void (async () => {
      try {
        // A private channel authorizes against the caller's JWT, which is what
        // the policy on realtime.messages reads. Without this the subscription
        // is rejected and we stay on the fallback interval.
        await supabase.realtime.setAuth();
        if (cancelled) return;

        channel = supabase
          .channel(`game:${roomId}`, { config: { private: true } })
          .on("broadcast", { event: "changed" }, () => {
            // A hidden tab does not draw, so re-rendering it on every signal is
            // server work nobody sees: the visibility handler below takes one
            // refresh the moment it is looked at again. A burst of signals (a
            // deal writes several rows,
            // and any player can send renames) becomes one refresh: the first
            // waits REFRESH_COALESCE_MS and the rest ride along with it.
            if (document.visibilityState !== "visible" || refreshTimer) return;
            refreshTimer = setTimeout(() => {
              refreshTimer = null;
              if (!cancelled && document.visibilityState === "visible") router.refresh();
            }, REFRESH_COALESCE_MS);
          })
          .subscribe((status) => {
            if (!cancelled) setLive(status === "SUBSCRIBED");
          });
      } catch {
        // Realtime unavailable. The interval below is already covering us.
        if (!cancelled) setLive(false);
      }
    })();

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      setLive(false);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [roomId, router]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const interval = live ? LIVE_INTERVAL_MS : FALLBACK_INTERVAL_MS;
    const supabase = createClient();

    async function tick() {
      // Nothing happens while the tab is hidden. A backgrounded lobby would
      // otherwise keep refreshing its presence stamp all night, so a player who
      // wandered off hours ago would still read as present to a waiting host.
      if (document.visibilityState === "visible") {
        try {
          const { data: version, error } = await supabase.rpc("poll_game_room", { p_room_id: roomId });

          // A failure is swallowed: one dropped heartbeat costs a stale presence
          // dot for one tick, and an error in front of somebody who did nothing
          // wrong would be worse.
          if (!cancelled && !error) {
            const result = roomPollResult(drawnVersion.current, version);
            if (result === "baseline") drawnVersion.current = version;
            else if (result === "changed") router.refresh();
          }
        } catch {
          // One dropped tick costs one stale render. The next recovers.
        }
      }
      if (!cancelled) timer = setTimeout(tick, interval);
    }

    // The moment the socket is up, one look at once: a signal sent while it was
    // still connecting is gone, and the next heartbeat is ten seconds away.
    timer = setTimeout(tick, live ? 0 : interval);

    // Coming back after the tab was hidden: signals were skipped, so take one
    // refresh rather than waiting out an interval scheduled before it was hidden.
    function onVisible() {
      if (document.visibilityState === "visible" && !cancelled) router.refresh();
    }
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [roomId, live, router]);

  return null;
}
