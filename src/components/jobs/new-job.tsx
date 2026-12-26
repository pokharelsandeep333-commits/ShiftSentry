"use client";

import { useActionState, useState, type CSSProperties } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { createJob } from "@/app/actions/work";
import { textOn } from "@/components/calendar/item-style";
import { GuideButton, GuideTip, useGuideStep } from "@/components/guide/guide";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import { JobCards, STUB_PARTS, StubBar, goToCard, useCardScroll, useJobValues } from "@/components/jobs/job-fields";
import { NEW_JOB_INTRO } from "@/components/jobs/job-form-skeleton";
import styles from "@/components/jobs/job-settings.module.css";
import { JobAvatar } from "@/components/jobs/job-summary";
import { PayStub } from "@/components/jobs/pay-stub";
import { Button, PendingLabel } from "@/components/ui/button";
import { FormError } from "@/components/ui/field-error";
import { useActionForm } from "@/components/ui/use-action-form";
import { sendOnce } from "@/lib/add-once";
import { emptyFormState, type FormActionState } from "@/lib/form-state";
import { scheduleOfValues } from "@/lib/form-values";
import { keepForm, type SaveFailure } from "@/lib/save-failure";

const lostForm = ({ message }: SaveFailure): FormActionState => ({ message });

/**
 * Add a job: the cards and the pay stub of Pay and settings, as one form with a
 * button. `createJob` lands on the new job's settings, which look the same, and
 * add what needs the job to exist: deductions and Google Calendar.
 *
 * The button sits under the stub, so it stays in view beside the cards, and
 * after the last card where the stub has no room.
 */
export function NewJob({ color, today, payNew }: { color: string; today: string; /** No job of the account has a pay schedule yet. */ payNew: boolean }) {
  const { values, figures, show } = useJobValues(() => ({ name: "", color, hourlyRate: "", taxRate: "0", weeklyLimitHours: "", usualUnpaidBreak: "0", payFrequency: "none" }));
  const [save] = useState(() => keepForm(sendOnce(createJob), lostForm));
  const [state, formAction, pending] = useActionState(save, emptyFormState);
  const onSubmit = useActionForm(formAction, state);
  const { cards, active, setActive } = useCardScroll();
  const ready = useGuideStep("job", "save");

  const pay = { hourlyRateCents: figures.rate, taxRateBasisPoints: figures.tax, deductions: [] };
  const stub = { name: values.name.trim() || "Your job", pay, limitMinutes: figures.limit, schedule: scheduleOfValues(values), today };
  const jobColor = { "--job": values.color, "--job-ink": textOn(values.color) } as CSSProperties;

  return <div className={styles.page} style={jobColor}>
    <BackToJobs />
    <header className={styles.banner}>
      <div className="flex min-h-13 min-w-0 items-center gap-3.5">
        {values.name.trim() ? <JobAvatar name={values.name} color={values.color} size="lg" />
          : <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--job)] text-[var(--job-ink)]"><BriefcaseBusiness className="size-5" /></span>}
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[1.8125rem]">Add a job</h1>
          <p className="mt-1.5 text-pretty text-sm leading-5 text-[var(--muted-strong)]">{NEW_JOB_INTRO} <GuideButton inline guide="job" /></p>
        </div>
      </div>
    </header>

    <form action={formAction} onSubmit={onSubmit} aria-label="Add a job" className={styles.columns}>
      <input type="hidden" name="color" value={values.color} />
      {values.payFrequency === "monthly" && <input type="hidden" name="payMonthDay" value={values.payMonthDay ?? "1"} />}
      {values.payFrequency !== "monthly" && values.payFrequency !== "none" && <input type="hidden" name="payAnchorDate" value={values.payAnchorDate ?? ""} />}
      <div ref={cards} className={styles.cards} onFocus={(event) => { const card = event.target.closest("[data-card]"); if (card) setActive(STUB_PARTS[card.id] ?? null); }}>
        <JobCards isNew payNew={payNew} values={values} pay={pay} errors={state.fieldErrors ?? {}} today={today} change={(_card, changes) => show(changes)} />
      </div>
      <div className={styles.finish}>
        <aside aria-label="What this job pays" className={styles.finishStub}><PayStub {...stub} active={active} onGo={goToCard} /></aside>
        <FormError message={state.message} />
        <Button type="submit" disabled={pending} data-guide-on={ready || undefined} className="h-12 w-full sm:h-12"><PendingLabel pending={pending} label="Create job" pendingLabel="Creating…" /></Button>
        <GuideTip guide="job" step="save" title="That's all it needs" text="Hours and pay period can wait. Add them now, or any time later." />
        {!ready && <p className="text-pretty text-center text-[13px] leading-5 text-[var(--muted-foreground)]">Deductions and Google Calendar come next, on the job&apos;s page.</p>}
      </div>
    </form>

    <StubBar {...stub} color={jobColor} onGo={goToCard} />
  </div>;
}
