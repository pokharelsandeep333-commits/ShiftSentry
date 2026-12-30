export type DeductionSnapshot = { name: string; rateBasisPoints: number };
export type PaySnapshot = {
  hourlyRateCents: number;
  taxRateBasisPoints: number;
  deductions: DeductionSnapshot[];
};
export type Earnings = { grossCents: number; taxCents: number; deductionCents: number; netCents: number };

export function parseMoneyToCents(value: string) {
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const dollars = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

export function parsePercentToBasisPoints(value: string) {
  const match = value.trim().match(/^(\d{1,3})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const total = whole * 100 + fraction;
  return total <= 10_000 ? total : null;
}

/** Made once: making one takes far longer than using it, and a page writes hundreds of amounts. */
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatCents(cents: number) {
  return dollars.format(cents / 100);
}

export function calculateEarnings(minutes: number, snapshot: PaySnapshot): Earnings {
  const workedMinutes = Math.max(0, Math.floor(minutes));
  const grossCents = Math.round((workedMinutes * snapshot.hourlyRateCents) / 60);
  const taxCents = Math.round((grossCents * snapshot.taxRateBasisPoints) / 10_000);
  const deductionCents = snapshot.deductions.reduce((total, deduction) => total + Math.round((grossCents * deduction.rateBasisPoints) / 10_000), 0);
  return { grossCents, taxCents, deductionCents, netCents: Math.max(0, grossCents - taxCents - deductionCents) };
}

export function totalDeductionRate(deductions: DeductionSnapshot[]) {
  return deductions.reduce((total, deduction) => total + deduction.rateBasisPoints, 0);
}

/** A job's present pay, as a shift saved now would keep it. */
export function payOfJob(job: { hourly_rate_cents: number; tax_rate_basis_points: number; job_deductions: { name: string; rate_basis_points: number }[] | null }): PaySnapshot {
  return { hourlyRateCents: job.hourly_rate_cents, taxRateBasisPoints: job.tax_rate_basis_points, deductions: (job.job_deductions ?? []).map((deduction) => ({ name: deduction.name, rateBasisPoints: deduction.rate_basis_points })) };
}

/** The whole minutes a shift is paid for, as `sync_shift_earnings_snapshot` counts them: a part of a minute is not paid. */
export function paidShiftMinutes(startsAt: Date, endsAt: Date, unpaidBreakMinutes: number) {
  return Math.max(0, Math.floor((endsAt.getTime() - startsAt.getTime()) / 60_000) - unpaidBreakMinutes);
}

/** Sum only fitting occurrences, using the same per-shift rounding as createShift. */
export function repeatPayEstimate(occurrences: readonly { fits: boolean; startsAt: string; endsAt: string }[], snapshot: PaySnapshot, unpaidBreakMinutes: number) {
  let count = 0;
  let minutes = 0;
  let netCents = 0;
  for (const occurrence of occurrences) {
    if (!occurrence.fits) continue;
    const duration = paidShiftMinutes(new Date(occurrence.startsAt), new Date(occurrence.endsAt), unpaidBreakMinutes);
    count += 1;
    minutes += duration;
    netCents += calculateEarnings(duration, snapshot).netCents;
  }
  return { count, minutes, netCents };
}
