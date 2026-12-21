// Diff estruturado (não-textual) entre o estado salvo e o pendente, para render visual
// no board. Puro e testável: recebe os dois lados já extraídos dos modelos.

import { bindingToString } from "./parser.js";

const EMPTY = new Set(["trans", "none"]);
const isEmpty = (b) => !b || EMPTY.has(b.ref);

// Só para colorir: antes vazio→real = added; real→vazio = removed; real→real = modified.
function classify(before, after) {
  const b = isEmpty(before);
  const a = isEmpty(after);
  if (b && !a) return "added";
  if (!b && a) return "removed";
  return "modified";
}

// Itens casados por nome: novo, apagado ou alterado (`fields` = o que conta como mudança;
// `extra` = dados do item que vão junto, para quem desenha).
function namedDiff(before, after, fields, extra = () => ({})) {
  const key = (c) => JSON.stringify(fields(c));
  return [
    ...after.map((a) => {
      const b = before.find((x) => x.name === a.name);
      return !b ? { name: a.name, kind: "added", ...extra(a) } : key(a) !== key(b) ? { name: a.name, kind: "modified", ...extra(a) } : null;
    }).filter(Boolean),
    ...before.filter((b) => !after.some((a) => a.name === b.name)).map((b) => ({ name: b.name, kind: "removed", ...extra(b) })),
  ];
}

export function visualDiff({
  layersBefore = [],
  layersAfter = [],
  dnBefore = [],
  dnAfter = [],
  behaviorsBefore = [],
  behaviorsAfter = [],
  combosBefore = [],
  combosAfter = [],
  condBefore = [],
  condAfter = [],
} = {}) {
  // Teclas por posição/layer
  const layers = [];
  layersAfter.forEach((la, index) => {
    // Layer nova: não há "antes"; toda tecla preenchida entra como adicionada.
    const lb = layersBefore[index] || { bindings: [] };
    const changes = [];
    const n = Math.max(la.bindings.length, lb.bindings.length);
    for (let pos = 0; pos < n; pos++) {
      const before = lb.bindings[pos];
      const after = la.bindings[pos];
      if (!layersBefore[index] && isEmpty(after)) continue;
      const bs = before ? bindingToString(before) : "";
      const as = after ? bindingToString(after) : "";
      if (bs !== as) changes.push({ pos, before: bs, after: as, kind: classify(before, after) });
    }
    if (changes.length) layers.push({ index, name: la.name, changes });
  });

  // Encoders por layer
  const str = (l) => (l?.sensors ? l.sensors.map(bindingToString).join(" ") : null);
  const sensors = layersAfter
    .map((la, index) => ({ index, before: str(layersBefore[index]), after: str(la) }))
    .filter((x) => x.index < layersBefore.length && x.before !== x.after);

  // Config de behaviors (por ref/prop)
  const behaviors = [];
  for (const after of behaviorsAfter) {
    const before = behaviorsBefore.find((b) => b.ref === after.ref);
    if (!before) continue;
    const keys = new Set([...Object.keys(before.config || {}), ...Object.keys(after.config || {})]);
    for (const prop of keys) {
      const bv = before.config?.[prop] ?? null;
      const av = after.config?.[prop] ?? null;
      if (bv !== av) behaviors.push({ ref: after.ref, prop, before: bv, after: av });
    }
  }

  // Renomeações de layer (display-name)
  const renames = [];
  dnAfter.forEach((av, index) => {
    if (index >= layersBefore.length) return; // layer nova, não renomeação
    const bv = dnBefore[index] ?? null;
    const a = av ?? null;
    if (bv !== a) renames.push({ index, before: bv, after: a });
  });

  const combos = namedDiff(combosBefore, combosAfter, (c) => [c.positions, c.binding, c.timeoutMs ?? null, c.layers ?? null],
    // onde o combo fica no teclado: é o que deixa o diff visual marcar as teclas dele
    (c) => ({ positions: (c.positions || []).map(Number), layers: c.layers ? c.layers.map(Number) : null, binding: c.binding ? bindingToString(c.binding) : "" }));
  const condLayers = namedDiff(condBefore, condAfter, (c) => [c.ifLayers, c.thenLayer]);

  return { layers, behaviors, renames, combos, condLayers, sensors, layerDelta: layersAfter.length - layersBefore.length };
}
