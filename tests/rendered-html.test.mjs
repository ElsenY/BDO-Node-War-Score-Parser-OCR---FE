import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the Node War upload workspace", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Node War Ledger/);
  assert.match(html, /From screenshot/);
  assert.match(html, /Upload result screen/);
  assert.match(html, /Parse scoreboard/);
  assert.match(html, /Checking session|Guest mode/);
  assert.match(html, /Anonymous/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/);
});

test("keeps auth optional and uses cookie-backed Supabase SSR", async () => {
  const [page, route, listRoute, readRoute, nodeWarApi, browserClient, serverClient, requestProxy, layout, packageJson] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/parse/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/node-wars/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/node-wars/[...path]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/node-war-api.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/supabase/client.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/supabase/server.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/supabase/proxy.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);

  assert.match(page, /signInWithPassword/);
  assert.match(page, /credentials: "same-origin"/);
  assert.match(page, /Continue as guest/);
  assert.match(page, /isSavedNodeWarResult/);
  assert.match(page, /payload\.error/);
  assert.match(page, /image\/bmp/);
  assert.match(page, /image\/tiff/);
  assert.match(page, /Node War import queued/);
  assert.doesNotMatch(page, /waitForNextPoll/);
  assert.match(page, /isSavedNodeWarScores/);
  assert.match(page, /Saved wars/);
  assert.match(page, /isNodeWarList/);
  assert.match(page, /getClipboardImage/);
  assert.match(page, /addEventListener\("paste"/);
  assert.match(page, /Pasted from clipboard/);
  assert.doesNotMatch(page, /localStorage/);
  assert.match(browserClient, /createBrowserClient/);
  assert.match(serverClient, /createServerClient/);
  assert.match(serverClient, /cookieStore\.getAll/);
  assert.match(requestProxy, /getClaims/);
  assert.match(route, /getClaims/);
  assert.match(route, /session\.access_token/);
  assert.match(route, /NODEWAR_API_URL/);
  assert.match(route, /getParserPath\(authenticated\)/);
  assert.match(listRoute, /proxyNodeWarGet\(request\)/);
  assert.match(readRoute, /proxyNodeWarGet/);
  assert.match(nodeWarApi, /getClaims/);
  assert.match(nodeWarApi, /session\.access_token/);
  assert.match(nodeWarApi, /\/v1\/node-wars/);
  assert.match(packageJson, /"@supabase\/ssr"/);
  assert.match(packageJson, /"@supabase\/supabase-js"/);
  assert.match(layout, /Node War Ledger/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});
