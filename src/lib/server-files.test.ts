import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";

/**
 * Files that hold keys, tokens or the database's own connection. The first group
 * says `import "server-only"`, which fails the build. The second is loaded by unit
 * tests, where that import does not exist, so this test keeps them out of the
 * browser instead.
 */
const MARKED = ["lib/prisma.ts", "lib/auth.ts", "lib/supabase/server.ts", "lib/google/connection.ts", "lib/google/shift-sync.ts", "lib/google/shift-writes.ts", "lib/google/revoke-stored.ts"];
const WATCHED = ["lib/google/token-crypto.ts", "lib/google/oauth.ts", "lib/google/config.ts", "lib/google/client.ts", "lib/google/sync-work.ts"];

const SRC = path.resolve(import.meta.dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => /(?<!\.test|\.d)\.tsx?$/.test(file)).map((file) => file.replaceAll("\\", "/"));
const source = new Map(files.map((file) => [file, readFileSync(path.join(SRC, file), "utf8")]));

/** The files a file loads, leaving out imports of types alone. */
function imports(file: string) {
  return [...source.get(file)!.matchAll(/^(?:import|export)\s(?!type\s)[^;"']*?["']([^"']+)["']|\bimport\(["']([^"']+)["']\)/gm)].flatMap(([, named, dynamic]) => {
    const name = named ?? dynamic;
    const base = name.startsWith("@/") ? name.slice(2) : name.startsWith(".") ? path.posix.join(path.posix.dirname(file), name) : null;
    return base === null ? [] : [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].filter((candidate) => source.has(candidate));
  });
}

test("files with keys and tokens never reach the browser", () => {
  for (const file of [...MARKED, ...WATCHED]) assert.ok(existsSync(path.join(SRC, file)), `${file} has moved`);
  for (const file of MARKED) assert.match(source.get(file)!, /^import "server-only";$/m, `${file} lost its server-only line`);

  const clients = files.filter((file) => /^"use client"/m.test(source.get(file)!));
  assert.ok(clients.length > 30);
  const from = new Map(clients.map((file) => [file, file]));
  for (const [file, client] of from) {
    // The browser gets an address for a Server Action, not its code.
    if (/^"use server"/m.test(source.get(file)!)) continue;
    assert.ok(!WATCHED.includes(file), `${client} loads ${file}`);
    for (const next of imports(file)) if (!from.has(next)) from.set(next, client);
  }
  assert.ok(from.size > clients.length);
});
