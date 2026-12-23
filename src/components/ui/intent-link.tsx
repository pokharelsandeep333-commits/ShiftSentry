"use client";

import { useState, type ComponentProps } from "react";
import Link from "next/link";

/**
 * A `Link` whose page starts loading when the pointer reaches it, a finger
 * touches down on it or it takes focus, not when it comes into view. For lists
 * of links (shift rows, filters, periods), where loading every one in view
 * costs the server a request each and most are never opened. What it loads is
 * Link's own default, the page's loading shell.
 */
export function IntentLink({ onPointerEnter, onFocus, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  return <Link
    {...props}
    prefetch={intent ? null : false}
    onPointerEnter={(event) => { setIntent(true); onPointerEnter?.(event); }}
    onFocus={(event) => { setIntent(true); onFocus?.(event); }}
  />;
}
