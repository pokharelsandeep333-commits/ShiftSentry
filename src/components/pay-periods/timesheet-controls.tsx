"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";

/**
 * The period picker: choosing a period opens its timesheet. The options carry
 * the full address, so this component knows nothing about the parameters.
 * From sm it is 36px tall, as the controls beside it are. It waits the way a
 * `PickLink` does: the sheet below dims if the answer is slow.
 */
export function TimesheetPeriodPicker({ options, current, labelledBy }: { options: SelectOption[]; current: string; labelledBy: string }) {
  const router = useRouter();
  const [waiting, startWaiting] = useTransition();
  return <>
    <PremiumSelect name="period" labelledBy={labelledBy} defaultValue={current} options={options} onValueChange={(href) => startWaiting(() => router.push(href, { scroll: false }))} className="w-full sm:!h-9 sm:w-64 sm:!py-1" />
    <span hidden data-waiting={waiting || undefined} />
  </>;
}

/** Opens the browser's print dialog; the print stylesheet in globals.css strips the app shell. */
export function PrintButton() {
  return <Button type="button" variant="outline" onClick={() => window.print()}><Printer aria-hidden="true" className="size-4" />Print</Button>;
}
