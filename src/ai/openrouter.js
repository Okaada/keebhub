// Cliente mínimo do OpenRouter, compartilhado pelo site (Pages Function) e pelo modo
// local (servidor Node). Só `fetch`: roda nos dois. A chave nunca chega ao browser.

const API = "https://openrouter.ai/api/v1";
export const KEY_RE = /^sk-or-[A-Za-z0-9_-]{16,200}$/;

// Só o que o coach e o assistente usam passa adiante: evita que a rota vire um proxy
// genérico da conta. Conversa = system opcional no início, depois user/assistant, fechando
// com uma mensagem do usuário.
const MAX_MESSAGES = 24, MAX_CHARS = 40000, MAX_TOTAL = 120000;
export function validChat(body) {
  const { model, messages } = body || {};
  if (typeof model !== "string" || !/^[\w./:-]{1,100}$/.test(model)) return false;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) return false;
  const shape = messages.every((m, i) => (m?.role === "system" ? i === 0 : ["user", "assistant"].includes(m?.role)) &&
    typeof m.content === "string" && m.content.length <= MAX_CHARS);
  return shape && messages.at(-1).role === "user" && messages.reduce((n, m) => n + m.content.length, 0) <= MAX_TOTAL;
}

// Raciocínio escolhido pelo usuário → limite de tokens do pedido. O raciocínio conta nesse
// limite (low ≈ 20%, medium ≈ 50%, high ≈ 80%), então o limite cresce junto para sobrar
// resposta. Sem teto, o modelo gasta tudo pensando e a resposta volta vazia ("length").
const EFFORT = { low: 8000, medium: 16000, high: 32000 };

// → { status, json }: json = { text } em caso de sucesso, { error } caso contrário.
export async function chat(key, body) {
  if (!validChat(body)) return { status: 400, json: { error: "Pedido inválido." } };
  const effort = Object.hasOwn(EFFORT, body.effort) ? body.effort : "low";
  const ask = (extra) => fetch(`${API}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: body.model, messages: body.messages, max_tokens: EFFORT.low, ...extra }),
  });
  let res = await ask({ max_tokens: EFFORT[effort], reasoning: { effort } });
  // Modelo que recusa o parâmetro de raciocínio ou o limite maior: repete sem eles.
  if (res.status === 400) res = await ask({});
  const data = await res.json().catch(() => null);
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  // Alguns provedores mandam o texto em partes: [{ type: "text", text }].
  const text = Array.isArray(content) ? content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("") : content;
  if (!res.ok || typeof text !== "string" || !text.trim()) {
    // Nunca 502/504: o Cloudflare troca essas respostas pela página de erro dele e o motivo
    // não chega ao navegador.
    const status = res.ok || res.status === 502 || res.status === 504 ? 500 : res.status;
    // 200 sem texto: o erro do provedor vem dentro da escolha, ou a resposta acabou antes do texto.
    const reason = String(choice?.finish_reason ?? "ausente").slice(0, 40);
    const empty = !data ? "O OpenRouter devolveu uma resposta que não é JSON."
      : reason === "length" ? "O modelo gastou o limite de tokens antes de escrever a resposta. Tente de novo ou escolha outro modelo."
      : `O modelo não devolveu texto (finish_reason: ${reason}).`;
    return { status, json: { error: data?.error?.message || choice?.error?.message || (res.ok ? empty : `OpenRouter respondeu ${res.status}`) } };
  }
  return { status: 200, json: { text } };
}

export async function listModels() {
  const res = await fetch(`${API}/models`);
  const data = await res.json().catch(() => ({}));
  // Preço em US$ por 1 milhão de tokens (a API informa por token); null se não vier número.
  const perM = (v) => (v != null && Number.isFinite(Number(v)) ? Math.round(Number(v) * 1e9) / 1e3 : null);
  return (data.data || []).map((m) => ({ id: m.id, name: m.name || m.id, in: perM(m.pricing?.prompt), out: perM(m.pricing?.completion) }));
}
