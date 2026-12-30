"use client";

import { useState, type ComponentProps } from "react";
import Link, { useLinkStatus } from "next/link";

type IntentLinkProps = Omit<ComponentProps<typeof Link>, "prefetch"> & {
  /** Loads the whole page on intent, data included, not only its shell. */
  full?: boolean;
  /** Asked when the pointer comes in. False for a link that moved under a pointer that stood still: that is no intent. */
  meant?: () => boolean;
};

/**
 * A `Link` whose page starts loading when the pointer reaches it, a finger
 * touches down on it or it takes focus, not when it comes into view. For lists
 * of links (shift rows, filters, periods), where loading every one in view
 * costs the server a request each and most are never opened. What it loads is
 * Link's own default, the page's loading shell.
 */
export function IntentLink({ onPointerEnter, onFocus, full = false, meant, ...props }: IntentLinkProps) {
  const [intent, setIntent] = useState(false);
  return <Link
    {...props}
    prefetch={!intent ? false : full ? true : null}
    onPointerEnter={(event) => { if (!meant || meant()) setIntent(true); onPointerEnter?.(event); }}
    onFocus={(event) => { setIntent(true); onFocus?.(event); }}
  />;
}

/**
 * One choice in a row of them (a tab, a filter, a year) that changes the page
 * you are on. Such a change shows no skeleton, so without this the page stands
 * still until the server answers. In a parent marked `data-picks` the link
 * takes the selected look the moment it is clicked, and whatever is marked
 * `data-waits` dims a little if the answer is slow ("Picks" in globals.css).
 */
export function PickLink({ children, ...props }: IntentLinkProps) {
  return <IntentLink {...props}>{children}<Waiting /></IntentLink>;
}

function Waiting() {
  const { pending } = useLinkStatus();
  return <span hidden data-waiting={pending || undefined} />;
}
