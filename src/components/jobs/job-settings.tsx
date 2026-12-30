"use client";

import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardClock, Wallet } from "lucide-react";
import { updateJobDetails } from "@/app/actions/work";
import { textOn } from "@/components/calendar/item-style";
import { JobAdded } from "@/components/guide/job-added";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import { JobDeductions } from "@/components/jobs/job-deductions";
import type { EditorJob } from "@/components/jobs/job-editor";
import { JobCards, STUB_PARTS, StubBar, goToCard, useCardScroll, useJobValues, type DetailCard } from "@/components/jobs/job-fields";
import styles from "@/components/jobs/job-settings.module.css";
import { JobAvatar } from "@/components/jobs/job-summary";
import { PlannedPay } from "@/components/jobs/planned-pay";
import { PayStub } from "@/components/jobs/pay-stub";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import { AutoSaveProblem, AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import type { FormValues } from "@/lib/auto-saver";
import { payOfJob, type PaySnapshot } from "@/lib/earnings";
import { PAY_FIELDS, jobFormValues, postedJobValues, sameFieldValue, scheduleOfValues } from "@/lib/form-values";
import type { OlderPay } from "@/lib/planned-pay";
import { useDropParams } from "@/lib/use-drop-params";
import { cn } from "@/lib/utils";

/**
 * A job's pay and settings: its banner, a card for each thing it is set to, and
 * a pay stub beside them that follows every change as it is typed. There is no
 * Save button: a pick saves at once and typing after a pause or when the field
 * is left (`useAutoSave`). A save sends only the fields that changed, and one
 * changed elsewhere is shown here if nobody has touched it. The field names are
 * the contract of `updateJobDetails` and of `/jobs/[id]/values`.
 *
 * `justAdded` is the account's first job, created a moment ago: the page says
 * what comes next until it is put off.
 *
 * `olderPay` are the planned shifts still at other pay than the job is saved with.
 *
 * `children` are the cards that save on their own (Google Calendar, archiving).
 */
export function JobSettings({ job, shifts, today, payNew, justAdded, olderPay, children }: { job: EditorJob; shifts: number; today: string; payNew: boolean; justAdded: boolean; olderPay: OlderPay[]; children: ReactNode }) {
  const { values, figures, latest, show } = useJobValues(() => jobFormValues(job));
  const [edited, setEdited] = useState<DetailCard>("details");
  const { state, pending, queued, schedule, flush, retry } = useAutoSave(updateJobDetails, () => {
    const form = new FormData();
    form.set("id", job.id);
    for (const [name, value] of Object.entries(postedJobValues(latest.current))) form.set(name, value);
    return form;
  }, {
    always: ["id"],
    groups: [PAY_FIELDS],
    same: sameFieldValue,
    latest: `/jobs/${job.id}/values`,
    onLatest: (names, fresh) => {
      // Only the fields named: the rest may hold something typed since.
      show(Object.fromEntries((PAY_FIELDS.some((name) => names.includes(name)) ? [...new Set([...names, ...PAY_FIELDS])] : names).flatMap((name) => (name in fresh ? [[name, fresh[name]]] : []))));
    },
  });
  const { cards, active, setActive } = useCardScroll();
  const [added, setAdded] = useState(justAdded);
  useDropParams("saved", justAdded);

  function change(card: DetailCard, changes: FormValues, delay: number) {
    setEdited(card);
    show(changes);
    schedule(delay);
  }

  const name = values.name.trim() || "Untitled job";
  const savedPay = payOfJob(job);
  const pay: PaySnapshot = { ...savedPay, hourlyRateCents: figures.rate, taxRateBasisPoints: figures.tax };
  const stub = { name, pay, limitMinutes: figures.limit, schedule: scheduleOfValues(values), today };
  const status = (card: DetailCard) => edited === card && <AutoSaveStatus state={state} pending={pending} queued={queued} />;
  const problem = (card: DetailCard) => edited === card && state.message && <div className="mt-4"><AutoSaveProblem state={state} pending={pending} retry={retry} /></div>;
  const color = { "--job": values.color, "--job-ink": textOn(values.color) } as CSSProperties;

  return <div className={styles.page} style={color}>
    <BackToJobs />
    {added && <JobAdded id={job.id} name={name} onLater={() => setAdded(false)} />}
    <header className={styles.banner}>
      <div className="flex min-h-13 min-w-0 items-center gap-3.5">
        <JobAvatar name={name} color={values.color} size="lg" />
        <h1 className="min-w-0 font-display text-2xl font-semibold leading-[1.1] tracking-[-0.035em] wrap-anywhere sm:text-[1.8125rem]">{name}</h1>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {added ? null : shifts === 0
          ? <Link href={`/shifts/new?jobId=${encodeURIComponent(job.id)}`} className={cn(buttonVariants(), "sm:h-10")}>Plan your first shift</Link>
          : <IntentLink href={`/shifts?job=${job.id}`} className={cn(buttonVariants({ variant: "outline" }), "sm:h-10")}><ClipboardClock className="size-4" aria-hidden="true" />Shifts</IntentLink>}
        {stub.schedule && <IntentLink href={`/pay-periods?job=${job.id}`} className={cn(buttonVariants({ variant: "outline" }), "sm:h-10")}><Wallet className="size-4" aria-hidden="true" />Paychecks</IntentLink>}
      </div>
    </header>

    <div className={styles.columns}>
      <div ref={cards} className={styles.cards} onFocus={(event) => { const card = event.target.closest("[data-card]"); if (card) setActive(STUB_PARTS[card.id] ?? null); }}>
        <div className="contents" onBlur={flush} onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) flush(); }}>
          <JobCards payNew={payNew} values={values} pay={pay} errors={state.fieldErrors ?? {}} today={today} change={change} status={status} problem={problem}
            underTax={<JobDeductions jobId={job.id} deductions={job.job_deductions} hourCents={figures.rate} taxBasisPoints={figures.tax} />}
            underPay={<PlannedPay jobId={job.id} name={name} pay={savedPay} older={olderPay} today={today} unsaved={figures.rate !== savedPay.hourlyRateCents || figures.tax !== savedPay.taxRateBasisPoints} />} />
        </div>

        {children}
      </div>

      <aside aria-label="What this job pays" className={styles.side}><PayStub {...stub} active={active} onGo={goToCard} /></aside>
    </div>

    <StubBar {...stub} color={color} onGo={goToCard} />
  </div>;
}
