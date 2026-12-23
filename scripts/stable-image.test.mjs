// The release and the Roll back workflow move the live image with
// stable-image.sh. These tests run the real script (and check-image.sh, which it
// calls) in a scratch repository, with a stand-in for `docker` that keeps its
// tags in a folder and a small web server in place of the started image.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";

// Digests are the commit itself here, so an image's commit reads back from it.
const FAKE_DOCKER = `#!/usr/bin/env bash
ref() { case "$1" in *@*) echo "\${1#*@}" ;; *) cat "$TAGS/\${1##*:}" 2>/dev/null || { echo "ERROR: $1: not found" >&2; exit 1; } ;; esac; }
case "$*" in
  "buildx imagetools inspect "*Digest*) ref "$4" ;;
  "buildx imagetools inspect "*) commit=$(ref "$4") || exit 1; echo '{"config":{"Env":["PATH=/bin","GIT_SHA='"$commit"'"]}}' ;;
  "buildx imagetools create --tag "*) target=$(ref "$6") || exit 1; echo "$target" > "$TAGS/\${5##*:}" ;;
  "port "*) echo "$ADDRESS" ;;
  "inspect "*) echo "$RUNNING" ;;
  "run "*) echo "\${@: -1}" > "$TAGS/.started" ;;
esac
`;

const linuxOnly = { skip: process.platform === "win32" };
const root = mkdtempSync(join(tmpdir(), "stable-image-"));
const tags = join(root, "tags");
const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: root, encoding: "utf8" }).trim();
const live = (tag = "stable") => readFileSync(join(tags, tag), "utf8").trim();
const setTag = (tag, commit) => writeFileSync(join(tags, tag), `${commit}\n`);

let server, first, second, third, elsewhere;

function run(args, env = {}) {
  return new Promise((resolve) => {
    execFile("bash", [join(root, "scripts/stable-image.sh"), ...args], {
      env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}`, TAGS: tags, IMAGE_NAME: "example/app",
        ADDRESS: `127.0.0.1:${server.address().port}`, RUNNING: "true", GITHUB_STEP_SUMMARY: "", ...env },
    }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
  });
}

before(async () => {
  for (const folder of ["bin", "scripts", "tags", "supabase/migrations"]) mkdirSync(join(root, folder), { recursive: true });
  for (const script of ["stable-image.sh", "check-image.sh"]) copyFileSync(new URL(script, import.meta.url), join(root, "scripts", script));
  writeFileSync(join(root, "bin/docker"), FAKE_DOCKER);
  chmodSync(join(root, "bin/docker"), 0o755);

  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "first");
  first = git("rev-parse", "HEAD");
  writeFileSync(join(root, "supabase/migrations/1_new_table.sql"), "select 1;\n");
  git("add", "supabase");
  git("commit", "-q", "-m", "second");
  second = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "third");
  third = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "never merged");
  elsewhere = git("rev-parse", "HEAD");

  // Answers as the image that `docker run` started last.
  server = createServer((request, response) => {
    const commit = readFileSync(join(tags, ".started"), "utf8").trim().split("@")[1];
    if (request.url === "/api/health") response.end(JSON.stringify({ status: "ok", commit }));
    else if (request.url === "/login") response.end('<input type="password"><script src="/_next/static/a.js"></script>');
    else response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
});

beforeEach(() => {
  rmSync(tags, { recursive: true, force: true });
  mkdirSync(tags);
  for (const commit of [first, second, third, elsewhere]) setTag(`sha-${commit}`, commit);
});

after(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

test("a release saves the image it replaces, and releasing it again keeps that", linuxOnly, async () => {
  setTag("stable", first);
  assert.equal((await run(["promote", second, second])).code, 0);
  assert.deepEqual([live(), live("previous")], [second, first]);
  assert.equal((await run(["promote", second, second])).code, 0);
  assert.deepEqual([live(), live("previous")], [second, first]);
});

test("a release still goes out when the image it replaces cannot be read", linuxOnly, async () => {
  const result = await run(["promote", second, second]);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /::warning::.*type the commit/);
  assert.equal(live(), second);
});

test("roll back without a commit goes to the version before, and only once", linuxOnly, async () => {
  setTag("stable", second);
  setTag("previous", first);
  const back = await run(["roll-back", ""]);
  assert.equal(back.code, 0, back.output);
  assert.equal(live(), first);
  assert.match(back.output, /Revert it there/);
  assert.match(back.output, /does not undo database changes[^]*1_new_table\.sql/);

  const again = await run(["roll-back", ""]);
  assert.equal(again.code, 0);
  assert.match(again.output, /Nothing to do/);
  assert.equal(live(), first);
});

test("roll back takes a short commit, and a newer one goes forward again", linuxOnly, async () => {
  setTag("stable", third);
  assert.equal((await run(["roll-back", first.slice(0, 7)])).code, 0);
  assert.equal(live(), first);
  const forward = await run(["roll-back", third]);
  assert.equal(forward.code, 0);
  assert.equal(live(), third);
  assert.doesNotMatch(forward.output, /Revert/);
});

test("roll back changes nothing when it cannot be sure", linuxOnly, async () => {
  setTag("stable", third);
  rmSync(join(tags, `sha-${second}`));
  for (const [wanted, reason, env] of [
    ["", /No earlier version is saved/],
    ["main", /is not a commit/],
    ["$(touch oops)", /is not a commit/],
    ["abcdef1", /There is no commit/],
    [elsewhere, /is not on main/],
    [second, /has no image/],
    [first, /does not start/, { RUNNING: "false" }],
  ]) {
    const result = await run(["roll-back", wanted], env);
    assert.equal(result.code, 1, wanted);
    assert.match(result.output, reason);
    assert.match(result.output, /Nothing was changed/);
    assert.equal(live(), third);
  }
  setTag(`sha-${first}`, second);
  assert.match((await run(["roll-back", first])).output, /built from another commit/);
  assert.equal(live(), third);
});
