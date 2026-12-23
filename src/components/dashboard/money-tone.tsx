import { formatCents } from "@/lib/earnings";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/**
 * Green is money earned, grey is money still to come. A $0.00 (a period with
 * nothing worked yet) is not good news, so it stays grey too.
 */
export function earnedTone(cents: number) {
  return cents > 0 ? styles.earned : styles.figureMinor;
}

/** A large amount. Without a tone it stays ink with its cents set back, so the
 *  dollars read first. */
export function Amount({ cents, tone }: { cents: number; tone?: "earned" | "planned" }) {
  const text = formatCents(cents);
  if (tone) return <span className={cn(tone === "earned" ? earnedTone(cents) : styles.figureMinor, tone === "earned" && "font-semibold")}>{text}</span>;
  const point = text.lastIndexOf(".");
  return point === -1 ? <>{text}</> : <>{text.slice(0, point)}<span className={styles.figureMinor}>{text.slice(point)}</span></>;
}
