"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Renders its children once the reader has scrolled to within 300px of them,
 * and keeps them from then on. For something heavy below the fold, such as a
 * chart whose library then loads only if it will be seen. The box fills its
 * parent, which must hold the size, so nothing moves when they arrive.
 */
export function NearScreen({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (near || !box.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setNear(true);
    }, { rootMargin: "300px" });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [near]);

  return <div ref={box} className="h-full">{near && children}</div>;
}
