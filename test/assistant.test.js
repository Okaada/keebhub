import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseKeymap } from "../src/keymap/parser.js";
import { effectiveCatalog, validateKeymap } from "../src/keymap/validate.js";
import { applyAssistantEdits, parseBinding, parseReply, keymapContext, trainingErrors } from "../web/assistantEdits.js";

const model = parseKeymap(await readFile(new URL("../keymaps/lily58.example.keymap", import.meta.url), "utf8"));
const catalog = effectiveCatalog(model.customBehaviors);
const data = { layers: model.layers.map((l) => ({ name: l.name, displayName: l.displayName, bindings: l.bindings, sensors: l.sensors })), combos: model.combos };
const opts = { keyCount: 58, catalog };

test("parseBinding: texto ZMK vira binding; lixo e caracteres de devicetree são recusados", () => {
  assert.deepEqual(parseBinding("&mt LCTRL A"), { ref: "mt", params: ["LCTRL", "A"] });
  assert.deepEqual(parseBinding(" &trans "), { ref: "trans", params: [] });
  assert.deepEqual(parseBinding("&kp LS(N1)"), { ref: "kp", params: ["LS(N1)"] });
  for (const bad of ["kp A", "&kp A>; };", "&kp <A>", "&", 3, null]) assert.equal(parseBinding(bad), null, String(bad));
});

test("applyAssistantEdits: aplica as válidas sem mutar a entrada e o resultado passa na validação", () => {
  const before = structuredClone(data);
  const r = applyAssistantEdits(data, [
    { op: "set_key", layer: 0, pos: 12, binding: "&kp ESC" },
    { op: "add_combo", name: "combo_esc", positions: [13, 14], binding: "&kp ESC" },
    { op: "rename_layer", layer: "1", display_name: "Nav" },
    { op: "add_layer", display_name: "Numpad" },
  ], opts);
  assert.deepEqual(data, before);
  assert.equal(r.rejected.length, 0, JSON.stringify(r.rejected));
  assert.equal(r.applied.length, 4);
  assert.deepEqual(r.layers[0].bindings[12], { ref: "kp", params: ["ESC"] });
  assert.deepEqual(r.changed, [[0, 12]]);
  assert.deepEqual(r.combos.at(-1), { name: "combo_esc", positions: ["13", "14"], binding: { ref: "kp", params: ["ESC"] }, timeoutMs: null, layers: null });
  assert.equal(r.layers[1].displayName, "Nav");
  assert.equal(r.layers.at(-1).bindings.length, 58);
  assert.ok(validateKeymap({ ...model, layers: r.layers, combos: r.combos }, 58).valid);
});

test("applyAssistantEdits: recusa com motivo e segue com as outras", () => {
  const r = applyAssistantEdits(data, [
    { op: "set_key", layer: 0, pos: 58, binding: "&kp A" },
    { op: "set_key", layer: 0, pos: 1, binding: "&mt LCTRL" },
    { op: "set_key", layer: 0, pos: 1, binding: "&nope A" },
    { op: "set_key", layer: 0, pos: 1, binding: "&mo 40" },
    { op: "add_combo", name: "x", positions: [1, 1], binding: "&kp A" },
    { op: "add_combo", name: "bad name", positions: [1, 2], binding: "&kp A" },
    { op: "remove_combo", name: "nao_existe" },
    { op: "rename_layer", layer: 0, display_name: 'a"b' },
    { op: "drop_table" },
    { op: "set_key", layer: 0, pos: 2, binding: "&kp B" },
  ], opts);
  assert.equal(r.rejected.length, 9);
  assert.ok(r.rejected.every((x) => x.reason));
  assert.equal(r.applied.length, 1);
});

test("applyAssistantEdits: combo duplicado e limite de layers", () => {
  const first = applyAssistantEdits(data, [{ op: "add_combo", name: "c1", positions: [1, 2], binding: "&kp A" }], opts);
  const dup = applyAssistantEdits(first, [{ op: "add_combo", name: "c1", positions: [3, 4], binding: "&kp B" }], opts);
  assert.match(dup.rejected[0].reason, /já existe/);
  const full = { layers: Array.from({ length: 32 }, (_, i) => ({ name: "l" + i, bindings: [] })), combos: [] };
  assert.match(applyAssistantEdits(full, [{ op: "add_layer", display_name: "X" }], opts).rejected[0].reason, /32/);
});

test("parseReply, keymapContext e trainingErrors", () => {
  assert.deepEqual(parseReply('```json\n{"reply":"oi","edits":[]}\n```'), { reply: "oi", edits: [] });
  assert.deepEqual(parseReply("só texto"), { reply: "só texto" });
  const ctx = keymapContext({ ...data, layout: { keyCount: 58, rows: [[0, 12]] }, catalog, behaviors: model.behaviors, profile: { keyboard: "lily58" } }, null);
  assert.equal(ctx.layers[0].teclas.length, 58);
  assert.equal(ctx.erros_do_treino, undefined);
  assert.deepEqual(trainingErrors({ a: { h: 9, m: 1 }, b: { h: 1, m: 1 }, c: { h: 5, m: 0 } }).map((x) => x.char), ["b", "a"]);
});
