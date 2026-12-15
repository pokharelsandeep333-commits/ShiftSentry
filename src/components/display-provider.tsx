"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_FORMATS, cardsFor, displayFor, type CardId, type Formats } from "@/lib/display-preferences";

const DisplayContext = createContext({ ...displayFor(DEFAULT_FORMATS), cards: cardsFor() });

export function DisplayProvider({ formats, cards, children }: { formats: Formats; cards: CardId[]; children: ReactNode }) {
  const display = useMemo(() => ({ ...displayFor(formats), cards }), [formats, cards]);
  return <DisplayContext.Provider value={display}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
  return useContext(DisplayContext);
}
