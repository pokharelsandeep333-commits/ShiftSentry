import { CalendarClock, CalendarRange, ChartColumn, ChartLine, Gauge, History, Timer, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import type { CardId } from "@/lib/display-preferences";

/** What each Overview card is called, and its sign, wherever cards are arranged. */
export const CARD_LOOK: Record<CardId, { name: string; Icon: LucideIcon }> = {
  cap: { name: "Weekly limit", Icon: Gauge },
  climb: { name: "Weekly pay forecast", Icon: TrendingUp },
  next: { name: "Next shift", Icon: CalendarClock },
  payday: { name: "Payday", Icon: Wallet },
  earnings: { name: "Earnings", Icon: ChartLine },
  history: { name: "Monthly history", Icon: ChartColumn },
  periods: { name: "Pay periods", Icon: CalendarRange },
  recent: { name: "Recent shifts", Icon: History },
  clock: { name: "Shift clock", Icon: Timer },
};
