"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import { useDisplay } from "@/components/display-provider";
import { niceAxisTicks } from "@/lib/chart-ticks";
import styles from "./admin.module.css";

type Trend = { id: string; title: string; period: string; unit: [one: string, many: string]; data: { key: string; count: number }[]; each: (day: string) => string };

/**
 * The two trends of the admin overview. Each figure is also the button that
 * draws its chart, so the numbers and the drawing are one card. A mouse, a
 * finger or the arrow keys run along the bars, and the line above them says
 * what each one holds. The same numbers are in a hidden table for screen
 * readers.
 */
export function UsageTrends({ shifts, signups }: { shifts: Trend["data"]; signups: Trend["data"] }) {
  const { dayLabel } = useDisplay();
  const [shown, setShown] = useState(0);
  /** The bar pointed at; null when none is. */
  const [at, setAt] = useState<number | null>(null);
  const trends: Trend[] = [
    { id: "shifts", title: "Shifts added", period: "Last 30 days", unit: ["shift", "shifts"], data: shifts, each: (day) => `on ${day}` },
    { id: "signups", title: "Sign-ups", period: "Last 12 weeks", unit: ["sign-up", "sign-ups"], data: signups, each: (day) => `in the week of ${day}` },
  ];
  const trend = trends[shown];
  const { data, unit } = trend;
  const label = (index: number) => dayLabel(data[index].key, "MMM d");
  const said = (index: number) => <><b>{data[index].count} {unit[data[index].count === 1 ? 0 : 1]}</b> {trend.each(label(index))}</>;
  const ticks = niceAxisTicks(Math.max(...data.map((bucket) => bucket.count)), 1);
  const top = ticks[ticks.length - 1];
  const best = data.reduce((most, bucket, index) => (bucket.count > data[most].count ? index : most), 0);

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(data.length - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * data.length))));
  }

  return <section aria-label="Usage" className={`${styles.card} ${styles.flush} ${styles.trends}`}>
    <div className={styles.measures}>
      {trends.map(({ id, title, period, data: buckets }, index) => <button key={id} type="button" aria-pressed={index === shown} onClick={() => { setShown(index); setAt(null); }} className={styles.measure}>
        <b>{title}</b>
        <span className={styles.figure}>{buckets.reduce((sum, bucket) => sum + bucket.count, 0)}</span>
        <span className={styles.small}>{period}</span>
      </button>)}
    </div>

    <figure className={styles.chart}>
      <figcaption className={styles.said}>
        <span className="sr-only">{trend.title} {trend.id === "shifts" ? "per day" : "per week"}, {trend.period.toLowerCase()}, in UTC.</span>
        {at !== null ? <span>{said(at)}</span> : data[best].count > 0 ? <span>Busiest: {said(best)}</span> : <span>Nothing in this time.</span>}
        <span aria-hidden="true" className="ml-auto text-xs">{trend.id === "shifts" ? "Per day" : "Per week"}, UTC</span>
      </figcaption>
      <div className={styles.plotRow}>
        <div aria-hidden="true" className={styles.axis}>
          <span>{top}</span>
          {ticks.map((tick) => <span key={tick} style={{ bottom: `${tick / top * 100}%` }}>{tick}</span>)}
        </div>
        <div className={styles.plot} onPointerMove={follow} onPointerLeave={() => setAt(null)} onPointerCancel={() => setAt(null)}>
          <div aria-hidden="true" className={styles.lines}>{ticks.map((tick) => <i key={tick} style={{ bottom: `${tick / top * 100}%` }} />)}</div>
          {/* Keyed, so the bars of the other figure rise again. */}
          <div key={trend.id} aria-hidden="true" data-at={at === null ? undefined : ""} className={styles.bars}>
            {data.map((bucket, index) => <i key={bucket.key} data-on={index === at ? "" : undefined} style={{ "--h": bucket.count ? `max(3px, ${bucket.count / top * 100}%)` : "0", "--i": index } as CSSProperties} />)}
          </div>
          <input type="range" min={0} max={data.length - 1} value={at ?? data.length - 1} aria-label={`${trend.title}, ${trend.period.toLowerCase()}`}
            aria-valuetext={`${data[at ?? data.length - 1].count} ${unit[data[at ?? data.length - 1].count === 1 ? 0 : 1]} ${trend.each(label(at ?? data.length - 1))}`}
            onChange={(event) => setAt(Number(event.target.value))} onBlur={() => setAt(null)} />
        </div>
        <div aria-hidden="true" className={styles.dates}>{[0, Math.floor((data.length - 1) / 2), data.length - 1].map((index) => <span key={index}>{label(index)}</span>)}</div>
      </div>
      {/* A table ignores the clipped height of sr-only, so the box around it takes it. */}
      <div className="sr-only"><table>
        <caption>{trend.title}, {trend.period.toLowerCase()}, UTC</caption>
        <thead><tr><th scope="col">Starting</th><th scope="col">{unit[1]}</th></tr></thead>
        <tbody>{data.map((bucket, index) => <tr key={bucket.key}><td>{label(index)}</td><td>{bucket.count}</td></tr>)}</tbody>
      </table></div>
    </figure>
  </section>;
}
