"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** As long as a game screen waits between looks when it has no live connection (GameLive). */
const RETRY_MS = 3_000;

/**
 * A game redraws itself every few seconds, so one failed read must not strand a
 * player on an error page while the others play on. This one keeps trying by
 * itself and puts the game back as soon as a read works.
 */
export default function GameRoomError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") retry(); }, RETRY_MS);
    return () => clearInterval(timer);
  }, [retry]);

  return <Card className="mx-auto max-w-lg text-center">
    <CardHeader><CardTitle>Reconnecting to your game</CardTitle></CardHeader>
    <CardContent className="grid gap-4">
      <p role="status" className="text-sm leading-6 text-[var(--muted-foreground)]">We couldn&rsquo;t load the game just now. It comes back by itself as soon as we can. You keep your seat.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={retry}>Try now</Button>
        <Link href="/game" className={buttonVariants({ variant: "outline" })}>Back to Imposter</Link>
      </div>
    </CardContent>
  </Card>;
}
