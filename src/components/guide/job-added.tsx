import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";
import styles from "./guide.module.css";

/** On the page of an account's first job, once: the one step left before the week counts itself. */
export function JobAdded({ id, name, onLater }: { id: string; name: string; onLater: () => void }) {
  return <section aria-label="What's next" className={styles.added}>
    <span className={styles.addedIcon} aria-hidden="true"><Check className="size-5" strokeWidth={3} /></span>
    <div className={styles.addedWords} role="status"><h2>{name} is added</h2><p>Now plan your first shift there. It takes a day and two times.</p></div>
    <div className={styles.addedActions}>
      <Link href={withReturn(`/shifts/new?jobId=${id}`, "/")} className={cn(buttonVariants(), "h-11 gap-2 px-5 sm:h-11")}>Plan a shift<ArrowRight className="size-4" aria-hidden="true" /></Link>
      <Button type="button" variant="ghost" className="h-11 sm:h-11" onClick={onLater}>Later</Button>
    </div>
  </section>;
}
