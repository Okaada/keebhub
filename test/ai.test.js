import { test } from "node:test";
import assert from "node:assert/strict";
import { validChat, KEY_RE, chat } from "../src/ai/openrouter.js";

test("validChat: modelo + conversa curta system/user/assistant de tamanho limitado", () => {
  const ok = { model: "anthropic/claude-x", messages: [{ role: "system", content: "a" }, { role: "user", content: "b" }] };
  assert.equal(validChat(ok), true);
  assert.equal(validChat({ ...ok, model: "openai/gpt-x:online" }), true); // busca na web do OpenRouter
  const talk = [{ role: "system", content: "s" }, { role: "user", content: "u" }, { role: "assistant", content: "a" }, { role: "user", content: "u2" }];
  assert.equal(validChat({ ...ok, messages: talk }), true);
  assert.equal(validChat(null), false);
  assert.equal(validChat({ ...ok, model: "a b" }), false);
  assert.equal(validChat({ ...ok, messages: [] }), false);
  assert.equal(validChat({ ...ok, messages: [{ role: "tool", content: "x" }] }), false);
  assert.equal(validChat({ ...ok, messages: [{ role: "user", content: "u" }, { role: "system", content: "s" }, { role: "user", content: "u" }] }), false);
  assert.equal(validChat({ ...ok, messages: [{ role: "user", content: "u" }, { role: "assistant", content: "a" }] }), false); // fecha com o usuário
  assert.equal(validChat({ ...ok, messages: [{ role: "user", content: "x".repeat(40001) }] }), false);
  assert.equal(validChat({ ...ok, messages: Array(25).fill({ role: "user", content: "x" }) }), false);
  assert.equal(validChat({ ...ok, messages: Array(4).fill({ role: "user", content: "x".repeat(35000) }) }), false); // teto total
});

test("KEY_RE: aceita chave do OpenRouter, recusa o resto", () => {
  assert.ok(KEY_RE.test("sk-or-v1-" + "a".repeat(40)));
  assert.ok(!KEY_RE.test("sk-ant-abc"));
  assert.ok(!KEY_RE.test("sk-or-v1-abc; Path=/"));
});

test("listModels: id, nome e preço por 1M de tokens", async () => {
  const { listModels } = await import("../src/ai/openrouter.js");
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => ({ data: [
    { id: "a/b", name: "B", pricing: { prompt: "0.000002", completion: "0.00001" } },
    { id: "c/d", pricing: { prompt: "0.0000001", completion: "0.0000005" } },
    { id: "e/f", name: "F" },
  ] }) });
  try {
    assert.deepEqual(await listModels(), [
      { id: "a/b", name: "B", in: 2, out: 10 },
      { id: "c/d", name: "c/d", in: 0.1, out: 0.5 },
      { id: "e/f", name: "F", in: null, out: null },
    ]);
  } finally { globalThis.fetch = real; }
});

// ---- cofre de chaves: SigV4, KMS e a Function ----
import { sigv4 } from "../src/ai/kms.js";

test("sigv4: bate com o exemplo oficial da AWS (iam ListUsers)", async () => {
  const headers = await sigv4({
    method: "GET", url: "https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08",
    headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
    accessKeyId: "AKIDEXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    region: "us-east-1", service: "iam", now: new Date("2015-08-30T12:36:00Z"),
  });
  assert.equal(headers["x-amz-date"], "20150830T123600Z");
  assert.equal(headers.authorization, "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/iam/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7");
});

// D1 e serviços externos de mentira. O "KMS" só abre com o mesmo contexto de cifragem.
function fakes(users) {
  const rows = new Map();
  const DB = { prepare: (sql) => ({ bind: (...a) => ({
    first: async () => rows.get(a[0]) ?? null,
    run: async () => void (sql.startsWith("INSERT") ? rows.set(a[0], a[1]) : rows.delete(a[0])),
  }) }) };
  const sent = [];
  const fetch = async (url, init = {}) => {
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (String(url) === "https://api.github.com/user") {
      const id = users[init.headers.authorization];
      return id ? reply(200, { id }) : reply(401, {});
    }
    if (String(url).startsWith("https://kms.")) {
      const body = JSON.parse(init.body), ctx = JSON.stringify(body.EncryptionContext);
      if (init.headers["x-amz-target"] === "TrentService.Encrypt") return reply(200, { CiphertextBlob: btoa(ctx + "|" + body.Plaintext) });
      const [was, plain] = atob(body.CiphertextBlob).split("|");
      return was === ctx ? reply(200, { Plaintext: plain }) : reply(400, { __type: "InvalidCiphertextException" });
    }
    sent.push(init.headers.authorization); // OpenRouter
    return reply(200, { choices: [{ message: { content: "ok" } }] });
  };
  const env = { DB, AWS_ACCESS_KEY_ID: "AKID", AWS_SECRET_ACCESS_KEY: "s", AWS_REGION: "us-east-1", KMS_KEY_ID: "k" };
  return { rows, env, fetch, sent };
}

test("coach: chave cifrada por usuário, aberta só no chat, apagada ao desconectar", async () => {
  const { onRequest } = await import("../functions/api/ai/[action].js");
  const f = fakes({ "Bearer ana": 1, "Bearer bia": 2 });
  const real = globalThis.fetch;
  globalThis.fetch = f.fetch;
  const call = async (method, action, who, body, env = f.env) => {
    const headers = { origin: "https://keebhub.dev", ...(who ? { cookie: `__Host-ks_token=${who}` } : {}) };
    const res = await onRequest({ params: { action }, env, request: new Request("https://keebhub.dev/api/ai/" + action, { method, headers, body: body && JSON.stringify(body) }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const key = "sk-or-v1-" + "a".repeat(40);
  const ask = { model: "a/b", messages: [{ role: "user", content: "x" }] };
  try {
    assert.equal((await call("POST", "key", null, { key })).status, 401); // sem login não há dono
    assert.deepEqual((await call("GET", "status", null)).json, { connected: false, signedIn: false });
    assert.equal((await call("POST", "key", "ana", { key })).status, 200);
    assert.ok(!f.rows.get(1).includes(key)); // o banco não vê a chave em claro
    assert.deepEqual((await call("GET", "status", "ana")).json, { connected: true, signedIn: true });
    assert.deepEqual((await call("GET", "status", "bia")).json, { connected: false, signedIn: true });

    assert.equal((await call("POST", "chat", "bia", ask)).status, 401); // a chave da Ana não serve à Bia
    assert.deepEqual((await call("POST", "chat", "ana", ask)).json, { text: "ok" });
    assert.deepEqual(f.sent, ["Bearer " + key]);

    f.rows.set(2, f.rows.get(1)); // linha copiada para outra conta: o contexto do KMS não bate
    assert.equal((await call("POST", "chat", "bia", ask)).status, 503);
    assert.equal(f.sent.length, 1);

    assert.equal((await call("POST", "logout", "ana")).status, 200);
    assert.equal(f.rows.has(1), false);
    assert.equal((await call("POST", "chat", "ana", ask)).status, 401);
    assert.equal((await call("POST", "key", "ana", { key }, {})).status, 503); // servidor sem KMS/D1
  } finally { globalThis.fetch = real; }
});

test("chat: falha do OpenRouter nunca vira 502/504 (o Cloudflare trocaria o corpo) e leva o motivo", async () => {
  const ask = { model: "a/b", messages: [{ role: "user", content: "oi" }] };
  const real = globalThis.fetch;
  const reply = (status, body) => { globalThis.fetch = async () => ({ ok: status < 400, status, json: async () => body }); };
  try {
    reply(502, { error: { message: "Provider returned error" } });
    assert.deepEqual(await chat("k", ask), { status: 500, json: { error: "Provider returned error" } });
    reply(504, {});
    assert.deepEqual(await chat("k", ask), { status: 500, json: { error: "OpenRouter respondeu 504" } });
    reply(200, { error: { message: "sem resposta do modelo" } }); // 200 sem texto
    assert.deepEqual(await chat("k", ask), { status: 500, json: { error: "sem resposta do modelo" } });
    // 200 sem texto: diz por quê
    reply(200, { choices: [{ finish_reason: "error", error: { message: "Overloaded" }, message: { content: null } }] });
    assert.equal((await chat("k", ask)).json.error, "Overloaded");
    reply(200, { choices: [{ finish_reason: "length", message: { content: null } }] });
    assert.match((await chat("k", ask)).json.error, /gastou o limite/);
    reply(200, { choices: [{ finish_reason: "stop", message: { content: "" } }] });
    assert.equal((await chat("k", ask)).json.error, "O modelo não devolveu texto (finish_reason: stop).");
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => { throw new Error("não é JSON"); } });
    assert.match((await chat("k", ask)).json.error, /não é JSON/);
    // texto em partes também vale
    reply(200, { choices: [{ message: { content: [{ type: "text", text: "o" }, { type: "text", text: "k" }] } }] });
    assert.deepEqual(await chat("k", ask), { status: 200, json: { text: "ok" } });
    reply(402, { error: { message: "Insufficient credits" } });
    assert.equal((await chat("k", ask)).status, 402);
  } finally { globalThis.fetch = real; }
});

test("login da IA: o retorno só vai para páginas da lista, nunca para uma URL do pedido", async () => {
  const { backTo } = await import("../functions/api/ai/[action].js");
  assert.equal(backTo("editor"), "/editor");
  for (const to of [undefined, "", "trainer", "https://evil.example", "//evil.example", "/editor"]) assert.equal(backTo(to), "/trainer");
});

test("chat: limita o raciocínio e repete sem o parâmetro se o modelo o recusar (400)", async () => {
  const ask = { model: "a/b", messages: [{ role: "user", content: "oi" }] };
  const real = globalThis.fetch;
  const sent = [];
  try {
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      sent.push([body.reasoning?.effort, body.max_tokens]);
      return body.reasoning ? { ok: false, status: 400, json: async () => ({ error: { message: "reasoning não suportado" } }) }
        : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "ok" } }] }) };
    };
    assert.deepEqual(await chat("k", ask), { status: 200, json: { text: "ok" } });
    assert.deepEqual(sent, [["low", 8000], [undefined, 8000]]);
    // Escolha do usuário: o limite cresce com o raciocínio; valor fora da lista vira "low".
    sent.length = 0;
    await chat("k", { ...ask, effort: "high" });
    await chat("k", { ...ask, effort: "constructor" });
    assert.deepEqual([sent[0], sent[2]], [["high", 32000], ["low", 8000]]);
  } finally { globalThis.fetch = real; }
});
