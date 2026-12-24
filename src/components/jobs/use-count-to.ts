"use client";

import { useEffect, useRef, useState } from "react";

const COUNT_MS = 380;

/** Counts from the last whole number to a new one, so a changed amount is seen to change. The first draw shows the number itself. */
export function useCountTo(value: number) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);

  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    const startedAt = performance.now();
    let frame = 0;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - startedAt) / COUNT_MS);
      at.current = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      setShown(at.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}
