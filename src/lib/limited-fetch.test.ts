import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { limitedFetch } from "./limited-fetch";

async function withServer(handler: RequestListener, run: (url: string) => Promise<void>) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { server.closeAllConnections(); server.close(); }
}

test("a request that is never answered is given up on, as an AbortError", async () => {
  await withServer(() => {}, async (url) => {
    await assert.rejects(limitedFetch(50)(url), { name: "AbortError" });
  });
});

test("an answer that stops half way is given up on too", async () => {
  await withServer((_request, response) => { response.writeHead(200); response.write("half"); }, async (url) => {
    const response = await limitedFetch(100)(url);
    await assert.rejects(response.text(), { name: "AbortError" });
  });
});

test("a caller's own signal still works, and a quick answer is untouched", async () => {
  await withServer((_request, response) => response.end("ok"), async (url) => {
    assert.equal(await (await limitedFetch(1_000)(url)).text(), "ok");
    await assert.rejects(limitedFetch(1_000)(url, { signal: AbortSignal.abort() }), { name: "AbortError" });
  });
});

test("the Supabase client reports a frozen database once, without asking again", async () => {
  let asked = 0;
  await withServer(() => { asked += 1; }, async (url) => {
    const supabase = createClient(url, "key", { global: { fetch: limitedFetch(100) }, auth: { persistSession: false } });
    const { data, error } = await supabase.from("jobs").select("id");
    assert.equal(data, null);
    assert.match(error?.message ?? "", /^AbortError/);
    assert.equal(asked, 1);
  });
});
