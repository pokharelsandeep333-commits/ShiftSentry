import { formatInTimeZone } from "date-fns-tz";
import styles from "./pay-periods.module.css";

/** A day as a small calendar leaf, with its month or its weekday over the number. */
export function DateTile({ day, over }: { day: string; over: "MMM" | "EEE" }) {
  const part = (pattern: string) => formatInTimeZone(`${day}T12:00:00Z`, "UTC", pattern);
  return <time dateTime={day} className={styles.tile}><span>{part(over)} </span><b>{part("d")}</b></time>;
}
