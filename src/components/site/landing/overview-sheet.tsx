import type { CSSProperties, ReactNode } from "react";
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, CircleQuestionMark, ClipboardClock, Drama, Menu, Moon, MoveHorizontal, PanelLeftClose, Settings, TriangleExclamationPoint, Wallet, type LucideIcon } from "lucide-react";
import { BrandGlyph } from "@/components/brand";
import capCard from "@/components/dashboard/classic/dashboard.module.css";
import flow from "@/components/dashboard/flow/dashboard.module.css";
import rail from "@/components/quiet-dashboard-shell.module.css";
import { EXAMPLE_COLORS } from "@/lib/site-week";
import { cn } from "@/lib/utils";

/**
 * The Overview as the new landing shows it: the real page's markup and its own
 * stylesheets (the Flow design, the weekly limit card, the sidebar), filled with
 * the example week and drawn once, as plain HTML. Nothing in it works or
 * hydrates; the landing puts it in an `inert`, `aria-hidden` box and moves its
 * parts (`data-part`) with the scroll.
 *
 * Being real markup, it follows light, dark and every color theme, and stays
 * sharp at any size. When the Overview's look changes, change this with it.
 */
const { desk: DESK, cafe: CAFE } = EXAMPLE_COLORS;
const muted = "text-[var(--muted-foreground)]";
const earned = "whitespace-nowrap font-medium text-[var(--success-ink)]";

export function OverviewSheet() {
  return <div className="ov shift-log" data-l="sheet">
    <i className="ov__bg" />
    <div className="ov__side" data-part="side"><Sidebar /></div>
    <div className="ov__main">
      <div className="ov__head" data-part="head">
        <TopRow />
        <div className="ov__greet">
          <div className={cn("mb-5 text-sm leading-6 sm:mb-6", muted)}><p><span className="font-medium text-[var(--foreground)]">Good morning, Maya.</span> Friday, December 25</p></div>
        </div>
      </div>
      <div className={cn(flow.frame, "ov__frame")}>
        <div className={cn(flow.withSide, "ov__with")} style={{ "--side-row": "2 / span 6" } as CSSProperties}>
          <div className={cn(flow.lead, "ov__lead")} data-part="cap">
            <WeeklyLimitCard badge="80% of limit" amount={<>16<span className={cn("ml-0.5", capCard.capUnit)}>h</span></>} left="13h logged" right="3h scheduled" remaining="4h" upcoming="1">
              <Segment width="40%" color={DESK} /><Segment width="25%" color={CAFE} /><Segment width="15%" color={DESK} />
            </WeeklyLimitCard>
          </div>
          <div data-part="climb"><PayCard /></div>
          <div data-part="recent"><RecentCard /></div>
          <aside className={cn(flow.side, "ov__aside")}>
            <div className={cn(flow.sideCards, "ov__cards")}>
              <div data-part="next"><UpNextCard /></div>
              <div data-part="payday"><PaydayCard /></div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  </div>;
}

/* ---- the weekly limit card, which the landing also uses on its own over the week ---- */
type Slot = Record<`data-${string}`, string>;
type LimitCard = { badge: ReactNode; amount: ReactNode; left: ReactNode; right: ReactNode; remaining: ReactNode; upcoming: ReactNode; children: ReactNode; remainingLabel?: ReactNode; badgeClass?: string; facts?: Slot };

export function WeeklyLimitCard({ badge, amount, left, right, remaining, upcoming, children, remainingLabel = "Remaining", badgeClass, facts }: LimitCard) {
  return <div className={capCard.root}>
    <section className={cn("premium-card min-w-0", capCard.cap, "limit")}>
      <div className={cn(capCard.capBody, "limit__body")}>
        <div className="min-w-0">
          <div className={capCard.capHeader}>
            <h2 className={capCard.capTitle}>Weekly limit</h2>
            <span className={cn("inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--card))] px-3.5 text-xs font-semibold tabular-nums text-[var(--warning-ink)]", badgeClass)}><TriangleExclamationPoint className="size-3.5" />{badge}</span>
            <p className={cn("text-sm", muted, capCard.capDescription, "limit__note")}>Logged plus scheduled hours.</p>
          </div>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className={cn("font-display font-semibold normal-nums leading-none tracking-[-0.035em]", capCard.capAmount)}>{amount}</span>
            <span className={cn("text-sm", muted)}>of 20h</span>
          </p>
          <div className="limit__bar relative mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--foreground)_7%,transparent)] shadow-inner">{children}</div>
          <div className={cn("limit__under mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs tabular-nums", muted)}><span>{left}</span><span>{right}</span></div>
        </div>
        <dl className={capCard.capFacts} {...facts}>
          <div><dt>{remainingLabel}</dt><dd>{remaining}</dd></div>
          <div><dt>Upcoming</dt><dd>{upcoming}</dd></div>
        </dl>
      </div>
    </section>
  </div>;
}

export function Segment({ width, color }: { width?: string; color?: string }) {
  return <span className="h-full rounded-full" data-seg="" style={{ width, background: color }} />;
}

/* ---- the other cards ---- */
function PayCard() {
  const steps = [[8, 75.2987, "+$44.00", DESK], [24.7857, 54.7273, "+$48.40", CAFE], [36.0952, 36.026, "+$44.00", DESK], [65.2619, 22, "+$33.00", DESK]] as const;
  return <section className={flow.card}>
    <div className={flow.head}><h2 className={cn("text-sm font-medium", muted)}>Your pay this week, Dec 21 – 27</h2><span className={flow.badge}>1 shift to go</span></div>
    <p className={flow.amount}>$136.40</p>
    <p className={flow.sub}>earned so far, <span className={flow.plan}>$169.40</span> by Sunday if you work what&apos;s planned</p>
    <div className={flow.plot}>
      <div className={cn(flow.drawn, "ov__drawn")}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
          <path className={flow.areaEarned} d="M0,94 L53.57,94 L77.38,75.3 L238.1,75.3 L267.86,54.73 L357.14,54.73 L380.95,36.03 L632.94,36.03 L632.94,94 Z" />
          <path className={flow.areaPlanned} d="M632.94,36.03 L654.76,36.03 L672.62,22 L1000,22 L1000,94 L632.94,94 Z" />
          <line className={flow.baseline} x1="0" y1="94" x2="1000" y2="94" vectorEffect="non-scaling-stroke" />
          <path className={flow.lineEarned} d="M0,94 L53.57,94 L77.38,75.3 L238.1,75.3 L267.86,54.73 L357.14,54.73 L380.95,36.03 L632.94,36.03" vectorEffect="non-scaling-stroke" />
          <path className={flow.linePlanned} d="M632.94,36.03 L654.76,36.03 L672.62,22 L1000,22" vectorEffect="non-scaling-stroke" />
        </svg>
        {steps.map(([left, top, label, color], index) => <span key={left} className={cn(flow.step, index === 3 && flow.stepPlanned)} style={{ left: `${left}%`, top: `calc(${top}% - 12px)` }}><i style={{ background: color }} />{label}</span>)}
      </div>
      <span className={flow.cursor} style={{ left: "63.2941%", "--dot": "36.026%" } as CSSProperties}><i /></span>
    </div>
    <WeekDays className={cn(flow.days, "ov__days")} today={4} todayClass={flow.today} />
    <div className={flow.foot}>
      <p>Next: <span className="font-semibold text-[var(--foreground)]">Fri 2:00 PM</span>, Campus desk, <span className={flow.plan}>+$33.00</span></p>
      <ul><li className="flex items-center gap-2 tabular-nums"><Dot color={DESK} /><span><b className="font-semibold text-[var(--warning-ink)]">11h</b> of 12h</span></li></ul>
    </div>
  </section>;
}

/** The week under a pay chart, Monday 21 to Sunday 27. */
export function WeekDays({ className, today, todayClass }: { className?: string; today?: number; todayClass?: string }) {
  return <ol className={className}>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) => <li key={day} className={index === today ? todayClass : undefined}><span>{day}</span><b>{21 + index}</b></li>)}</ol>;
}

function UpNextCard() {
  const later = [["Campus desk", "Mon, Dec 28", "9:00 AM", "4h", DESK], ["River café", "Tue, Dec 29", "4:00 PM", "5h", CAFE], ["Campus desk", "Thu, Dec 31", "10:00 AM", "4h", DESK]];
  return <div className={cn(flow.card, flow.next)}>
    <section className="@container flex min-w-0 flex-col">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">Up next</h2>
        <span className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold text-[var(--primary)] sm:min-h-8">All<ArrowUpRight className="size-3.5" /></span>
      </div>
      <div className="min-w-0 rounded-2xl border p-4 sm:p-5" style={{ borderColor: `color-mix(in srgb, ${DESK} 24%, var(--border))`, background: `linear-gradient(140deg, color-mix(in srgb, ${DESK} 14%, var(--card)), var(--card) 85%)` }}>
        <p className="flex items-center justify-between gap-3 text-sm"><span className="font-medium">Today</span><span className={cn("text-xs font-medium", muted)}>in 3h 40m</span></p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 font-display text-[clamp(1.2rem,5.5cqw,1.75rem)] font-semibold leading-tight tracking-[-0.03em] tabular-nums"><span className="whitespace-nowrap">2:00 PM</span><span className={muted}>–</span><span className="whitespace-nowrap">5:00 PM</span></p>
        <p className="mt-3 flex min-w-0 items-center gap-2 text-sm"><span className="size-2.5 shrink-0 rounded-full" style={{ background: DESK }} /><span className="min-w-0 truncate font-semibold">Campus desk</span><span className={cn("shrink-0", muted)}>· 3h</span></p>
      </div>
      <ul className="mt-2">
        {later.map(([job, day, time, length, color]) => <li key={day} className="-mx-2 grid min-h-12 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-2.5 text-sm">
          <span className="size-2 rounded-full" style={{ background: color }} />
          <span className="min-w-0"><span className="block truncate font-medium">{job}</span><span className={cn("block text-xs", muted)}>{day}</span></span>
          <span className="text-right text-xs tabular-nums"><span className="block font-semibold">{time}</span><span className={cn("block", muted)}>{length}</span></span>
        </li>)}
      </ul>
    </section>
  </div>;
}

function PaydayCard() {
  return <section className={flow.card}>
    <div className={flow.head}><h2 className={flow.title}>Payday</h2><span className={flow.link}>Periods<ArrowUpRight /></span></div>
    <ul className={flow.paychecks}>
      <li><Dot color={CAFE} /><span className="min-w-0"><b>Fri, Dec 25</b> <span className={flow.when}>today</span><small>River café</small></span><span className="text-right"><b className={cn(flow.paycheck, flow.money)}>$135.52</b></span></li>
      <li><Dot color={DESK} /><span className="min-w-0"><b>Fri, Jan 1</b> <span className={flow.when}>in 7 days</span><small>Campus desk</small></span><span className="text-right"><b className={cn(flow.paycheck, flow.plan)}>$209.00</b><small><span className={earned}>$176.00 earned</span></small></span></li>
      <li><Dot color={CAFE} /><span className="min-w-0"><b>Fri, Jan 8</b> <span className={flow.when}>in 14 days</span><small>River café</small></span><span className="text-right"><b className={cn(flow.paycheck, flow.plan)}>$135.52</b><small><span className={earned}>$48.40 earned</span></small></span></li>
    </ul>
  </section>;
}

/** What was worked before this Friday morning. It shows in a tall window, where the page has room under the pay chart. */
function RecentCard() {
  const worked = [["23", "Wed", "12:00 PM – 4:00 PM", "4h", "$44.00", "Campus desk", DESK], ["22", "Tue", "4:00 PM – 9:00 PM", "5h", "$48.40", "River café", CAFE], ["21", "Mon", "9:00 AM – 1:00 PM", "4h", "$44.00", "Campus desk", DESK], ["19", "Sat", "10:00 AM – 3:00 PM", "5h", "$48.40", "River café", CAFE], ["18", "Fri", "9:00 AM – 1:00 PM", "4h", "$44.00", "Campus desk", DESK]];
  return <section className={flow.card}>
    <div className={cn(flow.head, "mb-2")}><h2 className={flow.title}>Recent shifts</h2><span className={flow.link}>Log<ArrowUpRight /></span></div>
    <ul>
      {worked.map(([date, day, times, length, net, job, color]) => <li key={date}><span className={flow.recent}>
        <span className={flow.tile}><span>Dec</span><b>{date}</b></span>
        <span className="min-w-0"><span className="flex items-baseline gap-2 font-semibold"><Dot color={color} /><span className="min-w-0">{job}</span></span><span className={cn(flow.sub, "block tabular-nums")}>{day}, {times}</span></span>
        <span className={flow.recentHours}>{length}</span>
        <span className={cn("text-right tabular-nums", flow.money)}>{net}</span>
      </span></li>)}
    </ul>
  </section>;
}

function Dot({ color }: { color: string }) {
  return <i className={flow.dot} style={{ background: color }} />;
}

/* ---- around the cards: the sidebar and the page's top row ---- */
const tile = "relative isolate grid size-10 place-items-center justify-self-center rounded-[11px]";
const wash = "bg-[color-mix(in_srgb,var(--accent-wash,var(--primary))_var(--tint-strength,11%),var(--card))]";
const chosen = "text-[color-mix(in_srgb,var(--primary)_88%,var(--foreground))]";
const roundButton = "inline-flex size-11 shrink-0 items-center justify-center rounded-full sm:size-10 md:size-9";

function Sidebar() {
  return <div className={cn("flex w-full flex-col border bg-[var(--card)]", rail.sidebarCard)}>
    <span className={rail.panel} />
    <div className={cn("mb-4", rail.row)}>
      <span className={cn("justify-self-center rounded-xl", rail.whenOpen)}><Mark /></span>
      <span className={cn("justify-self-center rounded-xl", rail.opener)}><Mark /><MoveHorizontal strokeWidth={2.2} /></span>
      <p className={cn("font-display text-[17px] font-semibold tracking-[-0.02em]", rail.identity)}>ShiftSentry</p>
      <span className={rail.toggle}><span className={roundButton}><PanelLeftClose className="size-5" /></span></span>
    </div>
    <div className={rail.navigation}>
      <div className={rail.group}>
        <NavRow icon={ChartNoAxesCombined} label="Overview" current />
        <NavRow icon={ClipboardClock} label="Shifts" />
        <NavRow icon={CalendarDays} label="Calendar" />
        <NavRow icon={BriefcaseBusiness} label="Jobs" />
        <NavRow icon={Wallet} label="Pay periods" />
      </div>
      <div className={rail.group}><NavRow icon={Drama} label="Imposter" /></div>
      <div className={cn(rail.group, rail.foot)}><NavRow icon={Settings} /><NavRow icon={CircleQuestionMark} /></div>
    </div>
  </div>;
}

function NavRow({ icon: Icon, label, current = false }: { icon: LucideIcon; label?: string; current?: boolean }) {
  return <span className={rail.row}>
    <span className={cn(tile, current ? chosen : muted)}>{current && <span className={cn("app-nav-highlight absolute inset-0 -z-10 rounded-[11px]", wash)} />}<Icon className="size-[18px]" strokeWidth={1.8} /></span>
    {label && <span className={cn(current ? cn(wash, chosen, "font-semibold") : muted, rail.label)}>{label}</span>}
  </span>;
}

function Mark({ small = false }: { small?: boolean }) {
  return <span className={cn("grid shrink-0 place-items-center bg-[var(--primary)] text-[var(--primary-foreground)] shadow-lg shadow-[var(--primary-glow)]", small ? "size-8 rounded-xl" : "size-10 rounded-2xl")}><BrandGlyph className={small ? "size-4" : "size-5"} /></span>;
}

function TopRow() {
  return <div className="ov__top mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-2 px-4 pt-2 sm:px-6 lg:flex-nowrap lg:px-8 lg:pt-5">
    <div className="-ml-2.5 flex h-14 min-w-0 flex-1 items-center gap-1 sm:gap-2 lg:hidden">
      <span className={roundButton}><Menu className="size-5" /></span>
      <span className="flex min-w-0 items-center gap-2 font-display text-base font-semibold tracking-tight text-[var(--foreground)]"><Mark small /><span className="truncate whitespace-nowrap">ShiftSentry</span></span>
    </div>
    <p className="page-title order-last mt-1.5 min-w-0 basis-full truncate py-0.5 font-display text-[1.75rem] font-semibold leading-9 tracking-[-0.03em] lg:order-none lg:mt-0 lg:flex-1 lg:basis-0">Overview</p>
    <div className="flex h-10 flex-none items-center justify-end gap-1 sm:gap-2">
      <span className={roundButton}><Moon className="size-4" /></span>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--primary-soft)] font-display text-[13px] font-semibold tracking-[-0.02em] text-[var(--primary-ink)] md:size-9">ML</span>
    </div>
  </div>;
}
