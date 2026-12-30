// A small driver for the Chrome that is already on the machine, over its DevTools
// protocol, so the browser tests need no package of their own. Set BROWSER to a
// Chromium program if none of the usual names is found.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const COMPUTER = { width: 1280, height: 900, mobile: false };
export const PHONE = { width: 390, height: 844, mobile: true };
const PATIENCE_MS = 15_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function program() {
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome.exe", "msedge.exe"];
  const folders = [...(process.env.PATH ?? "").split(path.delimiter), "/Applications/Google Chrome.app/Contents/MacOS", "C:\\Program Files\\Google\\Chrome\\Application", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application"];
  const found = process.env.BROWSER ?? folders.flatMap((folder) => names.map((name) => path.join(folder, name))).find(existsSync);
  if (!found) throw new Error("No Chrome found. Set BROWSER to a Chromium program.");
  return found;
}

export async function launch(origin) {
  const profile = mkdtempSync(path.join(tmpdir(), "shiftsentry-browser-"));
  // Chrome refuses its sandbox to root, which is who runs in a container.
  const chrome = spawn(program(), ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-proxy-server", "--disable-dev-shm-usage", "--disable-background-networking", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let waited = 0; !existsSync(portFile) || !readFileSync(portFile, "utf8").includes("\n"); waited += 50) {
    // The first start on a machine can take far longer than any page.
    if (waited > 60_000 || chrome.exitCode !== null) throw new Error("Chrome did not start.");
    await sleep(50);
  }
  const [port, address] = readFileSync(portFile, "utf8").split("\n");
  const socket = new WebSocket(`ws://127.0.0.1:${port}${address}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  const listeners = new Map();
  let last = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    // An answer to something sent, or news from one of the pages.
    const listener = message.id ? waiting.get(message.id) : listeners.get(message.sessionId);
    waiting.delete(message.id);
    if (typeof listener === "function") listener(message);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, ({ error, result }) => (error ? reject(new Error(`${method}: ${error.message}`)) : resolve(result)));
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });

  return {
    /** A page with cookies and storage of its own. */
    async open({ width, height, mobile } = COMPUTER) {
      const { browserContextId } = await send("Target.createBrowserContext");
      const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const page = new Page((method, params) => send(method, params, sessionId), origin, mobile);
      listeners.set(sessionId, (message) => page.heard(message));
      for (const domain of ["Page", "Runtime", "Network", "Log"]) await page.send(`${domain}.enable`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      if (mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
      page.close = () => send("Target.disposeBrowserContext", { browserContextId });
      return page;
    },
    async close() {
      const gone = new Promise((resolve) => chrome.once("exit", resolve));
      await send("Browser.close").catch(() => chrome.kill());
      await gone;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

class Page {
  /** What went wrong on the page by itself: script errors, refused resources, answers from 500 up. */
  problems = [];

  constructor(send, origin, mobile) { Object.assign(this, { send, origin, mobile }); }

  heard({ method, params }) {
    if (method === "Fetch.requestPaused") this.send("Fetch.failRequest", { requestId: params.requestId, errorReason: "ConnectionReset" }).catch(() => {});
    if (method === "Runtime.exceptionThrown") this.problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Log.entryAdded" && params.entry.level === "error" && !/status of 4\d\d/.test(params.entry.text)) this.problems.push(`${params.entry.text} ${params.entry.url ?? ""}`);
    if (method === "Network.responseReceived" && params.response.status >= 500) this.problems.push(`${params.response.status} ${params.response.url}`);
  }

  /** Runs a function in the page and gives back what it returns. */
  async evaluate(run, ...args) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression: `(${run})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  /** Asks again until the answer is truthy. A page that is being replaced counts as "not yet". */
  async until(what, run, ...args) {
    const end = Date.now() + PATIENCE_MS;
    for (;;) {
      const value = await this.evaluate(run, ...args).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`Waited for ${what}. On ${await this.evaluate(() => `${location.pathname}: ${document.body.innerText.slice(0, 600)}`)}`);
      await sleep(40);
    }
  }

  async go(address) {
    await this.send("Page.navigate", { url: new URL(address, this.origin).href });
    await this.until(`${address} to load`, () => location.href !== "about:blank" && document.readyState === "complete");
  }

  arrives(pathname) { return this.until(`the address ${pathname}`, (wanted) => location.pathname === wanted && document.readyState === "complete", pathname); }

  /**
   * The middle of the first match that can be used: in reach, enabled, picked up
   * by React and no longer moving, nor is the page under it (a tip that opens
   * glides into view). `text` narrows the matches by what they say.
   */
  async find(selector, text) {
    let before = "";
    for (;;) {
      const spot = await this.until(`${selector}${text ? ` saying ${text}` : ""}`, (wanted, words, seen) => {
        const usable = [...document.querySelectorAll(wanted)].find((element) => {
          let node = element;
          while (node && !Object.keys(node).some((key) => key.startsWith("__reactProps"))) node = node.parentElement;
          return node && !element.disabled && element.checkVisibility({ visibilityProperty: true }) && (!words || new RegExp(words, "i").test(element.innerText));
        });
        if (!usable) return null;
        const middle = () => { const { x, y, width, height } = usable.getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 }; };
        // On screen but under the phone's tab bar is out of reach too: a press there lands on the bar.
        const reached = () => { const { x, y } = middle(), top = document.elementFromPoint(x, y); return top && (usable.contains(top) || top.contains(usable)); };
        // The shift log's cards turn with the page's scroll, so there it moves only for what is off the screen.
        const aside = usable.closest(".deck-page") && middle().y > 0 && middle().y < innerHeight;
        if (!aside && (!seen || !reached())) usable.scrollIntoView({ block: "center", behavior: "instant" });
        // Three frames, so that anything about to move the page has begun to.
        return new Promise((resolve) => { const frame = (left) => (left ? requestAnimationFrame(() => frame(left - 1)) : resolve(middle())); frame(3); });
      }, selector, text, before !== "");
      if (JSON.stringify(spot) === before) return spot;
      before = JSON.stringify(spot);
      await sleep(40);
    }
  }

  /** A click, or a tap on a phone. */
  async press(selector, text) {
    const { x, y } = await this.find(selector, text);
    if (this.mobile) {
      await this.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      return this.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"]) await this.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }

  /** Takes hold in the middle of the first match and lets go `by` pixels away. On a phone it is held a moment first. */
  async drag(selector, { x: across = 0, y: down = 0 }) {
    const { x, y } = await this.find(selector);
    const at = (type, part) => {
      const spot = { x: x + across * part, y: y + down * part };
      return this.mobile
        ? this.send("Input.dispatchTouchEvent", { type: { down: "touchStart", move: "touchMove", up: "touchEnd" }[type], touchPoints: type === "up" ? [] : [spot] })
        : this.send("Input.dispatchMouseEvent", { type: { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" }[type], ...spot, button: "left", buttons: type === "up" ? 0 : 1, clickCount: 1 });
    };
    if (!this.mobile) await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await at("down", 0);
    if (this.mobile) await sleep(500);
    for (let step = 1; step <= 8; step += 1) { await at("move", step / 8); await sleep(20); }
    await at("up", 1);
  }

  /** Replaces what a box holds, and stays in it. */
  async type(selector, text) {
    await this.press(selector);
    await this.until(`${selector} to take the cursor`, (wanted) => { const box = document.querySelector(wanted); if (document.activeElement !== box) return false; box.select(); return true; }, selector);
    await this.send("Input.insertText", { text });
  }

  async leave() { await this.evaluate(() => document.activeElement.blur()); }
  value(selector) { return this.evaluate((wanted) => document.querySelector(wanted)?.value, selector); }
  text(selector) { return this.evaluate((wanted) => document.querySelector(wanted)?.innerText, selector); }
  async offline(offline) { await this.send("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); }
  /** While on, the site gets and handles what the page posts, but its answer never arrives. */
  async losePostAnswers(lose) { await this.send(...(lose ? ["Fetch.enable", { patterns: [{ urlPattern: "*", resourceType: "Fetch", requestStage: "Response" }] }] : ["Fetch.disable"])); }
  async picture(file) { const { data } = await this.send("Page.captureScreenshot", { format: "png" }); writeFileSync(file, Buffer.from(data, "base64")); }
}
