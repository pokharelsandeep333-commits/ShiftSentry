"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { photoSrc } from "@/lib/profile-photo-src";
import { cn } from "@/lib/utils";

/**
 * The viewer's photo, or their initials on the tinted circle when there is
 * none (or it fails to load). Purely visual: the control around it carries the
 * accessible name. `src` overrides the stored photo, for a preview mid-upload.
 */
export function ProfileAvatar({ version, src, initials, className }: { version: string | null; src?: string | null; initials: string; className?: string }) {
  const url = src ?? (version ? photoSrc(version) : null);
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = url !== null && failed !== url;
  return <span aria-hidden="true" className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--primary-soft)] font-display font-semibold tracking-[-0.02em] text-[var(--primary-ink)]", className)}>
    {/* A plain img: the photo is already a 256px WebP from this origin, so the image optimizer would only add a hop. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {showPhoto ? <img src={url} alt="" draggable={false} onError={() => setFailed(url)} className="size-full object-cover" /> : initials || <UserRound className="size-[45%]" />}
  </span>;
}
