import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
const locked = Object.entries(read("package-lock.json").packages).filter(([path]) => path !== "");

test("every locked package comes from the npm registry with a checksum, so npm ci can tell if it changed", () => {
  assert.ok(locked.length > 500);
  const unchecked = locked.filter(([, entry]) => !/^sha512-/.test(entry.integrity ?? "") || !entry.resolved?.startsWith("https://registry.npmjs.org/"));
  assert.deepEqual(unchecked.map(([path]) => path), []);
});

test("every package that runs an install script here is allowed by name and version", () => {
  const allowed = read("package.json").allowScripts;
  const scripts = locked.filter(([, entry]) => entry.hasInstallScript && (!entry.os || entry.os.includes("linux")));
  const waiting = scripts.map(([path, entry]) => `${path.slice(path.lastIndexOf("node_modules/") + 13)}@${entry.version}`).filter((name) => allowed[name] !== true);
  assert.deepEqual(waiting, [], "add these to allowScripts in package.json once their script has been read");
});
