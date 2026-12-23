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

/** A large amount, in its tone. */
export function Amount({ cents, tone }: { cents: number; tone: "earned" | "planned" }) {
  return <span className={tone === "earned" ? cn(earnedTone(cents), "font-semibold") : styles.figureMinor}>{formatCents(cents)}</span>;
}
