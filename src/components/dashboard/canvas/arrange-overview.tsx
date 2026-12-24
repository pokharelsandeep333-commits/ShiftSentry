"use client";

import { useMemo, useState } from "react";
import { updateDisplay } from "@/app/actions/work";
import { DesignedDashboard } from "@/components/dashboard/dashboard-view";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { useToast } from "@/components/ui/toast-provider";
import { DESIGN_NAMES, designFor, resetDesign } from "@/lib/dashboard-design";
import { savedLayout, type Placed } from "@/lib/dashboard-layout";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { dashboardPreviewData } from "@/lib/dashboard-preview";
import type { CardId } from "@/lib/display-preferences";
import { keepForm } from "@/lib/save-failure";
import { LayoutCanvas } from "./layout-canvas";
import { stopArranging } from "./use-arranging";

/** One state of the canvas. `items` is null until a card is placed or sized for the computer: the design places them. */
export type Draft = { cards: CardId[]; items: Placed[] | null; options: DashboardOptions };

const save = keepForm(updateDisplay, ({ message }) => ({ message, savedAt: null }));

function optionsOf({ items, options }: Draft): DashboardOptions {
  return { ...options, layout: items ? savedLayout(items) : undefined };
}

const sameDraft = (a: Draft, b: Draft) => a.cards.join() === b.cards.join() && JSON.stringify(optionsOf(a)) === JSON.stringify(optionsOf(b));

/**
 * The full-screen canvas where the viewer arranges their Overview: their own
 * cards and figures, moved and sized in place. Changes stay here until Save,
 * and every one can be undone.
 */
export function ArrangeOverview({ initial, ...props }: DashboardViewProps & { initial: Draft }) {
  const { toast } = useToast();
  const [steps, setSteps] = useState([initial]);
  const [at, setAt] = useState(0);
  // The detail a card shows while it is being pulled, before the pull is a step.
  const [trial, setTrial] = useState<DashboardOptions | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const draft = steps[at];
  const options = trial ?? draft.options;

  // An account with nothing in it yet has no cards to arrange, only first
  // steps, and one without a pay schedule has no pay periods: both see samples.
  const { data } = props;
  const sampled = data.jobs.length === 0 || !data.hasAnyShift;
  const shown = useMemo(() => {
    if (!sampled && data.payPeriods.length > 0) return data;
    const sample = dashboardPreviewData(data.jobs);
    return sampled ? { ...sample, viewer: data.viewer } : { ...data, payPeriods: sample.payPeriods };
  }, [data, sampled]);

  function change(next: Draft) {
    setTrial(null);
    setProblem("");
    if (sameDraft(next, draft)) return;
    setSteps([...steps.slice(0, at + 1), next]);
    setAt(at + 1);
  }

  function move(step: number) {
    setTrial(null);
    setAt(Math.max(0, Math.min(steps.length - 1, at + step)));
  }

  async function keep() {
    setSaving(true);
    const form = new FormData();
    for (const card of draft.cards) form.append("dashboard_cards", card);
    form.set("dashboard_options", JSON.stringify(optionsOf(draft)));
    const { message } = await save({ message: "", savedAt: null }, form);
    setSaving(false);
    if (message) { setProblem(message); return; }
    toast(`${DESIGN_NAMES[designFor(options)]} layout saved`);
    stopArranging();
  }

  const reset: Draft = { ...resetDesign({ cards: draft.cards, options }), items: null };

  return <DesignedDashboard {...props} data={shown} timer={sampled ? null : props.timer} preview={{
    cards: draft.cards, options,
    render: (content) => <LayoutCanvas
      content={content} draft={draft} options={options} sampled={sampled} samplePeriods={!sampled && data.payPeriods.length === 0}
      jobCount={shown.jobs.length} recentCount={shown.recentShifts.length} nextCount={shown.upcomingShifts.length + (shown.currentShift ? 1 : 0)}
      onChange={change} onTrial={setTrial}
      changed={!sameDraft(draft, steps[0])}
      canUndo={at > 0} canRedo={at < steps.length - 1} onUndo={() => move(-1)} onRedo={() => move(1)}
      onReset={sameDraft(draft, reset) ? undefined : () => change(reset)}
      saving={saving} problem={problem} onSave={keep} onLeave={stopArranging}
    />,
  }} />;
}
