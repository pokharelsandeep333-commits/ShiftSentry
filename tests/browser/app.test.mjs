// Clicks through the app the way a person does, and checks what ended up in the
// database. Started by run.mjs. Elements are found by the names their forms post,
// their ids and their addresses, never by wording or layout, so a reworded label
// or a moved card does not break a test.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { after, afterEach, before, test } from "node:test";
import pg from "pg";
import { COMPUTER, PHONE, launch } from "./browser.mjs";
import { PASSWORD } from "./supabase.mjs";

const db = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 2 });
const ZONE = "America/Chicago";
let chrome;
const pages = [];
let logRead = 0;

before(async () => { chrome = await launch(process.env.SITE); });
after(async () => { await chrome?.close(); await db.end(); });
afterEach(async (context) => {
  if (!context.passed && process.env.PICTURES) for (const [index, page] of pages.entries()) await page.picture(`${process.env.PICTURES}/${context.name.replaceAll(/[^a-z]+/gi, "-")}-${index}.png`);
  const problems = pages.flatMap((page) => page.problems);
  for (const page of pages.splice(0)) await page.close();
  const log = readFileSync(process.env.SITE_LOG, "utf8");
  problems.push(...log.slice(logRead).split("\n").filter((line) => /^\[(?:request failed|failure)\]/.test(line)));
  // Next.js itself can fail a request before the app is asked, and says so in words of its own.
  if (problems.length > 0 || !context.passed) console.error(`The app's log during "${context.name}":\n${log.slice(logRead) || "(nothing)"}`);
  logRead = log.length;
  assert.deepEqual(problems, [], "nothing goes wrong behind the page");
});

const one = async (sql, values) => (await db.query(sql, values)).rows[0];
/** Waits for a row to be as expected, for changes that save by themselves. */
async function eventually(what, sql, values, expected) {
  let row;
  for (let tries = 0; tries < 100; tries += 1) {
    row = await one(sql, values);
    if (JSON.stringify(row) === JSON.stringify(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.deepEqual(row, expected, what);
}

/** Someone who has agreed to the Terms, unless told otherwise. Weeks start on Sunday. */
async function person(limitHours = null, agreed = true) {
  const id = crypto.randomUUID();
  const email = `${id.slice(0, 8)}@example.com`;
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  if (agreed) await db.query("insert into public.legal_acceptances (user_id, version) select $1, version from public.legal_versions order by published_at desc limit 1", [id]);
  await db.query("update public.profiles set time_zone = $2, week_starts_on = 0, global_weekly_limit_minutes = $3 where id = $1", [id, ZONE, limitHours && limitHours * 60]);
  return { id, email };
}
const job = async (user, name, rate = 2000, tax = 1000) => (await one("insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points) values ($1, $2, $3, $4) returning id", [user.id, name, rate, tax])).id;
/** `at` reads "2027-01-13 09:00" in the person's time zone. */
const shift = async (user, jobId, start, end) => (await one(`insert into public.shifts (user_id, job_id, starts_at, ends_at) values ($1, $2, $3::timestamp at time zone '${ZONE}', $4::timestamp at time zone '${ZONE}') returning id`, [user.id, jobId, start, end])).id;
const TIMES = `to_char(starts_at at time zone '${ZONE}', 'YYYY-MM-DD HH24:MI') as start, to_char(ends_at at time zone '${ZONE}', 'YYYY-MM-DD HH24:MI') as end`;
const shiftsOf = async (user) => (await db.query(`select ${TIMES}, net_cents as net from public.shifts where user_id = $1 order by starts_at`, [user.id])).rows;

/** The day `offset` days after the Sunday that opens next week, so a test's shifts share a week. */
function nextWeek(offset) {
  const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date())}T12:00:00Z`);
  today.setUTCDate(today.getUTCDate() + 7 - today.getUTCDay() + offset);
  return today.toISOString().slice(0, 10);
}

async function open(size) {
  const page = await chrome.open(size);
  pages.push(page);
  return page;
}

async function signIn(user, size, next = "/") {
  const page = await open(size);
  await page.go(`/login?next=${encodeURIComponent(next)}`);
  await page.type("#email", user.email);
  await page.type("#password", PASSWORD);
  await page.press("form button:not([type=button])");
  await page.arrives(new URL(next, "http://site").pathname);
  return page;
}

/** Has the public pages wear one of the two designs, the way an admin does it. */
async function wear(design) {
  if ((await one("select public_design from public.site_settings")).public_design === design) return;
  const someone = await person();
  const rename = (email) => db.query("update auth.users set email = $2 where id = $1", [someone.id, email]);
  await rename("admin@example.com");
  const page = await signIn({ ...someone, email: "admin@example.com" }, COMPUTER, "/admin/design");
  await page.press(`button[name=design][value=${design}]`);
  await page.until(`${design} to be live`, (chosen) => document.querySelector(`[data-design=${chosen}]`) && !document.querySelector(`button[value=${chosen}]`), design);
  // The one admin address is free again for the next test that needs it.
  await rename(someone.email);
}
const DESIGNS = ["current", "new"];

const SAVE = "form:has([name=startsAt]) button[type=submit]";
const ALERT = "form:has([name=startsAt]) [role=alert]";

test("sign in and out, and nothing private shows without it", async () => {
  const user = await person();
  const page = await open();
  for (const address of ["/jobs/picture.png", "/shifts", "/jobs", "/settings", "/pay-periods"]) {
    await page.go(address);
    await page.arrives("/login");
  }
  await page.type("#email", user.email);
  await page.type("#password", "not the password");
  await page.press("form button:not([type=button])");
  await page.find("form [role=alert]");
  assert.equal(await page.evaluate(() => location.pathname), "/login");

  await page.type("#password", PASSWORD);
  await page.press("form button:not([type=button])");
  await page.arrives("/pay-periods");
  const { cookies } = await page.send("Network.getCookies");
  const session = cookies.filter((cookie) => cookie.name.includes("auth-token"));
  assert.ok(session.length > 0 && session.every((cookie) => cookie.secure), "the session cookies are for HTTPS");

  await page.go("/account");
  await page.press("button", "^(sign|log) out$");
  await page.arrives("/");
  await page.go("/shifts");
  await page.arrives("/login");
});

/** What starts each landing, what leans on it, and what that is laid on. */
const LANDINGS = {
  current: { page: ".welcome-page", leans: "[data-sc-tilt]", over: "[data-sc-tilt]" },
  new: { page: ".site-landing", leans: "[data-l=win]", over: "[data-l=sheet]" },
};
for (const design of DESIGNS) test(`the ${design} landing's pictures tilt under a mouse, also where the browser says there is only touch, and never under a finger`, async () => {
  await wear(design);
  const { page: root, leans, over } = LANDINGS[design];
  // Some laptops with a touch screen answer every media query the way this phone does.
  const page = await open(PHONE);
  await page.go("/welcome");
  await page.until("the landing's motion to start", (selector) => document.querySelector(selector).dataset.engine === "on", root);
  assert.equal(await page.evaluate(() => matchMedia("(hover: hover), (pointer: fine)").matches), false);
  const spot = await page.evaluate((selector) => {
    const picture = document.querySelector(selector);
    if (picture.matches("[data-sc-tilt]")) picture.scrollIntoView({ block: "center", behavior: "instant" });
    const { x, y, width } = picture.getBoundingClientRect();
    const bottom = Math.min(picture.getBoundingClientRect().bottom, innerHeight);
    return { x: x + width * 0.8, y: y + (bottom - y) * 0.4 };
  }, over);
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [spot] });
  await page.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: spot.x - 4, y: spot.y }] });
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  // A press may push it straight in; only a mouse leans it to a side.
  assert.doesNotMatch(await page.evaluate((selector) => new Promise((resolve) => setTimeout(() => resolve(document.querySelector(selector).style.transform), 300)), leans), /rotate[XY]\(-?(?:0\.0*)?[1-9]/);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...spot });
  await page.until("the picture to tilt", (selector) => /rotateY\([1-9]/.test(document.querySelector(selector).style.transform), leans);
});

test("the new landing's example week refuses a shift over the limit until it is made to fit, by hand and by keyboard", async () => {
  await wear("new");
  for (const size of [COMPUTER, PHONE]) {
    const page = await open(size);
    await page.go("/welcome");
    await page.until("the landing's motion to start", () => document.querySelector(".site-landing").dataset.engine === "on");
    // By hand rather than with `press` and `drag`, which scroll what they need to the middle first: in a scene
    // that stays while the page scrolls, that plays the scene on instead.
    const hold = (type, x, y) => (size.mobile
      ? page.send("Input.dispatchTouchEvent", { type: { mousePressed: "touchStart", mouseMoved: "touchMove", mouseReleased: "touchEnd" }[type], touchPoints: type === "mouseReleased" ? [] : [{ x, y }] })
      : page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 }));
    const pull = async (selector, across = 0) => {
      const { x, y } = await page.evaluate((wanted) => { const box = document.querySelector(wanted).getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; }, selector);
      await hold("mousePressed", x, y);
      for (let step = 1; across && step <= 8; step += 1) await hold("mouseMoved", x + across * step / 8, y);
      await hold("mouseReleased", x + across, y);
      // Chrome takes a tap within a moment of a flick (about 150 ms) for the finger that stops it, and gives no click.
      if (across) await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
    };
    // The headline's own link glides to the week.
    await pull(".hero__copy a[href='#week']");
    await page.until("the week to be the visitor's", () => document.querySelector("[data-l=lane]").classList.contains("live") && document.querySelector("[data-l=verdict]").style.opacity === "1");
    const verdict = () => page.evaluate(() => (document.querySelector("[data-l=refused]").hidden ? "fits" : "refused"));
    assert.equal(await verdict(), "refused");
    await pull("[data-edge=end]", size.mobile ? -110 : -160);
    await page.until("the shorter shift to fit", () => !document.querySelector("[data-l=fits]").hidden);
    assert.match(await page.text("[data-l=length]"), /^[23]h/, "the shift follows the whole drag");
    await pull("[data-job]");
    await page.until("the desk's own limit to refuse it", () => /over its 12h limit/.test(document.querySelector("[data-l=refusal]").textContent) && !document.querySelector("[data-l=refused]").hidden);
    await page.evaluate(() => document.querySelector("[data-edge=end]").focus());
    for (let hour = 0; hour < 5; hour += 1) await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "PageDown", code: "PageDown", windowsVirtualKeyCode: 34 });
    await page.until("an hour or less to fit", () => !document.querySelector("[data-l=fits]").hidden);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test("in the new design a color tried on the landing is gone on the next page, and the landing starts again on the way back", async () => {
  await wear("new");
  const page = await open();
  const started = () => page.until("the landing's motion to start", () => document.querySelector(".site-landing")?.dataset.engine === "on");
  await page.go("/");
  await started();
  await page.press("[data-tone]:not([aria-current])");
  await page.until("the color to change", () => document.documentElement.dataset.accent && !document.documentElement.dataset.themeSweep);
  await page.press("header a[href='/login']");
  await page.arrives("/login");
  await page.find("#email");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent ?? null), null, "the color is the saved one again");
  await page.until("the landing to be taken down", () => !document.documentElement.matches(".lenis, .sc-ready"));
  await page.press("header a", "back to home");
  await started();
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 600, y: 500, deltaX: 0, deltaY: 1600 });
  await page.until("the page to scroll and the week to come", () => scrollY > 1000 && document.querySelector("[data-l=week]").style.visibility === "visible");
});

test("Create account is no taller than Sign in in the new design, and says what a password still needs", async () => {
  await wear("new");
  const page = await open({ width: 1260, height: 570, mobile: false });
  const tall = () => page.evaluate(() => document.querySelector(".sign-in-box").getBoundingClientRect().height);
  await page.go("/login");
  await page.find("#email");
  const signIn = await tall();
  await page.press("form button[type=button]", "^Create one$");
  await page.find("form button:not([type=button])", "^Create account$");
  assert.ok(await tall() <= signIn + 2, `${await tall()} against ${signIn}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), "and all of it is on screen");
  await page.type("#password", "abcdefgh");
  await page.until("what is missing", () => /still needs A-Z, a number/i.test(document.querySelector("form").innerText));
  await page.type("#password", PASSWORD);
  await page.until("nothing to be missing", () => /good password/i.test(document.querySelector("form").innerText));
});

for (const design of DESIGNS) test(`creating an account says which inbox to open, and the box turns to Sign in, in the ${design} design`, async () => {
  await wear(design);
  const email = "a.long.address.for.someone.new@student.university.example.com";
  const page = await open(PHONE);
  await page.go("/login?mode=signup");
  await page.type("#email", email);
  await page.type("#password", PASSWORD);
  await page.press("form button:not([type=button])", "^Create account$");
  const address = `^${email.replaceAll(".", "\\.")}$`;
  if (design === "new") {
    // The whole box says it, and its button leads back to the form.
    await page.find(".mail-box h1", "Check your email");
    await page.find(".mail-to", address);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.activeElement.tagName === "H1"), "it fits the phone and is read out");
    await page.press(".mail-box button", "^Sign in$");
  } else {
    await page.find("form [role=status]", "Check your email");
    await page.find("form [role=status] b", address);
  }
  await page.find("form button:not([type=button])", "^Sign in$");
  assert.equal(await page.evaluate(() => document.querySelector("#email").value), email, "the email is kept for signing in");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a long address stays inside the phone");

  await page.press("form button[type=button]", "^Create one$");
  await page.until("the reminder to go", () => !document.querySelector("form [role=status]"));
});

/** The newest email to an address: its kind, its one-time token, and whether that was used. */
async function newestMail(to) {
  for (let tries = 0; tries < 100; tries += 1) {
    const [letter] = await (await fetch(`${process.env.INBOX}?to=${encodeURIComponent(to)}`)).json();
    if (letter) return letter;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No email to ${to}.`);
}
const linkIn = ({ token_hash: token, type }) => `/auth/confirm?${new URLSearchParams({ token_hash: token, type })}`;

for (const design of DESIGNS) {
  test(`a forgotten password is reset from the email, and opening its link uses nothing until the button is pressed, in the ${design} design`, async () => {
    await wear(design);
    const user = await person();
    const page = await open(PHONE);
    await page.go("/forgot-password");
    await page.type("#reset-email", user.email);
    await page.press("form button:not([type=button])");
    await page.until("the address to be shown", (email) => !document.querySelector("#reset-email") && document.querySelector("main").innerText.includes(email), user.email);

    // A mail scanner opens the link first, on another computer.
    const letter = await newestMail(user.email);
    const scanner = await open();
    await scanner.go(linkIn(letter));
    await scanner.find("form button:not([type=button])");
    assert.equal((await newestMail(user.email)).spent, false, "opening the link does not use it");

    await page.go(linkIn(letter));
    await page.press("form button:not([type=button])");
    await page.arrives("/reset-password");
    await page.type("#new-password", "Another1password");
    await page.type("#confirm-password", "Another1passwore");
    await page.press("form button:not([type=button])");
    await page.find("form [role=alert]");
    await page.type("#confirm-password", "Another1password");
    await page.press("form button:not([type=button])");
    await page.find("main [role=status]");

    // The old password is gone, the new one works, and the link is used up.
    const later = await open();
    await later.go("/login");
    await later.type("#email", user.email);
    await later.type("#password", PASSWORD);
    await later.press("form button:not([type=button])");
    await later.find("form [role=alert]");
    await later.type("#password", "Another1password");
    await later.press("form button:not([type=button])");
    await later.arrives("/");
    await scanner.press("form button:not([type=button])");
    await scanner.arrives("/forgot-password");
    await scanner.find("main [role=alert]");
  });

  test(`a new account is confirmed with the button in the email's page, and the next page says whose it is, in the ${design} design`, async () => {
    await wear(design);
    const email = `${crypto.randomUUID().slice(0, 8)}@example.com`;
    const page = await open();
    await page.go("/login?mode=signup");
    await page.type("#email", email);
    await page.type("#password", PASSWORD);
    await page.press("form button:not([type=button])", "^Create account$");
    const letter = await newestMail(email);
    await page.go(linkIn(letter));
    await page.find("form button:not([type=button])");
    assert.equal((await newestMail(email)).spent, false, "opening the link does not use it");
    await page.press("form button:not([type=button])");
    await page.arrives("/accept-terms");

    // Once agreed, a confirmed link says which account it opened, with a way out.
    const user = await person();
    const other = await signIn(user, PHONE);
    await other.go("/auth/signed-in?next=%2Fshifts");
    await other.until("the account to be named", (address) => document.querySelector("main").innerText.includes(address), user.email);
    await other.press("main a[href='/shifts']");
    await other.arrives("/shifts");
    await other.go("/auth/signed-in?next=%2Fshifts");
    await other.press("main button", "^sign out$");
    await other.arrives("/");
    await other.go("/shifts");
    await other.arrives("/login");
  });
}

test("the public pages show the same words in both designs, and none scrolls sideways", async () => {
  const addresses = ["/privacy", "/terms", "/cookies", "/open-source-licenses", "/guides", "/guides/track-hours-across-multiple-jobs", "/about", "/forgot-password", "/reset-password", "/auth/confirm"];
  const said = { current: {}, new: {} };
  for (const design of DESIGNS) {
    await wear(design);
    for (const size of [COMPUTER, PHONE]) {
      const page = await open(size);
      for (const address of addresses) {
        await page.go(address);
        assert.equal(await page.evaluate(() => document.querySelector(".site") !== null), design === "new", `${address} wears the ${design} design`);
        const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(beyond <= 0, `${address} is ${beyond} pixels too wide at ${size.width}`);
        said[design][address] = await page.evaluate(() => ({ title: document.title, all: document.querySelector("main").textContent, parts: [...document.querySelectorAll("main :is(h1, h2, p)")].map((element) => element.textContent.trim()) }));
      }
    }
  }
  const bare = (text) => text.replaceAll(/\s/g, "");
  // Only the look may differ: every heading and paragraph is there, and so is the tab's title.
  for (const address of ["/privacy", "/terms", "/cookies", "/about"]) {
    const { title, parts } = said.current[address];
    assert.equal(said.new[address].title, title);
    assert.deepEqual(parts.filter((words) => !bare(said.new[address].all).includes(bare(words))), [], `${address} lost words`);
  }
});

const TO_SIGN_IN = "a[href^='/login']";

test("someone signed in finds their account on every public page and never Sign in, and logging out there brings Sign in back", async () => {
  await wear("new");
  const user = await person();
  await db.query("update public.profiles set display_name = 'Maya Lee' where id = $1", [user.id]);
  for (const size of [COMPUTER, PHONE]) {
    const page = await signIn(user, size);
    for (const address of ["/privacy", "/terms", "/cookies", "/open-source-licenses", "/guides", "/guides/track-hours-across-multiple-jobs", "/about", "/welcome"]) {
      await page.go(address);
      await page.until("the account", () => document.querySelector(".nav__me button")?.innerText === "ML");
      assert.equal(await page.evaluate((links) => document.querySelectorAll(links).length, TO_SIGN_IN), 0, `${address} offers no sign-in`);
      const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(beyond <= 0, `${address} is ${beyond} pixels too wide at ${size.width}`);
    }
    // The way back in, and the sign-in page itself, both lead to the app.
    await page.press(".nav [data-leaves]");
    await page.arrives("/");
    await page.find("a[href='/shifts']");
    await page.go("/login");
    await page.arrives("/");
    // `/` is the dashboard now, so the landing's sections are reached at /welcome.
    await page.go("/about");
    await page.press("main a[href$='#faq']");
    await page.arrives("/welcome");

    await page.go("/privacy");
    await page.press(".nav__me button");
    await page.press("[role=menuitem]", "log out");
    await page.arrives("/");
    await page.until("the landing with its sign-in", (links) => document.querySelector(".site-landing") && document.querySelectorAll(`.nav ${links}`).length === 2 && !document.querySelector(".nav__me"), TO_SIGN_IN);
    await page.press(`.nav ${TO_SIGN_IN}.btn`);
    await page.arrives("/login");
  }
});

test("going between the legal pages moves nothing: the tabs, the place on the page and the glass stay", async () => {
  await wear("new");
  for (const size of [COMPUTER, PHONE]) {
    const page = await open(size);
    await page.go("/privacy");
    const now = () => page.evaluate(() => ({ top: document.querySelector(".read-tabs").getBoundingClientRect().top, scrolled: scrollY }));
    // Its place, not the canvas in it: a machine without WebGL has none.
    await page.evaluate(() => { document.querySelector(".read-glass .glass").dataset.first = "yes"; });
    await page.find(".read-tabs a[href='/terms']");
    await page.evaluate(() => scrollTo(0, 90));
    const before = await now();
    for (const address of ["/terms", "/cookies", "/open-source-licenses", "/privacy"]) {
      // Clicked where it is: `press` would scroll it to the middle first.
      await page.evaluate((selector) => document.querySelector(selector).click(), `.read-tabs a[href='${address}']`);
      await page.arrives(address);
      await page.until(`${address} to be marked`, (selector) => document.querySelector(selector) !== null, `.read-tabs a[href='${address}'][aria-current=page]`);
      const after = await now();
      assert.ok(Math.abs(after.top - before.top) < 1 && after.scrolled === before.scrolled, `${address} moved the page: ${JSON.stringify({ before, after })}`);
      assert.ok(await page.evaluate(() => document.querySelector(".read-glass .glass").dataset.first), "the glass is drawn once");
    }
    // A page that is not a sibling opens at its top.
    await page.evaluate(() => scrollTo(0, 1500));
    await page.press(".foot a[href='/about']");
    await page.arrives("/about");
    await page.until("the top of the page", () => scrollY === 0);
  }
});

test("a public page left open while an admin switches the design is whole on the next click", async () => {
  await wear("new");
  const page = await open();
  // Guides, which the footer does not fetch ahead of the click.
  for (const [design, address] of [["current", "/guides/stay-under-weekly-hour-limit"], ["new", "/guides/track-hours-across-multiple-jobs"]]) {
    await page.go("/privacy");
    await wear(design);
    await page.press(`footer a[href='${address}']`);
    await page.arrives(address);
    await page.until(`one ${design} frame`, (wanted) => document.querySelectorAll("main").length === 1 && document.querySelectorAll("footer").length === 1 && (document.querySelector(".site") !== null) === (wanted === "new"), design);
  }
});

for (const design of DESIGNS) test(`a wrong password and an unknown email get the same answer, and it goes when the box turns, in the ${design} design`, async () => {
  await wear(design);
  const user = await person();
  const page = await open(PHONE);
  const answers = [];
  for (const email of [user.email, "nobody.here@example.com"]) {
    await page.go("/login");
    await page.type("#email", email);
    await page.type("#password", "Not-the-password-1");
    await page.press("form button:not([type=button])");
    await page.find("form [role=alert]");
    answers.push(await page.text("form [role=alert]"));
  }
  assert.equal(answers[0], answers[1], "nobody learns who has an account");
  assert.doesNotMatch(answers[0], /invalid login credentials/i, "in our words, not the server's");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.press("form button[type=button]", "^Create one$");
  await page.until("the answer to go", () => !document.querySelector("form [role=alert]"));
});

test("every page opens on a computer and on a phone, and none scrolls sideways", async () => {
  const user = await person(20);
  const desk = await job(user, "Campus desk");
  const archived = await job(user, "Old job");
  await db.query("update public.jobs set archived_at = now() where id = $1", [archived]);
  const planned = await shift(user, desk, `${nextWeek(2)} 09:00`, `${nextWeek(2)} 13:00`);
  await shift(user, desk, `${nextWeek(-12)} 21:00`, `${nextWeek(-11)} 02:30`);
  for (const size of [COMPUTER, PHONE]) {
    const page = await signIn(user, size);
    for (const address of ["/", "/shifts", "/shifts/new", `/shifts/${planned}/edit`, "/calendar", "/jobs", "/jobs/new", `/jobs/${archived}`, `/jobs/${desk}/settings`, "/pay-periods", "/settings", "/game", "/account"]) {
      await page.go(address);
      await page.until(`${address} to draw`, (wanted) => location.pathname === wanted && document.querySelector("h1, h2") && !document.querySelector("[aria-busy=true]"), address);
      const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(beyond <= 0, `${address} is ${beyond} pixels too wide at ${size.width}`);
    }
    // A job in use has one page, and its old address leads there.
    await page.go(`/jobs/${desk}`);
    await page.arrives(`/jobs/${desk}/settings`);
  }
});

test("a long job name fits every Overview design on a small phone", async () => {
  for (const design of ["classic", "clean", "bold", "flow"]) {
    const user = await person(40);
    const desk = await job(user, "Information Technology Services Help Desk");
    await db.query("update public.jobs set weekly_limit_minutes = 1200 where id = $1", [desk]);
    await db.query("update public.profiles set dashboard_options = $2 where id = $1", [user.id, { design }]);
    // One on every other day of this week, so part of it is worked and part is planned.
    for (const day of [-7, -5, -3, -1]) await shift(user, desk, `${nextWeek(day)} 09:00`, `${nextWeek(day)} 12:15`);
    const page = await signIn(user, { ...PHONE, width: 320 });
    await page.until(`the ${design} Overview to draw`, () => document.querySelector("h1, h2") && !document.querySelector("[aria-busy=true]"));
    const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(beyond <= 0, `${design} is ${beyond} pixels too wide`);
  }
});

test("the pay line's marker moves only while it is held, and goes back to now", async () => {
  const user = await person();
  await shift(user, await job(user, "Campus desk"), `${nextWeek(-1)} 09:00`, `${nextWeek(-1)} 13:00`);
  const page = await signIn(user, COMPUTER);
  const { x, y } = await page.find("[data-grip]");
  const place = () => page.evaluate(() => Number(document.querySelector("[data-grip]").parentElement.querySelector("input").value));
  const plot = await page.evaluate(() => { const { left, right } = document.querySelector("[data-grip]").parentElement.getBoundingClientRect(); return { left, right }; });
  const mouse = (type, at, buttons = 0) => page.send("Input.dispatchMouseEvent", { type, x: at, y, buttons, button: type === "mouseMoved" && !buttons ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  const now = await place();
  // To the end of the week that is further off, whatever day the test runs on.
  const end = x - plot.left > plot.right - x ? plot.left + 1 : plot.right - 1;
  for (const at of [x, (x + end) / 2, end]) await mouse("mouseMoved", at);
  assert.equal(await place(), now, "a mouse passing over moves nothing");
  await mouse("mousePressed", end, 1);
  await mouse("mouseMoved", (x + end) / 2, 1);
  await mouse("mouseReleased", (x + end) / 2);
  assert.equal(await place(), now, "nor does a press beside it");
  await mouse("mouseMoved", x);
  await mouse("mousePressed", x, 1);
  await mouse("mouseMoved", (x + end) / 2, 1);
  await mouse("mouseMoved", end, 1);
  await page.until("the marker to follow", (from) => Math.abs(Number(document.querySelector("[data-grip]").parentElement.querySelector("input").value) - from) > 24 * 60, now);
  await mouse("mouseReleased", end);
  await page.until("the marker to go back to now", (from) => Number(document.querySelector("[data-grip]").parentElement.querySelector("input").value) === from, now);
});

test("Flow is the Overview until a design is picked, and a new account sees it with its first step", async () => {
  const drawn = () => document.querySelector("h1, h2") && !document.querySelector("[aria-busy=true]");
  // Only Flow's pay line has a marker that moves.
  const isFlow = () => document.querySelector("[aria-labelledby=pay-climb-title] input[type=range]") !== null;
  const page = await signIn(await person(), COMPUTER);
  await page.until("the first step", () => document.querySelector("main a[href='/jobs/new']") !== null);
  assert.equal(await page.evaluate(isFlow), true, "with its usual cards");
  for (const design of [null, "classic"]) {
    const user = await person();
    await shift(user, await job(user, "Campus desk"), `${nextWeek(1)} 09:00`, `${nextWeek(1)} 13:00`);
    if (design) await db.query("update public.profiles set dashboard_options = $2 where id = $1", [user.id, { design }]);
    const overview = await signIn(user, COMPUTER);
    await overview.until("the Overview to draw", drawn);
    assert.equal(await overview.evaluate(isFlow), design === null, `picked: ${design}`);
  }
});

const SETUP_ON = "form ~ div button[type=submit]";
const SETUP_ALERT = "main [role=alert]:not(:empty)";
const setupOf = (user) => one("select display_name as name, week_starts_on as week, global_weekly_limit_minutes as limit from public.profiles where id = $1", [user.id]);
const setupStep = (page, step) => page.until(`the ${step} step`, (wanted) => new URLSearchParams(location.search).get("step") === wanted, step);
const TIP = "[role=note]";
/** Presses the open tip's button, and waits for the tip after it. */
async function nextTip(page) {
  const before = await page.text(TIP);
  await page.press(`${TIP} button:not([aria-label])`);
  await page.until("the next tip", (tip, was) => { const now = document.querySelector(tip)?.innerText; return now && now !== was; }, TIP, before);
}
const noTip = (page) => page.until("no tip", (tip) => !document.querySelector(tip), TIP);

test("a new account agrees, answers two questions, and is shown its first job and first shift on the real pages", async () => {
  const user = await person(null, false);
  const page = await open(PHONE);
  // The account takes its zone from the device.
  await page.send("Emulation.setTimezoneOverride", { timezoneId: ZONE });
  await page.go("/login?next=%2F");
  await page.type("#email", user.email);
  await page.type("#password", PASSWORD);
  await page.press("form button:not([type=button])");
  await page.arrives("/accept-terms");
  await page.press("[name=agreed]");
  await page.press("[name=eligible]");
  await page.press("form button[type=submit]");
  await page.arrives("/setup");

  await page.type("[name=displayName]", "Sam Lee");
  await page.press(SETUP_ON);
  await setupStep(page, "limit");
  await page.type("[name=globalWeeklyLimitHours]", "8");
  await page.losePostAnswers(true);
  await page.press(SETUP_ON);
  await page.until("the lost answer to be told", (alert) => /connection/i.test(document.querySelector(alert)?.innerText ?? ""), SETUP_ALERT);
  await page.losePostAnswers(false);
  await page.press(SETUP_ON);
  await setupStep(page, "done");
  page.problems = page.problems.filter((problem) => !/ERR_CONNECTION_RESET/.test(problem));
  assert.deepEqual(await setupOf(user), { name: "Sam Lee", week: 0, limit: 480 });
  const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(beyond <= 0, `the setup is ${beyond} pixels too wide`);

  // The job: a tip at a time, and one that is still missing something says so.
  await page.press("main a[href='/jobs/new']");
  await page.find(TIP);
  await page.press(`${TIP} button:not([aria-label])`);
  await page.find(`${TIP} [role=alert]`);
  await page.type("[name=name]", "Campus desk");
  await nextTip(page);
  await page.type("[name=hourlyRate]", "16.50");
  await nextTip(page);
  await page.type("[name=taxRate]", "10");
  await nextTip(page);
  await page.press("form:has([name=hourlyRate]) button[type=submit]");

  // Its page leads on to the shift, for this job.
  await page.press("main a[href^='/shifts/new']");
  await page.arrives("/shifts/new");
  await page.find(TIP);
  const day = nextWeek(1);
  await page.go(`/shifts/new?date=${day}`);
  await page.find(TIP);
  await page.type("#startsAt-time", "9:00 am");
  await page.type("#endsAt-time", "1:00 pm");
  await page.press(SAVE);
  await page.arrives("/shifts");
  assert.deepEqual(await shiftsOf(user), [{ start: `${day} 09:00`, end: `${day} 13:00`, net: 5940 }]);

  // From then on nothing opens by itself.
  await page.go("/shifts/new");
  await page.find(SAVE);
  await noTip(page);
  await page.go("/");
  await page.until("the Overview without a first step", () => document.querySelector("main h2") && !document.querySelector("[aria-busy=true]") && !document.querySelector("main a[href='/jobs/new'], main a[href^='/setup']"));
});

test("Skip setup keeps what was answered, and every empty page offers the same next step", async () => {
  const user = await person();
  const page = await signIn(user, COMPUTER, "/setup");
  await page.type("[name=displayName]", "Sam");
  await page.press("[aria-label=Monday]");
  await page.press("button", "^skip setup");
  await page.arrives("/");
  assert.deepEqual(await setupOf(user), { name: "Sam", week: 1, limit: null });

  const empty = async (step) => {
    for (const address of ["/", "/jobs", "/shifts", "/calendar", "/pay-periods"]) {
      if (address === "/jobs" && step !== "/jobs/new") continue;
      await page.go(address);
      await page.until(`${step} on ${address}`, (wanted) => document.querySelector(`main a[href^="${wanted}"]`) !== null, address === "/pay-periods" && step !== "/jobs/new" ? "/jobs/" : step);
    }
  };
  await empty("/jobs/new");
  await page.go("/shifts/new");
  await page.until("a job to come first", () => document.querySelector("main a[href='/jobs/new']") && !document.querySelector("[name=startsAt]") !== null);
  await job(user, "Campus desk");
  await empty("/shifts/new?jobId=");
});

test("How to opens the right page with its first tip, and a save after it leaves the page where it is", async () => {
  const user = await person();
  const page = await signIn(user, PHONE, "/how-to/pay-period");
  // Without a job, that comes first.
  await page.arrives("/jobs/new");
  await page.find(TIP);
  const desk = await job(user, "Campus desk");
  await page.go("/how-to/shift");
  await page.arrives("/shifts/new");
  await page.find(TIP);
  await page.go("/how-to/pay-period");
  await page.arrives(`/jobs/${desk}/settings`);
  await page.find(TIP);
  await page.until("a plain address", () => !location.search);
  const before = await page.text(TIP);
  await page.press("label:has([name=payFrequency][value='2w'])");
  await page.until("the tip for the first day", (tip, was) => { const now = document.querySelector(tip)?.innerText; return now && now !== was; }, TIP, before);
  await eventually("the schedule", "select pay_schedule as kind from public.jobs where id = $1", [desk], { kind: "every_n_weeks" });
  await page.until("the calendar to stay on the screen", () => { const { top, bottom } = document.querySelector("[data-day]").getBoundingClientRect(); return top > 0 && bottom < innerHeight; });
  await page.press(`${TIP} button[aria-label]`);
  await noTip(page);
});

test("Help keeps its tutorials in a folder that opens under the pointer", async () => {
  const user = await person();
  await job(user, "Campus desk");
  const page = await signIn(user, COMPUTER);
  const folder = "[role=menuitem][aria-expanded]";
  await page.press("button[aria-haspopup=menu][aria-label=Help]");
  await page.find(`${folder}[aria-expanded=false]`);
  await page.find("[role=menuitem][href='/guides']");
  const below = () => page.evaluate(() => document.querySelector("[role=menuitem][href='/privacy']").getBoundingClientRect().top);
  const before = await below();
  // Pointing opens it, and the press that follows at once neither closes it nor takes the tutorial that slid under it.
  await page.press(folder);
  await page.find(`${folder}[aria-expanded=true]`);
  await page.find("[role=menuitem][href='/how-to/job-google']");
  assert.equal(await below(), before, "nothing under the folder moves");
  assert.equal(await page.evaluate(() => location.pathname), "/");
  await page.press("[role=menuitem][href='/how-to/shift']");
  await page.arrives("/shifts/new");
  await page.find(TIP);
});

test("the closed sidebar is opened again by its logo, and stays as it was left", async () => {
  const page = await signIn(await person(), COMPUTER);
  const closed = () => page.evaluate(() => document.documentElement.dataset.sidebar === "collapsed");
  await page.press("#close-sidebar");
  assert.equal(await closed(), true);
  await page.go("/jobs");
  assert.equal(await closed(), true, "after a reload too");
  await page.press("#open-sidebar");
  assert.equal(await closed(), false);
  await page.until("the names", () => document.querySelector("#close-sidebar").checkVisibility() && !document.querySelector("#open-sidebar").checkVisibility());
});

test("the sidebar answers the click itself, and a page change leaves nothing behind", async () => {
  const user = await person(20);
  await shift(user, await job(user, "Campus desk"), `${nextWeek(1)} 09:00`, `${nextWeek(1)} 12:00`);
  const page = await signIn(user, COMPUTER);
  const link = (address) => `nav[aria-label='Main navigation'] a[href='${address}']`;
  const lit = () => page.evaluate(() => [...document.querySelectorAll("[data-highlight=icon]")].map((part) => part.closest("a").getAttribute("href")));
  const settled = (address) => page.until(`${address} to settle`, (wanted) => location.pathname === wanted
    && !document.querySelector("#main-content > [aria-busy=true]")
    && !document.querySelector(".page-leaving")
    && !document.querySelector("#main-content").hasAttribute("data-arriving")
    && document.querySelector("#main-content").getAnimations().length === 0, address);
  for (const address of ["/shifts", "/calendar", "/jobs", "/"]) {
    // In the same task as the click, before any answer could have come.
    const { x, y } = await page.find(link(address));
    await page.evaluate((wanted) => {
      document.querySelector(wanted).addEventListener("click", () => queueMicrotask(() => setTimeout(() => {
        window.litOnClick = document.querySelector("[data-highlight=icon]").closest("a").getAttribute("href");
      })), { once: true });
    }, link(address));
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await settled(address);
    assert.equal(await page.evaluate(() => window.litOnClick), address);
    assert.deepEqual(await lit(), [address]);
  }
  // One click after another, without waiting: the last one wins.
  for (const address of ["/jobs", "/calendar", "/shifts"]) await page.evaluate((wanted) => document.querySelector(wanted).click(), link(address));
  await settled("/shifts");
  assert.deepEqual(await lit(), ["/shifts"]);
});

test("a tab tapped earlier is not lit again on the way back", async () => {
  const page = await signIn(await person(), PHONE);
  await page.press("nav[aria-label=Primary] a[href='/shifts']");
  await page.arrives("/shifts");
  await page.evaluate(() => history.back());
  await page.arrives("/");
  await page.until("the Overview tab", () => document.querySelector(".app-tab-slide").style.getPropertyValue("--tab-index") === "0");
});

test("cards moved, sized and hidden on the canvas are saved, and the Overview is drawn that way", async () => {
  const user = await person(20);
  const desk = await job(user, "Campus desk");
  await shift(user, desk, `${nextWeek(2)} 09:00`, `${nextWeek(2)} 13:00`);
  const saved = async () => (await one("select dashboard_cards as cards, dashboard_options as options from public.profiles where id = $1", [user.id]));
  const canvas = "dialog[open] [data-card]";
  const width = (page) => page.evaluate(() => parseFloat(document.querySelector("dialog [data-card=climb]").style.width));
  const save = async (page) => {
    await page.press("dialog[open] header button", "^save");
    await page.until("the canvas to close", () => !document.querySelector("dialog[open]") && location.pathname === "/" && !location.hash);
  };

  const page = await signIn(user);
  await page.go("/settings#dashboard");
  await page.press("a[href='/#arrange']");
  await page.find(canvas);
  const before = await width(page);
  await page.drag("[data-card=climb] [data-edge=right]", { x: -220 });
  await page.until("the card to get narrower", (was) => parseFloat(document.querySelector("dialog [data-card=climb]").style.width) < was, before);
  await page.drag("[data-card=climb] [data-edge=bottom]", { y: 90 });
  await page.press("[data-card=recent] button[title]");
  await page.until("the card to go", () => !document.querySelector("dialog [data-card=recent]"));
  assert.deepEqual((await saved()).options, {}, "nothing is stored before Save");
  await save(page);
  const { cards, options } = await saved();
  assert.ok(!cards.includes("recent") && cards.length === 8);
  assert.deepEqual(Object.keys(options.layout).sort(), [...cards].sort());
  const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(beyond <= 0, `the Overview is ${beyond} pixels too wide`);

  // Opened again it is as it was left, and leaving without a change asks nothing.
  await page.go("/settings#dashboard");
  await page.press("a[href='/#arrange']");
  await page.find(canvas);
  assert.ok(await width(page) < before);
  assert.equal(await page.evaluate(() => Boolean(document.querySelector("dialog [data-card=recent]"))), false);
  await page.press("dialog[open] header button", "^close$");
  await page.until("the canvas to close", () => !document.querySelector("dialog[open]"));

  // A phone has an order of its own, and leaves the computer's layout alone.
  const phone = await signIn(user, PHONE);
  await phone.go("/settings#dashboard");
  await phone.press("a[href='/#arrange']");
  await phone.drag(`${canvas}[data-card=${cards[0]}]`, { y: 260 });
  await save(phone);
  const after = await saved();
  assert.notEqual(after.cards[0], cards[0]);
  assert.deepEqual([...after.cards].sort(), [...cards].sort());
  assert.deepEqual(after.options.layout, options.layout);
});

test("arranging one design leaves the others alone, and a reset puts back only the one in use", async () => {
  const user = await person(20);
  const desk = await job(user, "Campus desk");
  await shift(user, desk, `${nextWeek(2)} 09:00`, `${nextWeek(2)} 13:00`);
  const SAVED = "select dashboard_cards as cards, dashboard_options as options from public.profiles where id = $1";
  const saved = () => one(SAVED, [user.id]);
  const page = await signIn(user);
  /** Sizes one card of the design in use and hides another, on the canvas opened from Settings. */
  const arrange = async (name, card) => {
    await page.go("/settings#dashboard");
    await page.press("a[href='/#arrange']", `^arrange ${name}$`);
    await page.drag("dialog[open] [data-card=climb] [data-edge=right]", { x: -220 });
    await page.press(`dialog[open] [data-card=${card}] button[title]`);
    await page.press("dialog[open] header button", "^save");
    await page.until("the canvas to close", () => !document.querySelector("dialog[open]") && !location.hash);
  };
  const pick = async (name) => {
    await page.press("label:has([name=dashboard-design])", `^${name}`);
    await page.until(`${name} to be saved`, (wanted) => [...document.querySelectorAll("a[href='/#arrange']")].some((link) => link.textContent === `Arrange ${wanted}`), name);
  };

  await arrange("flow", "recent");
  const flow = await saved();
  assert.ok(!flow.cards.includes("recent") && flow.options.layout);

  // Classic is still as it comes, and what is done to it stays in it.
  await page.go("/settings#dashboard");
  await pick("Classic");
  const classic = await saved();
  assert.ok(classic.cards.includes("recent") && !classic.options.layout);
  await arrange("classic", "history");
  await page.go("/settings#dashboard");
  await pick("Flow");
  const back = await saved();
  assert.deepEqual([back.cards, back.options.layout], [flow.cards, flow.options.layout]);
  assert.ok(!back.options.otherDesigns.classic.cards.includes("history"));

  // Reset, undone and done again.
  await page.press("button", "^reset flow$");
  await eventually("Flow as it comes", `select cardinality(cards) as cards, options->'layout' as layout, options ? 'otherDesigns' as others from (${SAVED}) saved`, [user.id], { cards: 9, layout: null, others: true });
  await page.press("button", "^undo reset$");
  await eventually("Flow as it was", `select to_jsonb(cards) as cards, options->'layout' as layout from (${SAVED}) saved`, [user.id], { cards: flow.cards, layout: flow.options.layout });
  await page.press("button", "^reset flow$");
  await eventually("Flow as it comes again", `select options->'layout' as layout from (${SAVED}) saved`, [user.id], { layout: null });
  await pick("Classic");
  const last = await saved();
  assert.ok(!last.cards.includes("history") && last.options.layout && !last.options.otherDesigns);
});

test("a job is added, and its page saves only the field that changed", async () => {
  const user = await person();
  const page = await signIn(user, PHONE, "/jobs/new");
  await page.type("[name=name]", "Library");
  await page.type("[name=hourlyRate]", "15.37");
  await page.type("[name=taxRate]", "10.5");
  await page.type("[name=weeklyLimitHours]", "12");
  await page.press("form:has([name=hourlyRate]) button[type=submit]");
  const JOB = "select name, hourly_rate_cents as rate, tax_rate_basis_points as tax, weekly_limit_minutes as limit from public.jobs where user_id = $1";
  await eventually("the new job", JOB, [user.id], { name: "Library", rate: 1537, tax: 1050, limit: 720 });

  // Adding a job lands where its details are changed.
  const { id } = await one("select id from public.jobs where user_id = $1", [user.id]);
  await page.until("the new job's page", (address) => location.pathname.startsWith(address), `/jobs/${id}`);
  // Changed on another device while this page is open. It has to survive.
  await db.query("update public.jobs set name = 'Main library' where id = $1", [id]);
  await page.type("[name=hourlyRate]", "16.00");
  await page.leave();
  await eventually("the new rate", JOB, [user.id], { name: "Main library", rate: 1600, tax: 1050, limit: 720 });
});

test("a shift typed on a phone and saved at once is stored and paid as typed", async () => {
  const user = await person();
  await job(user, "Campus desk", 1537, 1050);
  const day = nextWeek(3);
  const page = await signIn(user, PHONE, `/shifts/new?date=${day}`);
  await page.type("#startsAt-time", "9:10 am");
  await page.type("#endsAt-time", "1:27 pm");
  await page.press(SAVE);
  await page.arrives("/shifts");
  // 4 h 17 min at $15.37 is $65.83. 10.5% tax is $6.91.
  assert.deepEqual(await shiftsOf(user), [{ start: `${day} 09:10`, end: `${day} 13:27`, net: 5892 }]);
  const { id } = await one("select id from public.shifts where user_id = $1", [user.id]);
  await page.until("the shift on the page", (address) => document.querySelector(`a[href^="${address}"]`) !== null, `/shifts/${id}/edit`);
});

test("the shift log turns week by week, zooms out to its month and year, filters, and stays closed when it was closed", async () => {
  const user = await person();
  const desk = await job(user, "Campus desk", 2000, 0);
  // Wednesdays, so a week that two months share is listed in the one it is shown under.
  const [older, last, next] = [nextWeek(-18), nextWeek(-11), nextWeek(3)];
  for (const day of [older, last, next]) await shift(user, desk, `${day} 09:00`, `${day} 13:00`);
  const front = (page, name) => page.until(`${name} in front`, (wanted) => {
    const cards = [...document.querySelectorAll("[data-front]")];
    return cards.length === 1 && cards[0].getAttribute("aria-label") === wanted && !cards[0].parentElement.hasAttribute("data-moving");
  }, name);

  const page = await signIn(user, COMPUTER, "/shifts");
  await front(page, "This week");
  const wheel = (deltaY) => page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 640, y: 500, deltaX: 0, deltaY });
  await wheel(100);
  await front(page, "Last week");
  await page.until("its shift", () => document.querySelector("[data-front]").innerText.includes("Campus desk"));
  await wheel(-100);
  await front(page, "This week");
  // The mouse stood still while the rows went by under it: that asks the server for nothing.
  const asked = await page.evaluate(() => performance.getEntriesByType("resource").map(({ name }) => new URL(name).pathname).filter((path) => /^\/shifts\/(new|.+\/edit)$/.test(path)));
  assert.deepEqual(asked, []);
  await page.press("button[aria-label='Earlier week']");
  await front(page, "Last week");

  // Out to the month, where the week opens in its place, and on to the year and back in.
  await page.press("[aria-label='Show by'] button", "Month");
  await page.press(`[data-front] [data-week="${nextWeek(-14)}"] button[aria-expanded=false]`);
  await page.until("the week to open", (week) => document.querySelector(`[data-front] [data-week="${week}"]`).innerText.includes("Campus desk"), nextWeek(-14));
  await page.press("[aria-label='Show by'] button", "Year");
  await page.press(`[data-front] [data-month="${last.slice(0, 7)}"]`);
  await page.until("the month again", (week) => document.querySelector(`[data-front] [data-week="${week}"]`) !== null, nextWeek(-14));
  await page.press("[aria-label='Show by'] button", "Week");
  await front(page, "Last week");

  // The browser's Back finds the week that was in front.
  await page.press(`[data-front] a[href*="/edit"]`);
  await page.until("the shift form", () => /^\/shifts\/.+\/edit$/.test(location.pathname) && document.querySelector("[name=startsAt]") !== null);
  await page.evaluate(() => history.back());
  await page.arrives("/shifts");
  await front(page, "Last week");

  await page.press("[role=combobox][aria-labelledby*=deck-show]");
  await page.press("[role=option]", "Upcoming");
  await page.until("the filter in the address", () => location.search.includes("show=upcoming"));
  await front(page, "Next week");
  await page.press("[role=combobox][aria-labelledby*=deck-show]");
  await page.press("[role=option]", "All shifts");
  await page.until("no filter", () => !location.search);

  // Closed, the weeks are a list, also after a reload. Pressed, one opens again in the deck.
  await page.press("[data-front] button[aria-expanded=true]");
  const listed = () => document.querySelectorAll("[data-listed] button[aria-expanded=false]").length >= 3;
  await page.until("the list", listed);
  await page.go("/shifts");
  await page.until("the list again", listed);
  await page.press("section[aria-label='Last week'] button[aria-expanded=false]");
  await front(page, "Last week");

  // A thumb turns them too, and nothing is wider than a small phone.
  const phone = await signIn(user, { ...PHONE, width: 320 }, "/shifts");
  await front(phone, "This week");
  const touch = (type, y) => phone.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 120, y }] });
  await touch("touchStart", 560);
  // Slowly, and held at the end, so that no swing of the page carries it further.
  for (let step = 1; step <= 10; step += 1) { await touch("touchMove", 560 - step * 17); await new Promise((resolve) => setTimeout(resolve, 30)); }
  await new Promise((resolve) => setTimeout(resolve, 200));
  await touch("touchEnd");
  await front(phone, "Last week");
  await phone.press("button", "^This week$");
  await front(phone, "This week");
  const beyond = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(beyond <= 0, `the shift log is ${beyond} pixels too wide`);
});

test("a job's usual unpaid break is filled in on a new shift, can be changed there, and leaves saved ones alone", async () => {
  const user = await person();
  const desk = await job(user, "Campus desk", 2000, 0);
  await shift(user, desk, `${nextWeek(1)} 09:00`, `${nextWeek(1)} 17:00`);
  await db.query("update public.jobs set usual_unpaid_break_minutes = 30 where id = $1", [desk]);
  const page = await signIn(user, PHONE, `/shifts/new?jobId=${desk}&startsAt=${nextWeek(2)}T09:00&endsAt=${nextWeek(2)}T17:00`);
  assert.equal(await page.value("[name=unpaidBreak]:checked"), "30");
  await page.press("label:has([name=unpaidBreak][value='45'])");
  await page.press(SAVE);
  await page.arrives("/shifts");
  // 7 h 15 min at $20 is $145, and the shift saved before the job had a break is still paid for 8 h.
  assert.deepEqual((await shiftsOf(user)).map((row) => row.net), [16000, 14500]);
});

test("a shift past the weekly limit is refused, keeps what was typed, and fits once shorter", async () => {
  const user = await person(10);
  const desk = await job(user, "Campus desk");
  await shift(user, desk, `${nextWeek(1)} 09:00`, `${nextWeek(1)} 17:00`);
  const day = nextWeek(4);
  const page = await signIn(user, COMPUTER, `/shifts/new?date=${day}`);
  await page.type("#startsAt-time", "9:00 am");
  await page.type("#endsAt-time", "11:01 am");
  await page.press(SAVE);
  await page.find(ALERT);
  assert.equal((await shiftsOf(user)).length, 1, "nothing is saved past the limit");
  assert.equal(await page.value("[name=startsAt]"), `${day}T09:00`);
  await page.type("#endsAt-time", "11:00 am");
  await page.press(SAVE);
  await page.arrives("/shifts");
  assert.equal((await shiftsOf(user)).length, 2, "exactly the limit fits");
});

test("an edit keeps the pay rate of its day, and never undoes a change made elsewhere unasked", async () => {
  const user = await person();
  const desk = await job(user, "Campus desk", 2000, 0);
  const day = nextWeek(2);
  const id = await shift(user, desk, `${day} 09:00`, `${day} 13:00`);
  await db.query("update public.jobs set hourly_rate_cents = 9900 where id = $1", [desk]);
  const page = await signIn(user, COMPUTER, `/shifts/${id}/edit`);
  await page.type("#endsAt-time", "2:00 pm");
  await db.query("update public.shifts set starts_at = starts_at + interval '1 hour' where id = $1", [id]);
  await page.press(SAVE);
  await page.find(ALERT);
  assert.deepEqual(await shiftsOf(user), [{ start: `${day} 10:00`, end: `${day} 13:00`, net: 6000 }], "the first press only asks");
  await page.press(SAVE);
  await page.arrives("/shifts");
  assert.deepEqual(await shiftsOf(user), [{ start: `${day} 09:00`, end: `${day} 14:00`, net: 10000 }]);
});

test("a lost connection or a lost answer keeps the form, and never stores the shift twice", async () => {
  const user = await person();
  await job(user, "Campus desk", 2000, 0);
  const day = nextWeek(5);
  const page = await signIn(user, PHONE, `/shifts/new?date=${day}`);
  await page.type("#startsAt-time", "8:00 am");
  await page.type("#endsAt-time", "10:00 am");
  await page.offline(true);
  await page.press(SAVE);
  await page.find(ALERT);
  assert.equal(await page.value("[name=endsAt]"), `${day}T10:00`);
  await page.offline(false);

  // This time the shift is stored, but nobody hears about it.
  await page.losePostAnswers(true);
  await page.press(SAVE);
  await eventually("the first copy", "select count(*)::integer as shifts from public.shifts where user_id = $1", [user.id], { shifts: 1 });
  await page.find(ALERT);
  const lost = await page.text(ALERT);
  await page.losePostAnswers(false);
  page.problems = page.problems.filter((problem) => !/ERR_(?:INTERNET_DISCONNECTED|CONNECTION_RESET)/.test(problem));
  await page.press(SAVE);
  await page.until("another answer", (alert, before) => document.querySelector(alert)?.innerText !== before, ALERT, lost);
  assert.deepEqual(await shiftsOf(user), [{ start: `${day} 08:00`, end: `${day} 10:00`, net: 4000 }]);
});

test("the weekly limit saves by itself, and a typing slip is never read as no limit", async () => {
  const user = await person(20);
  const LIMIT = "select global_weekly_limit_minutes as limit, time_zone as zone from public.profiles where id = $1";
  const page = await signIn(user, COMPUTER, "/settings");
  await page.press("a[href='#week']");
  await page.type("[name=globalWeeklyLimitHours]", "2o");
  await page.leave();
  await page.find("#settings-weekly-limit-error, form:has([name=globalWeeklyLimitHours]) [role=alert]");
  assert.deepEqual(await one(LIMIT, [user.id]), { limit: 1200, zone: ZONE });
  await page.type("[name=globalWeeklyLimitHours]", "17.5");
  await page.leave();
  await eventually("the new limit", LIMIT, [user.id], { limit: 1050, zone: ZONE });
  await page.go("/settings");
  await page.press("a[href='#week']");
  await page.find("[name=globalWeeklyLimitHours]");
  assert.equal(await page.value("[name=globalWeeklyLimitHours]"), "17.5");
});

test("a job's pay period is clicked on a calendar, and deductions come and go in place", async () => {
  const user = await person();
  const desk = await job(user, "Campus desk", 2000, 1000);
  const PAY = "select pay_schedule as kind, pay_interval_weeks as weeks, pay_anchor_date::text as start, pay_month_day as day, payday_offset_days as payday from public.jobs where id = $1";
  const CUTS = "select coalesce(string_agg(name || ' ' || rate_basis_points, ', ' order by name), '') as cuts from public.job_deductions where job_id = $1";
  const page = await signIn(user, COMPUTER, `/jobs/${desk}/settings`);
  await page.press("label:has([name=payFrequency][value='2w'])");
  // A press while the page streams in finds the server's copy of the radios too, and React fails unless a form keeps them apart.
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("main input[type=radio]")].every((radio) => radio.form)), "every radio stands in a form");
  const start = await page.until("a day of the calendar", () => [...document.querySelectorAll("[data-day]")][8]?.dataset.day);
  await page.press(`[data-day='${start}']`);
  await eventually("the clicked day", PAY, [desk], { kind: "every_n_weeks", weeks: 2, start, day: null, payday: null });
  // The payday is clicked on the same calendar, once it is what a click sets.
  await page.press("#pay-period button[aria-pressed=false]", "^payday");
  const payday = await page.evaluate((first) => new Date(Date.parse(first) + 18 * 86_400_000).toISOString().slice(0, 10), start);
  await page.press(`[data-day='${payday}']`);
  await eventually("the clicked payday", PAY, [desk], { kind: "every_n_weeks", weeks: 2, start, day: null, payday: 5 });
  await page.press("button[aria-label='Remove payday']");
  await eventually("no payday", PAY, [desk], { kind: "every_n_weeks", weeks: 2, start, day: null, payday: null });
  await page.press("label:has([name=payFrequency][value=monthly])");
  await eventually("a monthly schedule", PAY, [desk], { kind: "monthly_day", weeks: null, start: null, day: 1, payday: null });

  await page.press("#deductions button", "add deduction");
  await page.type("#deduction-name", "Union dues");
  await page.type("#deduction-rate", "95");
  await page.press("form:has(#deduction-name) button[type=submit], form:has(#deduction-name) button:not([type])");
  await page.find("#deduction-rate-error");
  assert.deepEqual(await one(CUTS, [desk]), { cuts: "" }, "tax and deductions together never pass 100%");
  await page.type("#deduction-rate", "2.5");
  await page.press("form:has(#deduction-name) button[type=submit], form:has(#deduction-name) button:not([type])");
  await eventually("the deduction", CUTS, [desk], { cuts: "Union dues 250" });
  await page.press("button[aria-label='Remove Union dues']");
  await eventually("no deduction", CUTS, [desk], { cuts: "" });
});

test("a raise asks about planned shifts, changes only those from the chosen day, and stays on offer after Not now", async () => {
  const user = await person();
  const media = await job(user, "Multimedia", 1700, 0);
  const day = async (offset) => (await one(`select to_char((now() at time zone '${ZONE}')::date + $1::integer, 'YYYY-MM-DD') as day`, [offset])).day;
  for (const offset of [-3, 2, 40]) await shift(user, media, `${await day(offset)} 09:00`, `${await day(offset)} 13:00`);
  const pay = async () => (await shiftsOf(user)).map(({ net }) => net);
  const ASK = "form:has(#planned-pay-from)";

  const page = await signIn(user, PHONE, `/jobs/${media}/settings`);
  await page.find("[name=hourlyRate]");
  assert.equal(await page.evaluate(() => /planned shift/i.test(document.querySelector("#pay").textContent)), false, "nothing to say while the pay is the same");
  await page.type("[name=hourlyRate]", "18.50");
  await page.leave();
  await page.find(ASK);
  assert.ok(await page.evaluate((form) => document.querySelector(form).closest("dialog:modal") !== null, ASK), "it asks in a pop-up");
  await page.press(`${ASK} button[type=button]`, "^not now$");
  await page.until("the question to close", (form) => !document.querySelector(form), ASK);
  assert.deepEqual(await pay(), [6800, 6800, 6800], "a raise by itself changes no shift");

  // Later, or with the raise typed before this was here: still on offer.
  await page.go(`/jobs/${media}/settings`);
  await page.press("#pay button", "^use the new pay$");
  await page.press("#planned-pay-from");
  // The same day next month lies between the two planned shifts.
  await page.press(`${ASK} button[aria-label='Next month']`);
  await page.press(`${ASK} [data-focused]`);
  await page.press(`${ASK} button:not([type=button])`, "^update 1 shift");
  await page.until("the question to close", (form) => !document.querySelector(form), ASK);
  assert.deepEqual(await pay(), [6800, 6800, 7400], "only from the chosen day");
  await page.press("#pay button", "^use the new pay$");
  await page.press(`${ASK} button:not([type=button])`, "^update 1 shift");
  await page.until("no planned shift at older pay", () => !/planned shift/i.test(document.querySelector("#pay").textContent));
  assert.deepEqual(await pay(), [6800, 7400, 7400], "the worked shift keeps its pay");
});

test("clocking in and out logs the time in between", async () => {
  const user = await person();
  await job(user, "Campus desk", 2000, 0);
  const page = await signIn(user, PHONE);
  await page.press("form:has([name=jobId]) button[type=submit]");
  await page.find("form:has([name=startedAt]) button[type=submit]");
  // Two hours and five minutes go by.
  await db.query("update public.shift_timers set started_at = started_at - interval '125 minutes' where user_id = $1", [user.id]);
  await page.go("/");
  await page.press("form:has([name=startedAt]) button[type=submit]");
  await eventually("the logged shift", "select round(extract(epoch from ends_at - starts_at) / 60)::integer as minutes, (select count(*)::integer from public.shift_timers where user_id = $1) as running from public.shifts where user_id = $1", [user.id], { minutes: 125, running: 0 });
});

test("a year's story steps from its first part to its last and goes back to the report it was opened from", async () => {
  const user = await person();
  const desk = await job(user, "Information Technology Services Help Desk", 2000, 1000);
  const cafe = await job(user, "River café", 1500, 0);
  const year = Number(nextWeek(0).slice(0, 4)) - 2;
  for (const day of ["02", "03", "04"]) await shift(user, desk, `${year}-03-${day} 09:00`, `${year}-03-${day} 13:00`);
  await shift(user, cafe, `${year}-06-05 20:00`, `${year}-06-06 02:00`);
  for (const size of [COMPUTER, PHONE]) {
    const page = await signIn(user, size, `/pay-periods?view=report&year=${year}`);
    await page.press(`a[href^='/year/${year}']`);
    await page.arrives(`/year/${year}`);
    const part = () => page.until("the story", () => document.querySelector("[data-slide]")?.dataset.slide);
    const parts = [await part()];
    while (parts.at(-1) !== "end") {
      await page.press("[data-slide] button[aria-label=Next]");
      await page.until("the next part", (before) => document.querySelector("[data-slide]").dataset.slide !== before, parts.at(-1));
      parts.push(await part());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${parts.at(-1)} fits the screen`);
    }
    assert.deepEqual(parts, ["start", "hours", "days", "pay", "week", "longest", "job", "end"]);
    // 12 hours at $20 less a tenth, and 6 at $15.
    assert.match(await page.text("[data-slide]"), /18h[\s\S]*\$306\.00/);
    await page.press("[data-slide] section a[href^='/pay-periods']");
    await page.arrives("/pay-periods");
  }
});

test("the tenth shift is celebrated once: its card stays closed", async () => {
  const user = await person();
  const desk = await job(user, "Campus desk");
  const year = Number(nextWeek(0).slice(0, 4)) - 2;
  for (let day = 10; day < 19; day += 1) await shift(user, desk, `${year}-03-${day} 09:00`, `${year}-03-${day} 10:00`);
  const page = await signIn(user, PHONE);
  await page.find("form:has([name=jobId]) button[type=submit]");
  assert.equal(await page.text("[data-milestone]"), undefined, "nine shifts long ago are no news");
  await db.query("insert into public.shifts (user_id, job_id, starts_at, ends_at) values ($1, $2, now() - interval '30 hours', now() - interval '28 hours')", [user.id, desk]);
  await page.go("/");
  await page.press("[data-milestone='shifts:10'] button");
  await eventually("the closed card", "select milestones_seen as seen from public.profiles where id = $1", [user.id], { seen: ["shifts:10"] });
  await page.go("/");
  await page.find("form:has([name=jobId]) button[type=submit]");
  await page.until("the page to finish loading", () => new Promise((resolve) => setTimeout(() => resolve(true), 800)));
  assert.equal(await page.text("[data-milestone]"), undefined, "a closed card stays away");
});

// The pop-up is there in January alone, and so is its test.
const LAST_YEAR = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date()).replace(/^(\d{4})-(\d{2}).*/, (_, year, month) => month === "01" ? String(year - 1) : "");
test("a finished year opens the Overview once, whether it is put off or its story played", { skip: !LAST_YEAR && "not January" }, async () => {
  const notice = "[data-year-notice]";
  for (const [size, press] of [[COMPUTER, "button"], [PHONE, "a"]]) {
    const user = await person();
    const desk = await job(user, "Campus desk");
    for (const day of ["02", "03", "04"]) await shift(user, desk, `${LAST_YEAR}-03-${day} 09:00`, `${LAST_YEAR}-03-${day} 13:00`);
    const page = await signIn(user, size);
    await page.press(`${notice} ${press}`);
    if (press === "a") {
      await page.arrives(`/year/${LAST_YEAR}`);
      await page.find("[data-slide]");
    }
    await eventually("the year that was met", "select milestones_seen as seen from public.profiles where id = $1", [user.id], { seen: [`year:${LAST_YEAR}`] });
    await page.go("/");
    await page.find("form:has([name=jobId]) button[type=submit]");
    await page.until("the page to finish loading", () => new Promise((resolve) => setTimeout(() => resolve(true), 800)));
    assert.equal(await page.text(notice), undefined, "it does not open twice");
  }
});

test("one person's shift and job are not there for another", async () => {
  const [owner, visitor] = [await person(), await person()];
  const desk = await job(owner, "A secret desk");
  const id = await shift(owner, desk, `${nextWeek(2)} 09:00`, `${nextWeek(2)} 13:00`);
  await job(visitor, "Cafe");
  const page = await signIn(visitor);
  for (const address of [`/shifts/${id}/edit`, `/jobs/${desk}`, `/jobs/${desk}/settings`]) {
    await page.go(address);
    await page.until("the page to draw", () => document.querySelector("h1") && !document.querySelector("[aria-busy=true]"));
    assert.equal(await page.evaluate(() => document.querySelector("[name=startsAt], [name=hourlyRate]") !== null || document.body.innerText.includes("A secret desk")), false, address);
  }
});

test("an admin picks the public pages' design, it is on record, and nobody else gets to the switch", async () => {
  const page = await signIn(await person(), COMPUTER);
  await page.go("/admin/design");
  await page.arrives("/");

  const admin = { ...await person(), email: "admin@example.com" };
  await db.query("update auth.users set email = $2 where id = $1", [admin.id, admin.email]);
  const own = await signIn(admin, PHONE, "/admin/design");
  for (const design of ["current", "new"]) {
    await own.press(`button[name=design][value=${design}]`);
    await own.until(`${design} to be live`, (chosen) => document.querySelector(`[data-design=${chosen}]`) && !document.querySelector(`button[value=${chosen}]`), design);
    assert.deepEqual(await one("select public_design from public.site_settings"), { public_design: design });
  }
  const { rows } = await db.query("select action from public.audit_events where actor_id = $1 order by created_at", [admin.id]);
  assert.deepEqual(rows.map((row) => row.action), ["public_design.current", "public_design.new"]);
});

test("every admin page draws and fits a small phone, and a move between sections keeps the menu", async () => {
  const someone = await person();
  await shift(someone, await job(someone, "Campus desk"), `${nextWeek(1)} 09:00`, `${nextWeek(1)} 13:00`);
  const admin = { ...await person(), email: "admin@example.com" };
  await db.query("delete from auth.users where email = $1", [admin.email]);
  await db.query("update auth.users set email = $2 where id = $1", [admin.id, admin.email]);
  const page = await signIn(admin, { ...PHONE, width: 320 }, "/admin");
  for (const address of ["/admin", "/admin/users", `/admin/users/${someone.id}`, "/admin/games", "/admin/integrations", "/admin/announcements", "/admin/design", "/admin/audit", "/admin/health"]) {
    await page.go(address);
    await page.until(`${address} to draw`, () => document.querySelector("main h1, main h2") && !document.querySelector("[aria-busy=true]"));
    assert.equal(await page.evaluate(() => document.querySelectorAll("nav[aria-label='Admin sections'] [aria-current=page]").length), 1, address);
    const beyond = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(beyond <= 0, `${address} is ${beyond} pixels too wide`);
  }
  await page.evaluate(() => { window.kept = document.querySelector("nav[aria-label='Admin sections']"); });
  await page.press("nav[aria-label='Admin sections'] a[href='/admin/users']");
  await page.arrives("/admin/users");
  await page.until("the users", (email) => document.querySelector("main").innerText.includes(email), someone.email);
  assert.equal(await page.evaluate(() => window.kept === document.querySelector("nav[aria-label='Admin sections']")), true);
});
