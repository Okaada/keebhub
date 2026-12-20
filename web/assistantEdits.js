// Edições propostas pelo assistente de IA → mudanças pendentes no editor. Puro (sem DOM),
// testado em Node. A resposta do modelo é dado não confiável: só passam as operações desta
// lista, com tokens que o serializer pode escrever sem quebrar o arquivo. A validação
// completa continua sendo a do Salvar/Pré-visualizar.

export const OPS = ["set_key", "add_combo", "remove_combo", "rename_layer", "add_layer"];
export const MAX_EDITS = 60;
const MAX_LAYERS = 32; // limite do ZMK (o mesmo de src/keymap/validate.js)
const TOKEN = /^[A-Za-z0-9_().,+-]{1,40}$/; // keycodes, números, macros como LS(A) ou RGB_COLOR_HSB(h,
const NODE = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/; // nome de nó do devicetree
const DISPLAY = /^[^"\\\n\r]{1,24}$/; // vai entre aspas em display-name

// "&mt LCTRL A" → { ref: "mt", params: ["LCTRL", "A"] }; null se não for um binding.
export function parseBinding(text) {
  if (typeof text !== "string") return null;
  const m = text.trim().match(/^&([A-Za-z_][A-Za-z0-9_]*)((?:\s+\S+)*)$/);
  if (!m) return null;
  const params = m[2].trim() ? m[2].trim().split(/\s+/) : [];
  return params.every((p) => TOKEN.test(p)) ? { ref: m[1], params } : null;
}

export const bindingText = (b) => (b.params.length ? `&${b.ref} ${b.params.join(" ")}` : `&${b.ref}`);

// Índice inteiro em [0, max); aceita "3" porque modelos às vezes mandam números como texto.
const int = (v, max) => {
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
  return Number.isInteger(n) && n >= 0 && n < max ? n : null;
};

// Binding válido contra o catálogo efetivo (aridade e layers existentes) ou o motivo.
function checkBinding(text, catalog, layerCount) {
  const b = parseBinding(text);
  if (!b) return { error: `binding inválido: ${JSON.stringify(text)}` };
  const entry = catalog.find((c) => c.ref === b.ref);
  if (!entry) return { error: `behavior &${b.ref} não existe neste keymap` };
  const n = entry.params.length;
  const [min, max] = [entry.min ?? n, entry.max ?? n];
  if (b.params.length < min || b.params.length > max) {
    return { error: `&${b.ref} recebe ${min === max ? min : `${min} a ${max}`} parâmetro(s), veio ${b.params.length}` };
  }
  const badLayer = entry.params.findIndex((p, i) => p.type === "layer" && /^\d+$/.test(b.params[i] ?? "") && Number(b.params[i]) >= layerCount);
  if (badLayer >= 0) return { error: `&${b.ref}: a layer ${b.params[badLayer]} não existe` };
  return { binding: b };
}

// data: { layers, combos } do editor. Nunca muta a entrada.
// → { layers, combos, applied: [texto], rejected: [{ edit, reason }], changed: [[layer, pos]] }
export function applyAssistantEdits(data, edits, { keyCount, catalog }) {
  const layers = structuredClone(data.layers);
  const combos = structuredClone(data.combos || []);
  const applied = [], rejected = [], changed = [];
  const list = Array.isArray(edits) ? edits : [];
  if (list.length > MAX_EDITS) rejected.push({ edit: `${list.length - MAX_EDITS} edição(ões)`, reason: `mais de ${MAX_EDITS} numa resposta` });

  for (const e of list.slice(0, MAX_EDITS)) {
    const label = e && typeof e === "object" ? String(e.op ?? "?") : "?";
    const fail = (reason) => rejected.push({ edit: label, reason });
    if (!e || typeof e !== "object" || !OPS.includes(e.op)) { fail("operação desconhecida"); continue; }

    if (e.op === "set_key") {
      const li = int(e.layer, layers.length), pos = int(e.pos, keyCount);
      if (li == null) { fail(`layer ${e.layer} não existe`); continue; }
      if (pos == null) { fail(`posição ${e.pos} fora do teclado (0 a ${keyCount - 1})`); continue; }
      const r = checkBinding(e.binding, catalog, layers.length);
      if (r.error) { fail(r.error); continue; }
      layers[li].bindings[pos] = r.binding;
      changed.push([li, pos]);
      applied.push(`Layer ${layers[li].displayName || layers[li].name}, tecla ${pos}: ${bindingText(r.binding)}`);
    } else if (e.op === "add_combo") {
      const name = e.name ?? (() => { let n = combos.length; while (combos.some((c) => c.name === "combo_" + n)) n++; return "combo_" + n; })();
      if (typeof name !== "string" || !NODE.test(name)) { fail(`nome de combo inválido: ${JSON.stringify(name)}`); continue; }
      if (combos.some((c) => c.name === name)) { fail(`já existe um combo "${name}"`); continue; }
      const pos = Array.isArray(e.positions) ? e.positions.map((p) => int(p, keyCount)) : [];
      if (pos.length < 2 || pos.includes(null)) { fail("o combo precisa de 2 ou mais posições válidas do teclado"); continue; }
      if (new Set(pos).size !== pos.length) { fail("a mesma posição aparece duas vezes"); continue; }
      const cl = e.layers == null ? null : Array.isArray(e.layers) ? e.layers.map((l) => int(l, layers.length)) : [null];
      if (cl?.includes(null)) { fail("layer do combo não existe"); continue; }
      const t = e.timeout_ms ?? null;
      if (t != null && !(Number.isInteger(t) && t >= 1 && t <= 5000)) { fail("timeout_ms deve ser inteiro entre 1 e 5000"); continue; }
      const r = checkBinding(e.binding, catalog, layers.length);
      if (r.error) { fail(r.error); continue; }
      combos.push({ name, positions: pos.map(String), binding: r.binding, timeoutMs: t, layers: cl?.length ? cl.map(String) : null });
      applied.push(`Combo ${name}: teclas ${pos.join("+")} → ${bindingText(r.binding)}`);
    } else if (e.op === "remove_combo") {
      const i = combos.findIndex((c) => c.name === e.name);
      if (i < 0) { fail(`não há combo "${e.name}"`); continue; }
      combos.splice(i, 1);
      applied.push(`Combo ${e.name} removido`);
    } else if (e.op === "rename_layer") {
      const li = int(e.layer, layers.length);
      if (li == null) { fail(`layer ${e.layer} não existe`); continue; }
      if (typeof e.display_name !== "string" || !DISPLAY.test(e.display_name.trim())) { fail("nome de layer inválido (até 24 caracteres, sem aspas)"); continue; }
      layers[li].displayName = e.display_name.trim();
      applied.push(`Layer ${li} renomeada para ${layers[li].displayName}`);
    } else if (e.op === "add_layer") {
      if (layers.length >= MAX_LAYERS) { fail(`o ZMK aceita no máximo ${MAX_LAYERS} layers`); continue; }
      if (typeof e.display_name !== "string" || !DISPLAY.test(e.display_name.trim())) { fail("nome de layer inválido (até 24 caracteres, sem aspas)"); continue; }
      let n = layers.length;
      while (layers.some((l) => l.name === "layer_" + n)) n++;
      layers.push({ name: "layer_" + n, displayName: e.display_name.trim(), bindings: Array.from({ length: keyCount }, () => ({ ref: "trans", params: [] })), sensors: null });
      applied.push(`Layer ${layers.length - 1} criada: ${e.display_name.trim()}`);
    }
  }
  return { layers, combos, applied, rejected, changed };
}

// Extrai o objeto JSON da resposta (modelos às vezes embrulham em texto ou ```).
export function parseReply(text) {
  try {
    const obj = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    if (obj && typeof obj === "object") return obj;
  } catch { /* cai no texto cru */ }
  return { reply: text };
}

// O que vai pro modelo sobre o keymap: compacto e sem nada pessoal.
export function keymapContext(data, trainingErrors) {
  const ctx = {
    teclado: data.profile?.keyboard,
    teclas_por_layer: data.layout.keyCount,
    linhas: data.layout.rows, // [início, fim) das posições de cada linha física
    layers: data.layers.map((l, i) => ({ indice: i, nome: l.displayName || l.name, teclas: l.bindings.map(bindingText) })),
    combos: (data.combos || []).map((c) => ({ nome: c.name, posicoes: c.positions.map(Number), binding: c.binding ? bindingText(c.binding) : null, layers: c.layers, timeout_ms: c.timeoutMs })),
    hold_taps: (data.behaviors || []).filter((b) => b.isHoldTap).map((b) => ({ ref: b.ref, ...b.config })),
    behaviors_disponiveis: data.catalog.map((c) => `&${c.ref}/${c.params.length}`).join(" "),
  };
  if (trainingErrors?.length) ctx.erros_do_treino = trainingErrors;
  return ctx;
}

// Top 25 caracteres mais errados no treino (estatística salva pelo trainer neste navegador).
export function trainingErrors(stats) {
  return Object.entries(stats || {}).filter(([, s]) => s?.m > 0)
    .sort((a, b) => b[1].m / (b[1].m + b[1].h) - a[1].m / (a[1].m + a[1].h)).slice(0, 25)
    .map(([char, s]) => ({ char, acertos: s.h, erros: s.m }));
}
