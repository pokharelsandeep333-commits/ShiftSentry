import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, ChevronRight, Clock3, Mail, OctagonAlert, ShieldCheck, type LucideIcon } from "lucide-react";
import flow from "@/components/dashboard/flow/dashboard.module.css";
import slip from "@/components/jobs/job-slips.module.css";
import "@/components/shifts/shifts.css";
import { faqItems } from "@/components/welcome/welcome-faq";
import { WelcomeJsonLd } from "@/components/welcome/welcome-json-ld";
import { SignInLink } from "@/components/welcome/sign-in-link";
import { ACCENTS } from "@/lib/accent";
import { LEGAL_CONTACT_EMAIL } from "@/lib/contact";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { EXAMPLE_COLORS, PAY_CLIMB, PAY_CLIMB_NOW, SATURDAY, SITE_JOBS, SITE_SHIFTS } from "@/lib/site-week";
import { cn } from "@/lib/utils";
import { Reveal } from "../reveal";
import { SiteFooter } from "../site-footer";
import { SiteGlass } from "../site-glass";
import { SiteNav } from "../site-nav";
import { OpenApp, SignedIn } from "../site-account";
import { SiteShell } from "../site-shell";
import { LandingMotion } from "./landing-motion";
import { OverviewSheet, Segment, WeekDays, WeeklyLimitCard } from "./overview-sheet";
import "./landing.css";

/**
 * The landing page of the new public design (Sandeep's, 2026-12-25), shown
 * instead of `WelcomeLanding` while an admin has the public pages set to "new".
 *
 * From the top:
 * - One pinned first act. The Overview stands beside the headline in a frame
 *   with the color themes in its top bar, grows to fill the window as you
 *   scroll, and its weekly limit card lets go of the page and becomes the
 *   header of a week you scroll through, shift by shift, up to one on Saturday
 *   that does not fit and is yours to drag.
 * - What the week pays, a chart that draws itself.
 * - Two rules of the app, played on its own hour track.
 * - The two jobs as the Jobs page shows them.
 * - The questions, and an ending where the glass parts in front of the Overview.
 *
 * All of it is server HTML in the app's own markup and stylesheets, so it is
 * readable before and without JavaScript. `LandingMotion` finds the moving parts
 * by `data-l`, `data-part` and `data-rule` and writes their transforms; React
 * never renders them again.
 *
 * As on the current landing, every rule stated here is one the app or the
 * database enforces (the 80% warning, the refusal past a limit, no overlap, the
 * split at midnight, a job's own limit and the pay snapshot), and the numbers
 * come from `src/lib/site-week.ts`, which its test checks against the product's
 * own arithmetic. Change the words in the same change as the rule.
 */

/** Answered elsewhere on this page: the ending says it is free and private, and the rules show midnight. */
const SHOWN_ABOVE = new Set(["Is ShiftSentry free?", "How are overnight shifts counted?", "Who can see my jobs and shifts?"]);

/** Without JavaScript the first act is one plain screen: the headline, and none of the parts the scroll moves. */
const NO_SCRIPT = ".site .act1{height:auto}.site .stage{position:relative}.site :is(.ovw,.pane,.wk,.tones,.swipe){display:none}.site .pay{margin-top:0}.site .pay .pay__drawn{clip-path:none}.site .pay .pay__step{opacity:1;margin-top:0}.site .end{height:auto;padding-bottom:7rem}.site .end__t{position:relative}.site .cur{display:none}";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = ["", "3a", "6a", "9a", "12p", "3p", "6p", "9p"];
const share = (hours: number) => `${(hours / 168 * 100).toFixed(4)}%`;
const job = (color: string) => ({ "--job": color }) as CSSProperties;

/** What happens in the week, and the share of the first act each line is up for. */
const CAPTIONS = [
  { cue: "0.3091 0.3955 .16 .16", title: "Monday.", text: "Four hours at the campus desk." },
  { cue: "0.3864 0.4682 .16 .16", title: "Tuesday.", text: "The café, four till nine." },
  { cue: "0.4591 0.5364 .16 .16", title: "Wednesday.", text: "Desk again. Thirteen hours in." },
  { cue: "0.5273 0.6045 .16 .16", title: "Friday.", text: "Sixteen of twenty. At 80% it gives you a warning." },
  { cue: "0.5955 0.6955 .16 .16", title: "Saturday?", text: "The café asks for five hours." },
];

export function SiteLanding() {
  const questions = faqItems(isGoogleCalendarEnabled()).filter(({ question }) => !SHOWN_ABOVE.has(question));
  return <SiteShell className="site-landing">
    <noscript><style>{NO_SCRIPT}</style></noscript>
    <WelcomeJsonLd faq={questions} />
    <SiteNav />
    <main>
      <FirstAct />
      <Pay />
      <Rules />
      <Jobs />
      <Questions items={questions} />
      <Ending />
    </main>
    <SiteFooter />
    {/* The band of light on the edge of a new color as it crosses the page. */}
    <i className="sheen" data-l="sheen" aria-hidden="true" />
    <LandingMotion />
  </SiteShell>;
}

/* ---- the first act ---- */
function FirstAct() {
  return <section className="act1" data-l="act" data-sc-act="pin" data-sc-span="5.4">
    {/* Where "Example week" leads: far enough into the act that the week is yours to change. */}
    <span id="week" className="act1__week" />
    <div className="stage" data-sc-stage="">
      <SiteGlass className="glass--hero" />
      <div className="win" data-l="win">
        <div className="pane" data-l="pane" aria-hidden="true" />
        <div className="ovw" data-l="view" inert aria-hidden="true"><OverviewSheet /></div>
        <div className="swipe" data-l="swipe" />
        <div className="tones" data-l="tones" role="group" aria-label="Color themes">
          {ACCENTS.map((accent) => <button key={accent.id} type="button" className="tone" data-tone={accent.id} aria-label={`${accent.label} theme`} style={{ "--c": "surfaces" in accent ? DOT[accent.id] : accent.light } as CSSProperties}>
            <i aria-hidden="true" /><span aria-hidden="true"><b>{accent.label}</b></span>
          </button>)}
        </div>
        <p className="sr-only" aria-live="polite" data-l="tone-said" />
      </div>
      <div className="wrap copy">
        {/* `.welcome-page` brings the current landing's variables to its own headline block, used here as it is. */}
        <div className="hero__copy welcome-page" data-l="hero">
          <h1 className="hero-title font-display text-[2.3rem] font-bold leading-[1.02] sm:text-[3.1rem] lg:text-[3.75rem] 2xl:text-[4.25rem]">
            <span className="hero-line block"><span>Every job, <Glyph icon={BriefcaseBusiness} order={0} /></span></span>
            <span className="hero-line block"><span>every shift, <Glyph icon={Clock3} order={1} /></span></span>
            <span className="hero-line block text-[var(--primary)]"><span>under your <Glyph icon={ShieldCheck} order={2} /> limit.</span></span>
          </h1>
          <p className="hero-fade mt-6 max-w-[27rem] text-[15px] leading-7 text-[var(--muted-foreground)] sm:text-base 2xl:max-w-[30rem] 2xl:text-[1.0625rem] 2xl:leading-8">A work hours tracker for students and anyone with more than one job. ShiftSentry warns you at 80% and refuses any shift that would push you over.</p>
          <div className="hero-fade mt-8 flex flex-wrap items-center gap-2.5">
            <GetStarted prefetch />
            <Link href="#week" prefetch={false} className="welcome-ghost inline-flex h-12 items-center whitespace-nowrap rounded-full px-5 text-sm font-semibold transition-[background-color,border-color,transform] duration-300 ease-out hover:-translate-y-0.5">Try the example week</Link>
          </div>
        </div>
        <div className="meet" data-l="meet">
          <h2 className="t">Both jobs, on one page.</h2>
          <p className="d">Hours left, money earned and what&apos;s next, already added up.</p>
        </div>
      </div>
      <ExampleWeek />
    </div>
  </section>;
}

/** Wasp and Creamy are pale or black as buttons; their dots show the color people know them by. */
const DOT: Record<string, string> = { wasp: "#facc15", cream: "#8a6038" };

/* The same icons and size as the current headline. */
function Glyph({ icon: Icon, order }: { icon: LucideIcon; order: number }) {
  return <span aria-hidden="true" className="hero-glyph" style={{ "--glyph-order": order } as CSSProperties}><Icon strokeWidth={2.6} /></span>;
}

function GetStarted({ prefetch }: { prefetch?: boolean }) {
  const look = "welcome-pill group inline-flex h-12 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full pl-5 pr-1.5 text-[15px] font-semibold transition-transform duration-300 ease-out hover:-translate-y-0.5 active:translate-y-px";
  const disc = <span className="pill-disc grid size-9 place-items-center rounded-full"><ArrowUpRight className="size-4" strokeWidth={2.25} /></span>;
  return <SignedIn visitor={<SignInLink href="/login?mode=signup" prefetch={prefetch} className={look}>Get started{disc}</SignInLink>}>
    <OpenApp className={look}>Open app{disc}</OpenApp>
  </SignedIn>;
}

function ExampleWeek() {
  return <div className="wk" data-l="week">
    <div className="dock" data-l="dock" aria-hidden="true">
      <WeeklyLimitCard badgeClass="dk-badge" badge={<b data-l="percent">80% of limit</b>} amount={<span data-l="hours">16h</span>} left="0h logged" right={<span data-l="scheduled">16h scheduled</span>} remainingLabel={<span data-l="left-label">Remaining</span>} remaining={<span data-l="left">4h</span>} upcoming={<span data-l="count">4</span>} facts={{ "data-l": "facts" }}>
        {[0, 1, 2, 3, 4].map((index) => <Segment key={index} />)}
      </WeeklyLimitCard>
    </div>
    <div className="tot" data-l="total" aria-hidden="true"><span>Take-home this week</span><b data-l="total-net">$0.00</b></div>

    <div className="lane shift-log" data-l="lane">
      <div className="tl" data-l="track">
        <div className="tl__h" aria-hidden="true">
          {DAYS.flatMap((day, index) => HOURS.map((hour, part) => <span key={`${day}${hour}`} style={{ left: share(index * 24 + part * 3) }} data-day={part ? undefined : ""} data-minor={part % 2 ? "" : undefined}>{part ? hour : `${day} ${21 + index}`}</span>))}
        </div>
        <div className="track-lane tl__l">
          {[...SITE_SHIFTS, SATURDAY].map((shift) => <i key={shift.from} className="ghost" style={{ left: share(shift.from), width: share(shift.to - shift.from), ...job(SITE_JOBS[shift.job].color) }} />)}
          {SITE_SHIFTS.map((shift, index) => <span key={shift.from} className="track-shift" data-shift={index} aria-hidden="true" style={{ left: share(shift.from), ...job(SITE_JOBS[shift.job].color) }}><span className="track-shift-label">{SITE_JOBS[shift.job].name}</span></span>)}
          <span className="track-shift sat" data-l="saturday" style={job(EXAMPLE_COLORS.cafe)}>
            <span className="track-shift-label" data-l="saturday-name">River café</span>
            <span className="track-handle" data-edge="start" role="slider" tabIndex={0} aria-label="Start time" aria-valuemin={0} aria-valuemax={1440} aria-valuenow={600} />
            <span className="track-handle" data-edge="end" role="slider" tabIndex={0} aria-label="End time" aria-valuemin={0} aria-valuemax={1440} aria-valuenow={900} />
          </span>
        </div>
      </div>
      <div className="now" data-l="now" aria-hidden="true"><b data-l="now-time">Mon 5:00 AM</b></div>
    </div>

    <div className="wrap low" data-l="low">
      <div className="caps">
        {CAPTIONS.map(({ cue, title, text }) => <div key={title} className="cap" data-sc-cue={cue}><h2 className="t">{title}</h2><p className="d">{text}</p></div>)}
        <div className="cap cap--try" data-sc-cue="0.6909 1 .1 0">
          <h2 className="t">Your turn.</h2>
          <p className="d">Pick a job, then drag either end of the shift until it fits.</p>
          <div className="job-chips" role="radiogroup" aria-label="Job">
            {SITE_JOBS.map(({ name, color }, index) => <button key={name} type="button" role="radio" aria-checked={index === 1} tabIndex={index === 1 ? 0 : -1} className="chip" data-job={index} style={job(color)}><i aria-hidden="true" />{name}</button>)}
          </div>
        </div>
      </div>
      <div className="ver shift-log" data-l="verdict" role="status">
        <p className="ver__t"><b data-l="span">10:00 AM to 3:00 PM</b><span data-l="length">5h</span></p>
        <div className="shift-check shift-check-bad" data-l="refused">
          <OctagonAlert aria-hidden="true" />
          <div><p className="font-semibold" data-l="refusal" /><p className="ver__s">Change the times, or raise the limit.</p></div>
        </div>
        <div className="ver__ok" data-l="fits" hidden>
          <p className="sum-net"><strong data-l="net">$38.72</strong><span>estimated take-home</span></p>
          <p className="sum-week"><span>This week with it</span><b data-l="week-hours">20h of 20h</b></p>
        </div>
      </div>
    </div>
  </div>;
}

/* ---- what it pays ---- */
function Pay() {
  const line = PAY_CLIMB.map(([x, y]) => [x, y] as const);
  const turn = PAY_CLIMB_NOW * 10;
  const now = [turn, line.findLast(([x]) => x <= turn)![1]] as const;
  const path = (points: (readonly [number, number])[]) => points.map(([x, y], index) => `${index ? "L" : "M"}${x},${y}`).join(" ");
  const before = [...line.filter(([x]) => x < turn), now], after = [now, ...line.filter(([x]) => x > turn)];
  const steps = [["+$44.00", 2, 0], ["+$48.40", 4, 1], ["+$44.00", 6, 0], ["+$33.00", 8, 0], ["+$38.72", 10, 1]] as const;
  return <section className="pay" id="pay" aria-label="What you take home">
    <div className="wrap">
      <Reveal className="pay__top">
        <h2 className="t">You see what you keep.</h2>
        <div className="pay__n"><b data-l="pay-net">$208.12</b><p data-l="pay-note">by Sunday, if you work what&apos;s planned</p></div>
      </Reveal>
      <div className="pay__card" data-l="pay-card" aria-hidden="true">
        <div className="pay__plot">
          <div className={cn(flow.plot, "pay__area")}>
            <div className={cn(flow.drawn, "pay__drawn")} data-l="pay-drawn">
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
                <path className={cn(flow.areaEarned, "pay__fill")} d={`${path(before)} L${turn},94 Z`} />
                <path className={cn(flow.areaPlanned, "pay__fill")} d={`${path(after)} L1000,94 L${turn},94 Z`} />
                <path className={flow.lineEarned} d={path(before)} vectorEffect="non-scaling-stroke" />
                <path className={flow.linePlanned} d={path(after)} vectorEffect="non-scaling-stroke" />
              </svg>
              {steps.map(([label, point, who], index) => {
                const [x, y] = line[point];
                return <span key={x} className={cn(flow.step, "pay__step", index > 2 && flow.stepPlanned)} data-at={x / 10} style={{ left: `${x / 10}%`, top: `calc(${y}% - 14px)` }}><i style={{ background: SITE_JOBS[who].color }} />{label}</span>;
              })}
            </div>
            <span className={cn(flow.cursor, "pay__cursor")} data-l="pay-cursor"><i /></span>
          </div>
        </div>
        <WeekDays className={cn(flow.days, "pay__days")} />
      </div>
    </div>
  </section>;
}

/* ---- two of the rules ---- */
function Rules() {
  return <section className="rules" id="how" aria-label="The rules">
    <div className="wrap">
      <article className="rule" data-rule="clash">
        <Reveal className="rule__t">
          <h2 className="t">You can&apos;t be in two places.</h2>
          <p className="d">Two shifts never overlap, even at different jobs. Back to back is fine.</p>
        </Reveal>
        <div className="rule__v shift-log" aria-hidden="true">
          <TrackHours labels={["12p", "2p", "4p", "6p", "8p", "10p"]} />
          <div className="track-lane" style={{ "--cells": 10 } as CSSProperties}>
            <span className="track-block" style={{ left: "20%", width: "30%", "--block": EXAMPLE_COLORS.desk } as CSSProperties}><i /><span>Campus desk</span></span>
            <span className="track-shift" data-l="clash" style={{ left: "50%", width: "40%", ...job(EXAMPLE_COLORS.cafe) }}><span className="track-shift-label">River café</span></span>
          </div>
          <p className="track-readout"><b data-l="clash-time">5:00 PM to 9:00 PM</b><span>4h</span><span className="track-clash clash__says" data-l="clash-says">Overlaps a shift already on this day</span></p>
        </div>
      </article>
      <article className="rule rule--flip" data-rule="night">
        <Reveal className="rule__t">
          <h2 className="t">Midnight splits the shift.</h2>
          <p className="d">Friday 10pm to Saturday 4am is two hours on Friday and four on Saturday, in your own time zone.</p>
        </Reveal>
        <div className="rule__v shift-log" aria-hidden="true">
          <TrackHours labels={["6p", "9p", "12a", "3a", "6a"]} />
          <div className="track-lane" style={{ "--cells": 12 } as CSSProperties}>
            <i className="mid" />
            <span className="track-shift" data-l="night" style={{ left: "33.333%", width: "50%", ...job(EXAMPLE_COLORS.cafe) }}><span className="track-shift-label">River café</span></span>
          </div>
          <div className="split"><p><span>Friday</span><b data-l="night-before">2h</b></p><p><span>Saturday</span><b data-l="night-after">4h</b></p></div>
        </div>
      </article>
    </div>
  </section>;
}

function TrackHours({ labels }: { labels: string[] }) {
  return <div className="track-hours">{labels.map((label, index) => <span key={label} style={{ left: `${index / (labels.length - 1) * 100}%` }}>{label}</span>)}</div>;
}

/* ---- the two jobs, as the Jobs page has them ---- */
const money = "font-display text-lg font-semibold leading-none tracking-[-0.035em] text-[var(--success-ink)]";

function Jobs() {
  return <section className="wrap jobs">
    <article className="card--wide" data-rule="slips">
      <Reveal className="card__t">
        <h2 className="t">Every job keeps its own limit, rate and tax.</h2>
        <p className="d">The campus desk stops at 12 hours even when the week has room. Raise a rate later and the shifts you already worked keep the old one.</p>
      </Reveal>
      <div className="slips__v" inert aria-hidden="true">
        <ul className={slip.slips}>
          <JobSlip initials="CD" name="Campus desk" color={EXAMPLE_COLORS.desk} keeps="$11.00" before="$12.50 before 12% tax"
            period={["$176.00", "Dec 14 –", "Dec 27", "16h worked"]} payday={<><span className={slip.quiet}>Next payday</span><b className="font-semibold text-[var(--foreground)]">Fri, Jan 1</b></>} paydayNote={["For this period", "In 7 days"]}
            week={<b className="font-semibold text-[var(--warning-ink)]">11h of 12h</b>}
            bar={<span className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-[var(--muted)]"><span className="h-full bg-[var(--warning)]" style={{ width: "66.6667%" }} /><span className="h-full bg-[var(--warning)] opacity-40" style={{ width: "25%" }} /></span>} />
          <JobSlip initials="RC" name="River café" color={EXAMPLE_COLORS.cafe} keeps="$9.68" before="$11.00 before 12% tax"
            period={["$48.40", "Dec 21 –", "Jan 3", "5h worked"]} payday={<><span className={slip.quiet}>Next payday</span><b className={money}>$135.52</b></>} paydayNote={["Fri, Dec 25", "Today"]}
            week={<b className="font-semibold text-[var(--foreground)]">5h planned</b>} />
        </ul>
      </div>
    </article>
  </section>;
}

type Slip = { initials: string; name: string; color: string; keeps: string; before: string; period: [string, string, string, string]; payday: ReactNode; paydayNote: [string, string]; week: ReactNode; bar?: ReactNode };

function JobSlip({ initials, name, color, keeps, before, period, payday, paydayNote, week, bar }: Slip) {
  return <li className="grid min-w-0">
    <span className={slip.job} style={job(color)}>
      <span className={cn(slip.head, "slip__head")}>
        <span className="grid size-12 shrink-0 place-items-center rounded-xl font-display text-base font-semibold tracking-tight text-[#121826] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]" style={{ background: color }}>{initials}</span>
        <span className="line-clamp-2 min-w-0 flex-1 font-display text-[1.1875rem] font-semibold leading-[1.22] tracking-[-0.03em]">{name}</span>
        <ChevronRight className={cn("size-5", slip.arrow)} />
      </span>
      <span className={cn(slip.shade, "slip__shade")}><span className={slip.paper}>
        <span className={cn(slip.part, "slip__part")}>
          <span className={cn("block", slip.quiet)}>You keep</span>
          <span className="flex flex-wrap items-baseline gap-x-2"><span className={cn("font-display font-semibold", slip.hour, "slip__hour")}>{keeps}</span><span className={cn("text-[15px] font-medium", slip.quiet)}>an hour</span></span>
          <span className={cn("mt-1 block", slip.quiet)}>{before}</span>
        </span>
        <span className={cn(slip.part, "slip__part")}>
          <span className={slip.line}><span className={slip.quiet}>This period</span><span className={money}>{period[0]}</span></span>
          <span className={cn(slip.line, slip.quiet)}><span>{period[1]} <span className="whitespace-nowrap">{period[2]}</span></span><span className="shrink-0">{period[3]}</span></span>
        </span>
        <span className={cn(slip.part, "slip__part")}>
          <span className={slip.line}>{payday}</span>
          <span className={cn(slip.line, slip.quiet)}><span>{paydayNote[0]}</span><span className="shrink-0">{paydayNote[1]}</span></span>
        </span>
        <span className={cn(slip.part, "slip__part")}>
          <span className="flex min-h-6.5 items-baseline justify-between gap-3"><span className="text-[var(--muted-foreground)]">This week</span>{week}</span>
          {bar}
        </span>
      </span></span>
    </span>
  </li>;
}

/* ---- the questions and the ending ---- */
function Questions({ items }: { items: ReturnType<typeof faqItems> }) {
  return <section className="sec faq wrap" id="faq" aria-labelledby="faq-title">
    <Reveal className="faq__h">
      <h2 id="faq-title" className="t">Questions, answered.</h2>
      <p className="d">Can&apos;t find yours? Send it to the person who builds ShiftSentry.</p>
      <a className="btn btn--ghost" href={`mailto:${LEGAL_CONTACT_EMAIL}`} title={LEGAL_CONTACT_EMAIL}><Mail aria-hidden="true" />Email a question</a>
    </Reveal>
    <Reveal className="faq__l" gap={60}>
      {items.map(({ question, answer }) => <details key={question} name="question"><summary>{question}<i aria-hidden="true" /></summary><p>{answer}</p></details>)}
    </Reveal>
  </section>;
}

function Ending() {
  return <section className="end" data-l="end">
    <SiteGlass className="glass--end" />
    {/* The motion puts a second Overview here, copied from the first. */}
    <div className="end__pg" data-l="end-page" inert aria-hidden="true" />
    <i className="cur cur--l" data-l="curtain-left" aria-hidden="true" /><i className="cur cur--r" data-l="curtain-right" aria-hidden="true" />
    <div className="wrap end__t" data-l="end-words">
      <Reveal className="grid justify-items-center">
        <h2 className="t">Know it fits before you say yes.</h2>
        <p className="d">Nobody else on ShiftSentry can see your shifts. It costs nothing, and it never asks for a card.</p>
        <GetStarted />
      </Reveal>
    </div>
  </section>;
}
