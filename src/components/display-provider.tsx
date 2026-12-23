"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_FORMATS, cardsFor, displayFor, type CardId, type Formats } from "@/lib/display-preferences";

import type { DashboardOptions } from "@/lib/dashboard-options";

const DisplayContext = createContext({ ...displayFor(DEFAULT_FORMATS), weekStartsOn: 0, cards: cardsFor(), dashboardOptions: {} as DashboardOptions });

export function DisplayProvider({ formats, weekStartsOn, cards, dashboardOptions, children }: { formats: Formats; /** The profile's week-start day (0 = Sunday), for every date picker's calendar. */ weekStartsOn: number; cards: CardId[]; dashboardOptions: DashboardOptions; children: ReactNode }) {
  const display = useMemo(() => ({ ...displayFor(formats), weekStartsOn, cards, dashboardOptions }), [formats, weekStartsOn, cards, dashboardOptions]);
  return <DisplayContext.Provider value={display}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
  return useContext(DisplayContext);
}
