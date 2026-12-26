// Runs the browser tests: the production build of the app, signed in, over a
// throwaway Postgres with every migration and made-up people in it.
//
//   npm run test:browser                  (needs Docker and a Chrome)
//   npm run test:browser -- --skip-build  (reuse the build of the last run)
//
// Nothing here can reach the live site or its database: the build is told that
// Supabase is at 127.0.0.1 (supabase.mjs), and no .env file is read. It leaves a
// build with that address in .next, so build again before using it for anything else.
import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { startSupabase } from "./supabase.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const NEXT = createRequire(import.meta.url).resolve("next/dist/bin/next");
const SUPABASE_PORT = 54391;
const SITE_PORT = 3391;
const SITE = `http://127.0.0.1:${SITE_PORT}`;
const WORK = mkdtempSync(path.join(tmpdir(), "shiftsentry-browser-tests-"));
const SITE_LOG = path.join(WORK, "site.log");
const CONTAINER = `shiftsentry-browsertest-${process.pid}`;
const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);

const docker = (args, input) => execFileSync("docker", args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
const migrations = readdirSync(path.join(ROOT, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort();
const sql = (file) => readFileSync(path.join(ROOT, "supabase", file), "utf8");

async function database() {
  docker(["run", "-d", "--name", CONTAINER, "-e", "POSTGRES_PASSWORD=postgres", "-e", "POSTGRES_DB=app", "-e", "PGPASSWORD=postgres", "-p", "127.0.0.1::5432", "postgres:17-alpine"]);
  const address = docker(["port", CONTAINER, "5432/tcp"]).split("\n")[0].trim();
  const pool = new pg.Pool({ connectionString: `postgresql://postgres:postgres@${address}/app`, max: 12 });
  pool.on("error", () => {});
  // Over TCP, for the reason given in scripts/run-sql-tests.sh.
  for (let tries = 0; ; tries += 1) {
    if (await pool.query("select 1").then(() => true, () => false)) break;
    if (tries > 240) throw new Error("Postgres did not become ready.");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const script = ["\\set ON_ERROR_STOP on", sql("tests/harness/stubs.sql"), ...migrations.map((name) => `begin;\n${sql(`migrations/${name}`)}\ncommit;`), "grant usage on schema auth to anon, authenticated, service_role; alter role service_role bypassrls;"].join("\n");
  docker(["exec", "-i", CONTAINER, "psql", "-h", "127.0.0.1", "-U", "postgres", "-d", "app", "-q", "-o", "/dev/null"], script);
  return { pool, url: `postgresql://postgres:postgres@${address}/app?schema=public` };
}

/** Runs a program and gives back its exit code. */
const finish = (child) => new Promise((resolve) => child.once("exit", (code) => resolve(code ?? 1)));

const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/SUPABASE|DATABASE_URL|GOOGLE_|TURNSTILE|ADMIN_EMAIL/.test(name))),
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${SUPABASE_PORT}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_browser_tests",
  // Set, so that no .env file can fill them in.
  SUPABASE_SECRET_KEY: "sb_secret_browser_tests",
  ADMIN_EMAIL_ALLOWLIST: "admin@example.com",
  GOOGLE_CALENDAR_ENABLED: "",
  TURNSTILE_SITE_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
};

const BUILD_LOG = path.join(WORK, "build.log");
/** Runs Next.js, and keeps what it says in a file. */
function next(args, url, file) {
  const log = openSync(file, "a");
  const child = spawn(process.execPath, [NEXT, ...args], { cwd: ROOT, env: { ...env, DATABASE_URL: url }, stdio: ["ignore", log, log] });
  closeSync(log);
  return child;
}

let site;
let pool;
let supabase;
let code = 1;
try {
  // As `npm run build` does first: /open-source-licenses reads the list this writes.
  if (!process.argv.includes("--skip-build")) execFileSync(process.execPath, [path.join(ROOT, "scripts/generate-third-party-notices.mjs")], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
  const building = process.argv.includes("--skip-build") ? 0 : finish(next(["build"], "", BUILD_LOG)).then((result) => { step("app built"); return result; });
  const db = await database();
  pool = db.pool;
  step(`${migrations.length} migrations applied`);
  supabase = await startSupabase({ pool, port: SUPABASE_PORT });
  if (await building) throw new Error(`The build failed.\n${readFileSync(BUILD_LOG, "utf8")}`);
  // The tests read this log: a page that hides a failure still fails its test.
  // On 0.0.0.0, as in the image: on 127.0.0.1 Next takes the signed-out rewrite
  // of `/` for another site's address and calls itself over HTTP, and a reset of
  // that call is a 500 production never gives.
  site = next(["start", "-H", "0.0.0.0", "-p", String(SITE_PORT)], db.url, SITE_LOG);
  for (let tries = 0; ; tries += 1) {
    if (await fetch(`${SITE}/api/health`).then((answer) => answer.ok, () => false)) break;
    if (tries > 120 || site.exitCode !== null) throw new Error("The app did not start.");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  step("app started");
  code = await finish(spawn(process.execPath, ["--test", "--test-reporter=spec", path.join(import.meta.dirname, "app.test.mjs")], { cwd: ROOT, env: { ...process.env, SITE, SITE_LOG, INBOX: `http://127.0.0.1:${SUPABASE_PORT}/auth/v1/inbox`, TEST_DATABASE_URL: db.url }, stdio: "inherit" }));
  step("tests done");
} catch (error) {
  console.error(error);
  if (site) console.error(readFileSync(SITE_LOG, "utf8"));
} finally {
  site?.kill();
  supabase?.close();
  supabase?.closeAllConnections();
  await pool?.end().catch(() => {});
  try { execFileSync("docker", ["rm", "-f", "-v", CONTAINER], { stdio: "ignore" }); } catch { /* It never started. */ }
  rmSync(WORK, { recursive: true, force: true });
}
process.exit(code);
