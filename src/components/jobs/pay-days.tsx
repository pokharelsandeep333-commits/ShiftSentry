import { X } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { cycleOf, ordinal, type PayDayPick } from "@/lib/pay-days";
import { addDays, lastDayOf, payPeriodFor, type PaySchedule } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import styles from "./pay-days.module.css";

/** The two days a pay schedule needs, each with the mark it has on the calendar. The one chosen is the one a click sets. */
export function PayDays({ schedule, today, pick, onPick, onClear, labelledBy }: { schedule: PaySchedule; today: string; pick: PayDayPick; onPick: (pick: PayDayPick) => void; onClear: () => void; labelledBy: string }) {
  const { stamp } = useDisplay();
  const period = payPeriodFor(today, schedule), offset = schedule.paydayOffsetDays;
  const every = (day: string) => schedule.kind === "monthly_day" ? "" : `Every ${schedule.intervalWeeks === 1 ? "" : schedule.intervalWeeks === 2 ? "other " : `${ordinal(schedule.intervalWeeks)} `}${stamp(`${day}T12:00:00Z`, "UTC", "EEEE")}`;
  const start = schedule.kind === "monthly_day" ? `The ${ordinal(schedule.monthDay)}` : every(period.start);
  const paid = offset === null ? "Not set" : schedule.kind === "monthly_day" ? offset === 0 ? "The month's last day" : `${offset} day${offset === 1 ? "" : "s"} after it ends` : every(addDays(lastDayOf(period), offset));
  const cycle = cycleOf(schedule);
  const rows = [
    { id: "start" as const, label: `${cycle[0].toUpperCase()}${cycle.slice(1)} starts`, value: start },
    { id: "payday" as const, label: "Payday", value: paid },
  ];
  return <div role="group" aria-labelledby={labelledBy} className={styles.days}>
    {rows.map((row) => <div key={row.id} className={styles.row}>
      <button type="button" aria-pressed={pick === row.id} onClick={() => onPick(row.id)} className={cn("press", styles.day)}>
        <i aria-hidden="true" className={styles[row.id]} data-empty={row.value === "Not set" || undefined} />
        <span><small>{row.label}</small><b>{row.value}</b></span>
      </button>
      {row.id === "payday" && offset !== null && <button type="button" onClick={onClear} aria-label="Remove payday" className={styles.clear}><X aria-hidden="true" /></button>}
    </div>)}
  </div>;
}
