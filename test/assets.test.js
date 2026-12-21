import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/a/_middleware.js";

const res = (status, type) => new Response("x", { status, headers: { "content-type": type } });

test("/a/: o arquivo existente passa intacto", async () => {
  const js = res(200, "application/javascript");
  assert.equal(await onRequest({ next: async () => js }), js);
});

test("/a/: fallback HTML ou 404 viram 404 sem cache", async () => {
  for (const r of [res(200, "text/html; charset=utf-8"), res(404, "text/html")]) {
    const out = await onRequest({ next: async () => r });
    assert.equal(out.status, 404);
    assert.equal(out.headers.get("cache-control"), "no-store");
  }
});

// Mesma API nas duas cascas: toda rota que a UI chama existe no servidor local e no modo online.
test("rotas /api chamadas pela UI existem nas duas cascas", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = (p) => readFile(new URL(p, import.meta.url), "utf8");
  const [app, server, online] = await Promise.all([read("../web/app.js"), read("../src/server.js"), read("../web/online.js")]);
  const LOCAL_ONLY = ["/api/cheatsheet"], ONLINE_ONLY = ["/api/share", "/api/share/adopt"];
  const calls = [...new Set([...app.matchAll(/api\([`"](\/api\/[a-z/]+)/g)].map((m) => m[1]))];
  assert.ok(calls.length > 10);
  for (const path of calls) {
    if (!ONLINE_ONLY.includes(path)) assert.ok(server.includes(`pathname === "${path}"`), `${path} falta em src/server.js`);
    if (!LOCAL_ONLY.includes(path)) assert.ok(new RegExp(`"[A-Z]+ ${path}"`).test(online), `${path} falta em web/online.js`);
  }
});
