"use client";

import type { ReactNode } from "react";

/**
 * A form around radios that save by themselves and so stand in none. While a
 * page streams in, the server's copy of it can still be in the document, hidden,
 * beside the live one. React keeps radios of one name and one form in step and
 * throws (error 90) on a press that finds the copy's, which it does not know.
 * With a form each, the two groups are apart. It takes no room and sends nothing.
 */
export function OwnForm({ needed, children }: { needed: boolean; children: ReactNode }) {
  return needed ? <form className="contents" onSubmit={(event) => event.preventDefault()}>{children}</form> : children;
}
