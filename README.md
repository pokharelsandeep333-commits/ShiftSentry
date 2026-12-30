<div align="center">

# 🛡️ ShiftSentry

**A shift planner for people working more than one job. It tracks every shift, forecasts the week's hours and pay, and warns you before you cross a weekly limit. The limits are enforced in the app and again in Postgres, so a write that skips the app is still refused.**

<h3><a href="https://sentry.sandeeppokharel.com.np">View Live Site »</a></h3>

[![CI/CD](https://img.shields.io/github/actions/workflow/status/pokharelsandeep333-commits/ShiftSentry/ci.yml?branch=main&label=CI%2FCD&logo=githubactions&logoColor=white)](https://github.com/pokharelsandeep333-commits/ShiftSentry/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Node%2024%20alpine-2496ED?logo=docker&logoColor=white)
![CodeQL](https://img.shields.io/badge/scan-CodeQL-2F81F7?logo=github&logoColor=white)
![gitleaks](https://img.shields.io/badge/secrets-gitleaks-E05D44)
![Actions pinned](https://img.shields.io/badge/actions-SHA--pinned-2EA44F?logo=githubactions&logoColor=white)

</div>

---

## ✨ At a glance

| | |
|---|---|
| 🎯 **Problem** | Students and part-time workers juggle several jobs under a weekly hour limit. Going over is easy to miss until it has already happened, and net pay takes arithmetic nobody wants to do |
| 🧮 **What it does** | Shows logged plus scheduled hours against every cap, warns at 80%, turns red at 100%, refuses a shift that would go over, and forecasts this week's pay before the week is over |
| 🔁 **Rules enforced twice** | Weekly caps, the pay snapshot, the tax-and-deductions ceiling and the no-overlap rule live in a TypeScript helper **and** a Postgres trigger or constraint. A direct authenticated write through the API hits the same wall |
| 🕰️ **Your time, your week** | Hours count in the user's time zone and chosen week start. An overnight shift is split at local midnight, and every total (week, month, all time) is built the same way, so one shift is never worth two amounts |
| 💵 **Money without floats** | Cents and basis points as integers end to end. Input is parsed with dedicated helpers, never `parseFloat` |
| 🧪 **Tested at every layer** | More than 80 TypeScript test files and tests for the maintenance scripts, plus more than 50 SQL suites that apply every migration to a throwaway Postgres and attack the triggers, policies and grants directly. A browser suite then clicks through the finished app on a computer and a phone screen, from the public pages and a first sign-in to a saved, paid shift and the admin area |
| 🚀 **Merge is deploy** | Six required checks gate `main`. A merge builds an immutable image, applies migrations, promotes it to `stable`, and the server pulls it within five minutes |

## 📸 Screens

<div align="center">

<img src="docs/screenshots/landing.webp" alt="ShiftSentry landing page on pale blue striped glass: the headline 'Every job, every shift, under your limit' with an icon after each line, beside the app's Overview in a glass frame with eight color themes to try along its top" width="92%" />

<sub><b>Landing page.</b> Public. The dots above the Overview try each color theme on the whole page.</sub>

<br /><br />

<img src="docs/screenshots/landing-week.webp" alt="The landing page's example week: a five hour River café shift on Saturday, drawn in red on an hour track, takes the week to 21 of 20 hours, and a card says it is over the 20h weekly limit" width="92%" />

<sub><b>Example week.</b> Further down the same page. Drag the ends of the Saturday shift until it fits; the limit and the pay follow.</sub>

<br /><br />

<img src="public/welcome/dashboard-desktop-blue-light-2x.webp" alt="ShiftSentry dashboard with sample data: 16 of 20 weekly hours at the 80% warning, this week's pay climbing a step with each shift to $136.40 earned, a dashed line up to $169.40 after the planned Friday shift, and beside it the next shifts and paydays" width="92%" />

<sub><b>Overview.</b> The weekly limit at its 80% warning, this week's pay (solid for what is earned, dashed for what the planned shifts will add), and what comes next beside it.</sub>

<br /><br />

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/shifts.webp" alt="Shifts page with its weeks stacked as cards, this week in front: four shifts with their hours and pay, $136.40 earned and $33.00 to come, a note for the week and a Copy to next week button" /><br /><sub><b>Shifts.</b> Weeks as a deck of cards, this week in front, with its pay split into earned and still to come.</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/calendar.webp" alt="Calendar week view with each shift as a block in its job's color, a line at the current time, and the week's 16 hours and pay beside its dates" /><br /><sub><b>Calendar.</b> The same week by the hour, each job in its own color.</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/jobs.webp" alt="Jobs page with two jobs drawn as pay slips: what an hour leaves after tax, this pay period so far, the next payday, and this week against the job's limit" /><br /><sub><b>Jobs.</b> A pay slip per job, down to this week against its own limit.</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/pay-periods.webp" alt="Pay periods page: the next paycheck as a pay stub with hours, gross, tax and take-home, and a timeline of which work pays on which day" /><br /><sub><b>Pay periods.</b> The next paycheck, and which work pays when.</sub></td>
</tr>
</table>

<br />

<img src="public/welcome/dashboard-mobile-blue-light-2x.webp" alt="The same ShiftSentry dashboard on a phone, with the weekly limit, this week's pay and a floating glass tab bar at the bottom" width="30%" />
&nbsp;&nbsp;&nbsp;
<img src="docs/screenshots/login.webp" alt="ShiftSentry sign-in box with email, Google and GitHub options, in front of a large watch dial on pale blue striped glass" width="60%" />

<sub><b>Phone layout</b>, with a floating glass tab bar that folds to icons as you scroll, and <b>sign-in</b> (email, Google or GitHub).</sub>

</div>

> [!NOTE]
> Every picture shows made-up sample data. The two Overview pictures come from the app's built-in preview mode, which runs when no Supabase credentials are set, and the other app pages from a throwaway database with a made-up person in it. No real user data appears anywhere in this repository. The public pages are shown in the design visitors get by default; an admin can switch them back to the previous one.

## 🧰 Features

| | Feature | What it does |
|---|---|---|
| 💼 | **Multiple jobs** | Each job has its own color, pay rate, tax and deductions, weekly cap and payday schedule. Its card shows what an hour leaves, the pay period so far and this week against the cap. Archiving preserves its shifts. Your first job and first shift are guided one tip at a time, on the real pages, and **Show me how** or Help opens a guide again |
| ⚠️ | **Weekly limits** | A default cap across all jobs, optional break-period caps, and per-job caps. Archived-job shifts still count toward the global cap. For a weekly repeat, the editor shows how many shifts fit, their estimated net and why any dates would be skipped. A week that is already over can still be fixed: an edit is refused only when it adds time there |
| ✍️ | **Shift editor** | Type the times or drag them on a day track, and repeat a shift weekly for up to 12 weeks. Limits and overlaps are checked as you fill it in, and a refused save keeps what you entered |
| 💰 | **Earnings** | Gross, tax, deductions and net for this week, last week, this month, the last 3 or 6 months, year to date, all time or a custom span. The Overview shows this week's pay climbing shift by shift |
| 💵 | **Pay periods** | The next paycheck as a pay stub, with the days it covers, hours, gross, tax and deductions, and estimated take-home. **Which work pays when** lines up each job's pay periods with their paydays, and picking one shows its paycheck. Below them, every paycheck by the month it arrives in |
| 🧾 | **Honest history** | A shift remembers the rate it was worked at, so a later raise never reprices past work |
| ☕ | **Unpaid breaks** | Give a job its usual unpaid break of 15, 30, 45 or 60 minutes and new shifts start with it; any shift can have its own. It comes off the hours, the pay and the weekly limits alike, and shifts already saved stay as they are |
| ⏱️ | **Clock in / out** | Start a timer when the shift starts and stop it on any device. On a phone, the plus button does it from any page. Clocking in during a planned shift adopts it, and stopping logs the real times through the same rules as a typed-in shift |
| 🗓️ | **Calendar** | Week and month views show overnight shifts on both days and mark clashes, with the range's hours and pay beside its dates. Click a shift for a card with its time and pay, **Edit** and **Next week**, or an empty half hour (or a day on a phone) to start a shift at that time |
| 🔗 | **Google Calendar** *(optional)* | Read-only. Shows your events beside your shifts, warns when a new shift clashes, and can turn matching events into shifts for jobs that opt in, by title keywords, event color or a whole calendar. An invite counts once you accept it, and a shift you typed stays as you typed it. Connecting a different Google account keeps the shifts already synced. Nothing is ever written to Google |
| 📝 | **Shift log** | Weeks stand as a deck of cards with this week in front, and scrolling turns one week at a time. Close a week to see them all as a short list, or zoom out to a month or a year. Each week's pay is split into earned and still to come. Filterable by job and by worked or upcoming, with a note per week. **Copy to next week** previews which shifts fit before copying them, and a deleted shift can be taken back for a few seconds. Saving a shift returns to the page and filters you came from |
| 🕒 | **Date and time** | Choose named dates, MM/DD/YYYY, DD/MM/YYYY or ISO dates, a 12- or 24-hour clock, and hours with minutes or decimal hours. These display choices sync across devices and leave calculations and CSV values unchanged |
| 🎛️ | **Dashboard** | The Overview keeps your next shifts and paydays beside your pay as you scroll on a computer (the Flow design). Settings also has Classic, Clean and Bold, and an **Arrange** button: your own Overview on a full-screen canvas, where you drag the nine cards into place, pull their edges to size them and hide the ones you don't need. Each design keeps a layout of its own. A taller list shows more shifts, phones keep an order of their own, and nothing changes until you save. A running shift clock always stays on the page |
| 📋 | **Timesheets** | One pay period day by day, with per-job totals, a weekly-cap check and a CSV download |
| 📊 | **Earnings report** | The Report tab on **Pay periods**: hours and estimated take-home by month for every active job, with year totals, a CSV download and a print layout |
| 🎉 | **Your year in shifts** | A year told full screen in a few parts: hours, days, estimated take-home, the biggest week, the longest shift and the top job. Every dot is an hour worked, and the same dots move from part to part. Linked from the Overview around New Year, and for any year from the Report tab |
| 🏅 | **Milestones** | A small card on the Overview for the 10th or 100th shift, 500 hours, or the best week ever, shown once until it is closed |
| 🔑 | **Password reset** | **Forgot password?** on the sign-in box emails a reset link that opens a page to choose a new password; **Settings → Password** changes it after checking the current one. Passwords go from the browser straight to Supabase Auth, and other devices are signed out afterwards |
| 📨 | **Email links that survive scanners** | Reset and sign-up emails open `/auth/confirm`, which spends the one-time token only when the reader presses its button, so mail scanners that open links first can't use it up. The links work on any device |
| 🤖 | **Bot check** | With a Cloudflare Turnstile site key set, password sign-in, sign-up, forgot password and change password carry a Turnstile token that Supabase Auth checks. Mostly invisible; Google and GitHub sign-in are untouched |
| 🖼️ | **Profile photo** *(optional)* | Cropped to a small square and re-encoded, which drops location and other embedded details. Only you see it |
| 🔒 | **Account rights** | Versioned Terms with a 16+ confirmation, a JSON export of your own data, and confirmed permanent deletion from `/account` |
| 🛠️ | **Admin area** | Usage totals, users, audit log, health, integrations, announcements, game moderation, and which of two designs the public pages wear. It never shows job names, shift times or note contents |
| 📱 | **Every screen, installable** | Fits phones from 320 pixels wide, tablets, laptops and large monitors, with a floating glass tab bar on phones, light and dark modes, eight color themes (blue by default), keyboard-accessible controls, and an installable app with an offline page |
| 🎭 | **Imposter** | A small party word game for friends, with QR-code and link invites, built on Supabase Realtime. A room is deleted 30 days after its game ended |

In **Settings → Break periods**, enter inclusive local dates and a cap across all jobs. A workweek uses the break cap when its first day falls in that range. For a Monday-start week and a break from Wednesday, December 16 through Monday, January 4, the week starting December 14 uses the default cap and the week starting January 4 uses the break cap. Individual job caps still apply. If adding, editing or deleting a break would leave any weeks over their new cap, Settings lists the affected weeks and asks for confirmation. Existing shifts stay on the schedule.

## 🗺️ Architecture

```mermaid
flowchart LR
    user([🌍 Visitor])

    subgraph cf["☁️ Cloudflare"]
        edge["Edge: TLS, proxy, DNS"]
    end

    subgraph home["🗄️ SandeepCloud VM · no open ports"]
        cfd[cloudflared]
        nginx["Nginx :443"]
        app["ShiftSentry container<br/>Next.js standalone · non-root"]
        wt["Watchtower<br/>every 5 min"]
    end

    subgraph sb["🟢 Supabase"]
        auth[Auth<br/>email · Google · GitHub]
        pg[("Postgres<br/>RLS · triggers · RPCs")]
        rt[Realtime]
    end

    google["📅 Google Calendar API<br/>read-only scopes"]
    hub[(Docker Hub)]

    user -->|HTTPS| edge
    cfd ==>|outbound tunnel| edge
    edge -.->|requests come back down the tunnel| cfd
    cfd --> nginx --> app
    app -->|"publishable key · user's cookie"| pg
    app -->|"secret key · Prisma · admin only"| pg
    app --> auth
    app -.->|server to server| google
    user -.->|game updates| rt
    wt -->|"pull :stable"| hub
    wt -.->|recreate| app
```

- **The server has no inbound ports.** `cloudflared` dials out to Cloudflare and visitors' requests come back down that connection to Nginx. The host itself is built from code in [SandeepCloud-IaC](https://github.com/pokharelsandeep333-commits/SandeepCloud-IAC).
- **Three database paths, kept apart on purpose:**

| Path | Key | Used for |
|---|---|---|
| `createServerSupabaseClient()` | publishable, bound to the user's cookie | **Every user-facing read and write.** Row Level Security scopes each row to its owner |
| `createAdminSupabaseClient()` | `SUPABASE_SECRET_KEY` | Auth admin calls (ban, sign out, password reset, delete user), account deletion, admin-role sync |
| `prisma` | `DATABASE_URL` | Admin area: audit events, user lookups and counts, support notes, announcements, game moderation, the public site's design, platform stats |

The public pages also read one value, which design to wear (`src/lib/public-design.ts`), with the publishable key and no cookie. It is the same for every visitor and is kept in server memory for a minute.

The last two paths in the table bypass RLS, so they are server-only and never imported into a client component. When an RLS query is awkward, the policy gets fixed instead.

### 🔁 One rule, two layers

```mermaid
flowchart LR
    form([Shift form]) --> action["Server Action<br/>Zod + TypeScript helper"]
    action -->|insert| trig{{"Postgres triggers<br/>and constraints"}}
    api([Direct API call<br/>with a user's token]) -->|insert| trig
    trig -->|passes| row[(shifts)]
    trig -->|breaks a rule| reject[❌ Refused]
```

| Rule | In the app | In Postgres |
|---|---|---|
| Weekly hour caps (global, break period and per job) | `src/lib/limit-check.ts`, `src/app/actions/work.ts` | `enforce_shift_weekly_limits` trigger |
| Pay rate frozen onto the shift | `src/lib/earnings.ts` | `shifts_sync_earnings_snapshot` trigger |
| Tax plus deductions can't exceed 100% | `checkCombinedRate` in `work.ts` | `enforce_job_compensation_rate` trigger on jobs and deductions |
| No overlapping shifts | `src/lib/limit-check.ts` | `shifts_no_overlap` exclusion constraint |
| An unpaid break is shorter than its shift, and off its hours, pay and limits | `src/lib/unpaid-break.ts`, `src/lib/time.ts` | `enforce_shift_weekly_limits` trigger, `paid_minutes_within` function |
| Latest Terms accepted before any write | server guards | `require_current_legal_agreement` trigger |
| At most 100 jobs, 20 deductions per job, 20,000 shifts, 5,000 week notes and 500 break periods per account | the database's own message is shown | `enforce_row_limit` triggers |
| A disabled account stops writing at once | `src/lib/auth.ts` redirect | restrictive `is_account_enabled()` policies |

The database refuses each of these under a code of its own (`supabase/migrations/20261223200000_refusal_codes.sql`), and the app goes by the code, never by the wording (`src/lib/refusal.ts`). More than 70 cases of limits, overlaps, clock changes, unpaid breaks and pay sit in one list, SQL suite 46. That suite plays them against the triggers, and `src/lib/shared-rules.test.ts` plays the same ones against the TypeScript copies.

The user-local week start is written out in more than one place, and the copies must match: `weekStartFor()` in `src/lib/time.ts`, the `enforce_shift_weekly_limits` trigger, and the `change_break_period` and `shift_week_count_before` functions. Unit tests pin the TypeScript copy, and SQL suites pin the trigger and `change_break_period`.

Every page that adds up pay reads its shifts through `src/lib/shifts-read.ts`, in pages of 1,000, so a long history is never cut short. The Overview's older months come added up from Postgres (`shift_month_totals`), one figure per job and month. `src/lib/period-totals.test.ts` and SQL suite 42 run the same cases, so the two calculations have to agree to the cent.

## 🔄 CI/CD pipeline

```mermaid
flowchart LR
    pr([🔀 Pull request<br/>or push to main]) --> leaks[🔐 Secret scanning]
    leaks --> quality[✅ Application quality]
    leaks --> sql[🗄️ Database rule tests]
    leaks --> browser[🖱️ Browser tests]
    leaks --> audit[📦 Production dependency audit]
    leaks --> codeql[🛡️ CodeQL]
    leaks --> docker[🐳 Docker build verification]
    quality & sql & audit & docker & codeql -->|main only| release[🚀 Build, migrate and release]
    release --> start[(image started,<br/>sign-in page opened)]
    start --> trivy[(Trivy scan<br/>before push)]
    trivy --> image[(sha-commit image<br/>SBOM + provenance)]
    image --> verify[(pushed layers = scanned layers?)]
    verify --> mig[(supabase db push)]
    mig --> stable[(promote digest to :stable)]
    back([⏪ Roll back<br/>started by hand]) -.->|an earlier image| stable
```

| Job | What it runs | Required on `main` |
|---|---|---|
| 🔐 **Secret scanning** | gitleaks on the new commits in a pull request or push | ✅ |
| ✅ **Application quality** | Prisma generate and validate, every unit suite, the legal snapshot check, `tsc`, ESLint, a production build | ✅ |
| 🗄️ **Database rule tests** | All migrations onto a fresh Postgres, each in one transaction, then every SQL suite in `supabase/tests`. New migrations also run on a database that already has rows, and fail if they remove or change one without naming the table. Then applies every migration with the pinned Supabase CLI the release uses, to a throwaway Postgres over verified TLS | ✅ |
| 🖱️ **Browser tests** | Builds the app and clicks through it in the runner's own Chrome, over a throwaway Postgres with every migration and made-up people. A small stand-in answers for Supabase, so it takes no secret and reaches no service. Fails on a page that scrolls sideways on a phone or a computer, a script error or a failure in the app's log, even when the page looks fine | Not yet |
| 📦 **Production dependency audit** | `npm audit` on runtime dependencies. Any high or critical advisory fails, with no allowlist. A malformed report fails too | ✅ |
| 🐳 **Docker build verification** | Builds the production Dockerfile with placeholder values, starts the image and opens the sign-in page | ✅ |
| 🛡️ **CodeQL** | JavaScript and TypeScript analysis into GitHub code scanning | ✅ |
| 📋 **Dependency review** | New dependencies in a pull request, failing on high severity | PRs only |
| 🚀 **Build, migrate and release** | Stop unless this is the newest commit on `main`. Build the image locally, start it and open the sign-in page, then scan it with Trivy (fixable critical/high, SARIF into code scanning). A fixable critical or high finding blocks the push, so nothing ships and no migration runs. Then push `sha-<commit>`, check its layers match the image Trivy scanned (a mismatch stops the release before any migration), dry-run then apply migrations, and promote that exact digest to `stable` | Runs after merge |
| ⏪ **Roll back** | A separate workflow, started by hand. Starts an earlier release's image again and points `stable` at it | Never runs by itself |

**How the pipeline is locked down**

- 📌 Every third-party action is pinned to a **full commit SHA**.
- 📦 Every package in the lockfile has a checksum, so `npm ci` notices if one changed. A package that wants to run a script while installing has to be named in `allowScripts`, version included, and a new version waits seven days (`.npmrc`, Dependabot's `cooldown`). A security fix doesn't have to wait: `npm install name@version --min-release-age=0`.
- 🔑 Every workflow starts at `contents: read`. Only the CodeQL jobs and the jobs that upload Trivy results get `security-events: write`.
- 🧹 The runtime image has no npm, npx, corepack or yarn: production only runs `node server.js`, and the base image's npm was where its vulnerability findings came from.
- 🔍 Trivy runs from its image pinned by digest, reading a `docker save` tarball with no Docker socket mounted. The Trivy GitHub Actions are not used.
- 🧾 What reaches production is what was scanned: the pushed image's layer digests must equal the scanned image's, `stable` is promoted by digest rather than by re-reading a tag, and the `node:24-alpine` base is pinned by digest (Dependabot moves it).
- 🗝️ The production database URL is given only to the two steps that use it. The Supabase CLI they run is one release file checked against its SHA-256, with no package manager, and it verifies the database's certificate.
- ⏩ Only the newest commit on `main` can be released, so re-running an old release can't replace a newer one. Releases and rollbacks run one at a time.
- 🧱 Migrations run **before** `stable` moves, so a new schema never waits on an old image for long.
- 🩺 `/api/health` returns `{ status, commit }`, with the commit baked into the image. A release counts as live only when that commit matches the merge.
- 🚨 `/api/ready` answers 200 while the database answers and 503 when it doesn't, for an outside uptime check. It reads one public row at most every 15 seconds, however often it is called. Releases don't wait on it.
- 🗓️ Scheduled jobs: a secret scan of the full Git history weekly, CodeQL weekly, the dependency audit weekly, a weekly Trivy scan of the `stable` image production runs, and a daily purge of security audit rows older than 30 days. Dependabot proposes npm, Docker and Actions updates weekly.

## 🛡️ Security controls in the code

| Control | Where |
|---|---|
| 🧾 Nonce-based CSP with `'strict-dynamic'`, **no `'unsafe-inline'` for scripts**, no external style, image or font hosts. The one external host is Cloudflare Turnstile (`challenges.cloudflare.com`, script and frame), allowed only while `TURNSTILE_SITE_KEY` is set | `src/lib/content-security-policy.ts`, `src/proxy.ts` |
| 🔗 `connect-src` names this project's own Supabase origin, not `*.supabase.co`, so a stolen token can't be posted to another project | same files |
| 📨 Emailed reset and sign-up links never spend their one-time token on a GET: `/auth/confirm` waits for a button press, so mail scanners can't use them up | `src/app/auth/confirm/`, `src/lib/email-link.ts` |
| 🔐 Google tokens encrypted with AES-256-GCM. Event titles are never stored | `src/lib/google/token-crypto.ts` |
| 🚦 Per-user rate limits on account export and deletion, terms acceptance, photo uploads, copying a week, deleting shifts, the Google routes, the reads behind the shift form, the calendar and open settings, and the CSV exports. Account export is also capped in the database, and every Google read goes through a per-user and app-wide budget | `src/lib/rate-limit.ts`, `src/lib/google/read-budget.ts` |
| 📏 A longest length on every text an account can store, a sane date range on shifts, and table rights cut to what the app uses: signed-out visitors have none on personal data | `supabase/migrations/`, `supabase/tests/41_database_limits.sql` |
| ✅ Server Action input validated on the server, with Zod schemas for the forms | `src/lib/validation.ts`, `src/app/actions/` |
| 🖼️ Profile photos checked by their bytes, limited in size and re-encoded before storage, so nothing of the original file is kept. Only the owner can read one | `src/lib/profile-photo.ts`, `src/app/(app)/profile-photo/` |
| 🎲 Every game write goes through a security-definer RPC. The game's Server Actions never call `.insert()` or `.update()` | `src/app/actions/game.ts`, `supabase/migrations/` |
| 🗑️ Deletion locks the account first, revokes sessions, then deletes. A failed step never unlocks automatically | `src/app/actions/account.ts` |
| 📜 Published legal texts are immutable: a snapshot in a migration, checked in CI | `scripts/snapshot-legal.mjs` |
| 🍪 In production the session cookies travel over HTTPS only | `src/lib/supabase/session-cookie.ts` |
| 🚪 Every address passes the proxy's checks, except build output, the health checks and the image files the app ships, which are named one by one | `src/proxy.ts` |
| 🧱 Files that hold keys or tokens can't end up in a browser bundle: `server-only` stops the build, or a test stops CI | `src/lib/server-files.test.ts` |
| 🐳 Image runs as a non-root user that can read the app's files and not change them, with a health check | `Dockerfile` |
| 📮 Where to report a security problem | `SECURITY.md`, `/.well-known/security.txt` |

## 📁 Repository layout

```text
.
├── 🧭 src/app/                  App Router pages, Server Actions, auth and OAuth callbacks, /api/health, /api/ready
├── 🧩 src/components/           Dashboard, calendar, shifts, jobs, pay periods, game, admin, the public pages (site/ is the default design, welcome/ the previous one), and the UI primitives
├── 🧮 src/lib/                  Money, time, limits, period totals, Supabase clients, Google, CSP (+ unit tests)
├── 📦 src/vendor/               The landing page's scroll engine (MIT), kept in the repository
├── 🗄️ supabase/migrations/      Immutable, timestamped migrations: schema, RLS, triggers, RPCs
├── 🧪 supabase/tests/           SQL suites and the harness they run in
├── 🖱️ tests/browser/            Tests that click through the built app, and what they run on
├── 🔷 prisma/                   Typed mirror of the schema for the admin client (the SQL is the source of truth)
├── 🛠️ scripts/                  SQL test runner, release and rollback steps, audit gate, retention purge, legal snapshot, license notices, landing-art renderer, dashboard capture
├── 🎨 public/                   Service worker, the pre-rendered landing art and the dashboard pictures
├── 📖 docs/                     Screenshots, privacy operations, a site checklist audit, and third-party license texts
└── ⚙️ .github/                  CI/CD, rollback, CodeQL, dependency audit, image scan, data retention, Dependabot
```

## 🚀 Running it locally

**You need** Node.js 24, a Supabase project, and Docker (only for the SQL and browser tests or the production image).

```bash
git clone https://github.com/pokharelsandeep333-commits/ShiftSentry.git
cd ShiftSentry
npm ci
npm run dev                     # http://localhost:3000
```

> [!TIP]
> Without a `.env.local`, the app boots into a read-only preview: the Overview with sample data, and the public pages. The other app pages need a Supabase project. The placeholder values in `.env.example` count as a real project and turn the preview off, so copy that file only for the setup below.

**With a real Supabase project**

1. Copy `.env.example` to `.env.local` and fill it in. Only the two `NEXT_PUBLIC_SUPABASE_*` values reach the browser; `SUPABASE_SECRET_KEY`, `DATABASE_URL` and `ADMIN_EMAIL_ALLOWLIST` stay on the server.
2. Generate the Prisma client, which the admin area, the type check and the build need: `npm run db:generate`.
3. Apply the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
4. In Supabase Auth, set the Site URL to `http://localhost:3000`, allow the redirects `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/reset`, and enable Email, Google and GitHub. Point two email templates at the confirm page, so the links work on any device and mail scanners can't spend them:
   - **Reset password:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
   - **Confirm signup:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`

   The default `{{ .ConfirmationURL }}` links still work, but only in the browser that asked for the email, and a scanner that opens them first uses them up. With custom SMTP, turn off the provider's click tracking, which rewrites these links.
5. *Optional, bot check:* create a Cloudflare Turnstile widget for your hostname, set `TURNSTILE_SITE_KEY` in `.env.local` (or Cloudflare's test key `1x00000000000000000000AA`), restart, then turn on CAPTCHA in Supabase Auth (Attack Protection) with the widget's secret key. Key first, switch second: with CAPTCHA on and no key, password sign-in, sign-up and reset fail.
6. *Optional, Google Calendar:* create a separate Google OAuth client with the redirect `http://localhost:3000/integrations/google/callback`, fill in the `GOOGLE_*` values (`.env.example` has the command for the encryption key), and set `GOOGLE_CALENDAR_ENABLED=true`.

**Run what CI runs**

```bash
npm run db:generate && npx prisma validate
npm run test:earnings && npm run test:auth && npm run test:game && npm run test:security
npm run test:sql               # needs Docker; cleans up its container afterwards
npm run test:browser           # needs Docker and Chrome; build again before using .next for anything else
npm run check:legal
npx tsc --noEmit
npm run lint
npm run audit:production
npm run build
```

## 🚢 Shipping

`main` is protected by the six required checks above, with force-push and deletion turned off. The `production` environment has no approval gate, so **merging a green pull request deploys it**:

1. The release job builds the image, starts it and opens the sign-in page, scans it with Trivy, then pushes `sha-<commit>` with an SBOM and provenance. If a newer commit has reached `main` by the time the job starts, it stops, and the newer commit's run ships both.
2. It checks the pushed image's layers against the scanned image's; if they differ, the release stops here and nothing is migrated or promoted.
3. `supabase db push --dry-run`, then `supabase db push`.
4. The image that was live is saved as `previous`, and the new image digest is promoted to `stable`.
5. Watchtower on the server pulls it within about five minutes.
6. An operator polls [`/api/health`](https://sentry.sandeeppokharel.com.np/api/health) until `commit` matches the merge. GitHub-hosted runners get HTTP 403 from the public edge, so a green release job proves promotion, not what is serving.

Migrations are never edited after they are applied. A schema change is always a new timestamped file. One that has to change rows people already have says so in a comment line of its own, `-- changes existing rows: shifts, week_notes`, or the database tests refuse it.

### ⏪ Rolling back

If a release goes wrong, open **Actions → Roll back → Run workflow**:

1. Leave the box empty for the version before the live one, or paste an older commit from `main` that was released.
2. Press **Run workflow**. The older image is started once more, then `stable` points at it, and the server pulls it within about five minutes.
3. Revert the bad change on `main` before merging anything else, because the next release ships everything on `main`.

Rolling back does not undo database changes. The run's summary lists the migrations that stay.

---

<div align="center">
<sub>Built by <a href="https://github.com/pokharelsandeep333-commits">Sandeep Pokharel</a> · Next.js · Supabase · Postgres · Docker · GitHub Actions · Cloudflare</sub>
</div>
