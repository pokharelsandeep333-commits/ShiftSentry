"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SETUP_QUESTIONS, setupHref, setupProgress, setupStepFor, type SetupQuestion } from "@/lib/setup";
import type { DashboardData } from "@/lib/types";
import { cn } from "@/lib/utils";
import styles from "./setup-card.module.css";

const NAMES: Record<SetupQuestion, string> = { you: "Your name", job: "Your first job", limit: "Weekly limit", shifts: "Your first shift" };
const LEFT = ["", "One step", "Two steps", "Three steps", "Four steps"];

/** What is left of the setup, on the Overview of an account with no shift yet, whichever design it has. */
export function SetupCard({ data, className }: { data: DashboardData; className?: string }) {
  const progress = setupProgress({ name: data.viewer.name ?? null, hasJob: data.jobs.length > 0, limitMinutes: data.globalLimitMinutes, hasShift: data.hasAnyShift });
  const left = SETUP_QUESTIONS.filter((step) => !progress[step]).length;
  return <section aria-labelledby="setup-title" className={cn("premium-card rounded-2xl border p-5 sm:p-6", styles.left, className)}>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 id="setup-title" className="font-display text-2xl font-semibold tracking-tight">{LEFT[left]} left</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--muted-strong)]">{left === SETUP_QUESTIONS.length ? "It takes about a minute to see your first week." : "Pick up where you stopped."}</p>
      </div>
      <Link href={setupHref(setupStepFor(null, progress))} className={cn(buttonVariants(), "max-sm:w-full")}>Continue setup<ArrowRight aria-hidden="true" className="size-4" /></Link>
    </div>
    <ol className="mt-5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-4">
      {SETUP_QUESTIONS.map((step) => <li key={step}><Link href={setupHref(setupStepFor(step, progress))} className={cn("flex min-h-12 items-center gap-2.5 rounded-xl border bg-[var(--card)] px-3.5 py-1.5 text-sm font-semibold transition-colors hover:border-[var(--primary)]", progress[step] && "text-[var(--muted-foreground)]")}>
        <span aria-hidden="true" className={cn("grid size-5.5 shrink-0 place-items-center rounded-full border-2", progress[step] ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]" : "border-[color-mix(in_srgb,var(--foreground)_22%,var(--border))]")}>{progress[step] && <Check className="size-3" strokeWidth={4} />}</span>
        <span className="min-w-0">{NAMES[step]}{progress[step] && <span className="sr-only">, done</span>}</span>
      </Link></li>)}
    </ol>
  </section>;
}
