"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_FORMATS, cardsFor, displayFor, type CardId, type Formats } from "@/lib/display-preferences";

import type { DashboardOptions } from "@/lib/dashboard-options";

const DisplayContext = createContext({ ...displayFor(DEFAULT_FORMATS), cards: cardsFor(), dashboardOptions: {} as DashboardOptions });

export function DisplayProvider({ formats, cards, dashboardOptions, children }: { formats: Formats; cards: CardId[]; dashboardOptions: DashboardOptions; children: ReactNode }) {
  const display = useMemo(() => ({ ...displayFor(formats), cards, dashboardOptions }), [formats, cards, dashboardOptions]);
  return <DisplayContext.Provider value={display}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
  return useContext(DisplayContext);
}
