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

// → { status, json }: json = { text } em caso de sucesso, { error } caso contrário.
export async function chat(key, body) {
  if (!validChat(body)) return { status: 400, json: { error: "Pedido inválido." } };
  const res = await fetch(`${API}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model: body.model, messages: body.messages, max_tokens: 4000 }),
  });
  const data = await res.json().catch(() => ({}));
  const text = data.choices?.[0]?.message?.content;
  if (!res.ok || typeof text !== "string") {
    // Nunca 502/504: o Cloudflare troca essas respostas pela página de erro dele e o motivo
    // não chega ao navegador.
    const status = res.ok || res.status === 502 || res.status === 504 ? 500 : res.status;
    return { status, json: { error: data.error?.message || `OpenRouter respondeu ${res.status}` } };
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
