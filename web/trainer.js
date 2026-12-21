// Treino de digitação no SEU keymap: mostra no teclado onde está o próximo caractere,
// qual layer segurar e se precisa de Shift. Só no modo online (usa o perfil do editor).
import { initCoach } from "./ai.js";
import { boardHtml, setLocale } from "./legend.js";
import { buildCharMap, locate, layerKeyPos, LOCALES, savedLocale, heatByPos, heatLevel, fingerMap } from "./charmap.js";
import { WORDS, SYMBOL_TOKENS, CODE_LINES } from "./words.js";

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Online: `online.js` (perfil do editor no browser). Local: a API do servidor Node.
const online = await import("./online.js").catch(() => null);
const api = online ? online.api : async (path) => {
  const res = await fetch(path);
  return { ok: res.ok, json: await res.json().catch(() => ({})) };
};

// Histórico por caractere (acertos/erros), acumulado entre rodadas: alimenta o coach.
const STATS_KEY = "ks.train.stats";
const stats = JSON.parse(localStorage.getItem(STATS_KEY) || "{}");
function record(ch, hit) {
  const s = (stats[ch] ??= { h: 0, m: 0 });
  hit ? s.h++ : s.m++;
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

// Índices de `fingerMap`: da esquerda para a direita.
const FINGERS = ["mindinho esq.", "anelar esq.", "médio esq.", "indicador esq.", "polegar esq.", "polegar dir.", "indicador dir.", "médio dir.", "anelar dir.", "mindinho dir."];
const fgClass = (f) => "fg-" + (f < 5 ? f : 9 - f); // mesma cor para o mesmo dedo das duas mãos

const MODES = { words: "Palavras", symbols: "Números e símbolos", code: "Código" };

const st = {
  data: null, map: null, shiftPos: new Set(),
  mode: localStorage.getItem("ks.train.mode") || "words",
  lang: localStorage.getItem("ks.train.lang") || (document.documentElement.lang === "en" ? "en" : "pt"),
  text: "", i: 0, errors: 0, miss: new Map(), start: null, end: null, custom: null,
  dead: false, // a tecla morta do caractere atual já foi apertada
  view: null, viewLayer: 0, // view: "heat" (mapa de erros) ou "fingers" (dedos)
  fingers: [], finger: null, // dedo de cada posição; dedo em treino (null = todos)
};

const pick = (list, n) => Array.from({ length: n }, () => list[Math.floor(Math.random() * list.length)]);
const reachable = (token) => [...token].every((c) => locate(st.map, c));
// Sem tecla morta no layout escolhido, a palavra entra sem os acentos.
const plain = (token) => (reachable(token) ? token : token.normalize("NFD").replace(/\p{M}/gu, ""));
const fingerOf = (ch) => st.fingers[locate(st.map, ch)?.pos];

// Treino de um dedo: as peças do modo com mais teclas dele; se nenhuma tem, grupos
// soltos com os caracteres que ele alcança.
function fingerPool(usable) {
  const share = (t) => [...t].filter((c) => fingerOf(c) === st.finger).length / t.length;
  const top = usable.map((t) => [share(t), t]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 30).map(([, t]) => t);
  if (top.length) return top;
  const chars = [...st.map.keys()].filter((c) => c !== " " && fingerOf(c) === st.finger);
  return chars.length ? Array.from({ length: 12 }, () => pick(chars, 4).join("")) : [];
}

function newRound() {
  const source = st.mode === "words" ? WORDS[st.lang] : st.mode === "symbols" ? SYMBOL_TOKENS : CODE_LINES;
  let usable = source.map(plain).filter(reachable); // só o que este keymap consegue digitar
  if (st.finger != null) usable = fingerPool(usable);
  const n = st.mode === "words" ? 24 : st.mode === "symbols" ? 14 : 3;
  const text = st.custom ?? (usable.length ? pick(usable, n).join(" ") : ""); // `custom`: treino do coach, uma vez
  st.custom = null;
  Object.assign(st, { text, i: 0, errors: 0, miss: new Map(), start: null, end: null, dead: false });
  $("#tr-result").classList.add("hidden");
  $("#tr-text").classList.remove("miss");
  render();
}

const minutes = () => ((st.end || Date.now()) - st.start) / 60000;
const wpm = () => (st.start && st.i ? Math.round(st.i / 5 / minutes()) : 0);
const accuracy = () => (st.i + st.errors ? Math.round((st.i / (st.i + st.errors)) * 100) : 100);
const bestKey = () => `ks.train.best.${st.mode}.${st.lang}`;

function renderStats() {
  $("#tr-wpm").textContent = wpm();
  $("#tr-acc").textContent = accuracy() + "%";
  $("#tr-best").textContent = localStorage.getItem(bestKey()) || "—";
}

function render() {
  for (const b of $("#tr-modes").children) b.classList.toggle("active", b.dataset.mode === st.mode);
  $("#tr-lang").classList.toggle("hidden", st.mode !== "words");
  renderStats();

  const text = $("#tr-text");
  if (!st.text) {
    text.textContent = "Este keymap não alcança os caracteres deste modo. Tente outro modo ou ajuste o keymap no editor.";
    $("#tr-hint").textContent = "";
    return renderBoard(null);
  }
  // Palavras em blocos `nowrap` pra linha não quebrar no meio da palavra.
  let i = 0;
  text.innerHTML = st.text.split(" ").map((w, wi, all) => {
    const chars = [...w, ...(wi < all.length - 1 ? [" "] : [])].map((c) => {
      const cls = i < st.i ? "done" : i === st.i ? "cur" : "";
      i++;
      return `<span class="${cls}">${c === " " ? "&nbsp;" : esc(c)}</span>`;
    });
    return `<span class="w">${chars.join("")}</span>`;
  }).join("");

  const ch = st.text[st.i];
  const full = ch == null ? null : locate(st.map, ch);
  const first = full?.dead && !st.dead; // falta apertar a tecla morta
  const loc = first ? full.dead : full; // a tecla a apertar agora
  const layer = loc && st.data.layers[loc.layer];
  $("#tr-hint").innerHTML = loc
    ? `Próxima: <kbd>${ch === " " ? "espaço" : esc(ch)}</kbd> · <b class="${fgClass(st.fingers[loc.pos])}">${FINGERS[st.fingers[loc.pos]]}</b>` +
      (loc.layer ? ` · segure <b class="via-t">${esc(layer.displayName || layer.name)}</b>` : "") +
      (loc.shift ? ` · com <b class="shift-t">Shift</b>` : "") +
      (first ? ` · primeiro a tecla morta <kbd>${esc(loc.ch)}</kbd>` : full.dead ? ` · agora <kbd>${full.base === " " ? "espaço" : esc(full.base)}</kbd>` : "")
    : "";
  renderBoard(loc);
}

// Mapa de erros: o teclado colorido pela taxa de erro de cada tecla, com o histórico de
// todas as rodadas. As abas escolhem a layer; a digitação segue funcionando.
function renderHeat() {
  const heat = heatByPos(stats, st.map);
  const worst = Object.entries(stats)
    .filter(([c, s]) => s.h + s.m >= 5 && s.m && locate(st.map, c))
    .sort((a, b) => b[1].m / (b[1].h + b[1].m) - a[1].m / (a[1].h + a[1].m)).slice(0, 6)
    .map(([c, s]) => `<kbd>${c === " " ? "espaço" : esc(c)}</kbd> ${Math.round((s.m / (s.h + s.m)) * 100)}%`);
  $("#tr-hint").innerHTML = (heat.size
    ? `Mapa de erros: <span class="heat-scale"><i class="heat-0"></i><i class="heat-1"></i><i class="heat-2"></i><i class="heat-3"></i><i class="heat-4"></i></span> de nenhum erro a mais de 20%` +
      (worst.length ? ` · piores: ${worst.join(" ")}` : "")
    : "Mapa de erros: ainda sem dados. Faça algumas rodadas.") +
    ` · <a id="tr-reset" href="#">zerar histórico</a>`;
  $("#tr-reset").onclick = (e) => {
    e.preventDefault();
    const en = document.documentElement.lang === "en";
    if (!confirm(en ? "Erase the typing history used by the error map and the coach?" : "Apagar o histórico de digitação usado pelo mapa de erros e pelo coach?")) return;
    for (const c of Object.keys(stats)) delete stats[c];
    localStorage.removeItem(STATS_KEY);
    render();
  };
  return (pos) => { const l = heatLevel(heat.get(`${st.viewLayer}:${pos}`)); return l == null ? "heat-none" : "heat-" + l; };
}

// Dedos: o teclado colorido pelo dedo que cobre cada tecla, com a taxa de erro de cada
// dedo no histórico (5 tentativas ou mais).
function renderFingers() {
  const sum = FINGERS.map(() => ({ h: 0, m: 0 }));
  for (const [key, s] of heatByPos(stats, st.map)) {
    const f = sum[st.fingers[key.split(":")[1]]];
    f.h += s.h; f.m += s.m;
  }
  $("#tr-hint").innerHTML = "Dedos: cada cor é um dedo; o número é a sua taxa de erro. " + FINGERS.map((name, f) => {
    const { h, m } = sum[f];
    return `<span class="chip ${fgClass(f)}">${name}${h + m >= 5 ? ` <i>${Math.round((m / (h + m)) * 100)}%</i>` : ""}</span>`;
  }).join("");
  return (pos) => fgClass(st.fingers[pos]);
}

function renderBoard(loc) {
  const { layers, layout, catalog } = st.data;
  const active = st.view ? Math.min(st.viewLayer, layers.length - 1) : loc ? loc.layer : 0;
  const via = active ? layerKeyPos(layers, catalog, active) : null;
  const board = boardHtml(layout, layers[active].bindings, catalog, st.view === "heat" ? renderHeat() : st.view === "fingers" ? renderFingers() : (pos) =>
    loc && pos === loc.pos ? "target" : pos === via ? "via" : loc?.shift && st.shiftPos.has(pos) ? "shift" : "");
  $("#tr-tabs").innerHTML = layers.map((l, i) => `<span data-layer="${i}" class="${i === active ? "active" : ""}">${esc(l.displayName || l.name)}</span>`).join("");
  $("#tr-board").style.aspectRatio = board.ratio;
  $("#tr-board").innerHTML = board.html;
}

function finish() {
  st.end = Date.now();
  const score = wpm();
  if (score > Number(localStorage.getItem(bestKey()) || 0)) localStorage.setItem(bestKey(), score);
  const worst = [...st.miss].sort((a, b) => b[1] - a[1]).slice(0, 5);
  $("#tr-summary").innerHTML = `<b>${score}</b> ppm · <b>${accuracy()}%</b> de precisão` +
    (worst.length ? `<br>Onde você mais errou: ${worst.map(([c, n]) => `<kbd>${c === " " ? "espaço" : esc(c)}</kbd> ×${n}`).join(" ")}` : "<br>Nenhum erro.");
  $("#tr-result").classList.remove("hidden");
  render();
}

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey) return; // atalhos do navegador seguem funcionando
  if (e.target.closest?.("input, select, textarea, summary")) return; // digitando no painel do coach
  if (e.key === "Escape" || e.key === "Tab" || (e.key === "Enter" && st.end)) { e.preventDefault(); return newRound(); }
  if (st.end || !st.text) return;
  const want = st.text[st.i], loc = locate(st.map, want);
  // Tecla morta: o navegador avisa com "Dead" (alguns sistemas mandam o próprio acento).
  if (loc?.dead && !st.dead && (e.key === "Dead" || e.key === loc.dead.ch)) { st.dead = true; return render(); }
  if (e.key.length !== 1) return;
  e.preventDefault(); // espaço não rola a página; ' e / não abrem a busca
  st.start ??= Date.now();
  // Depois da morta o sistema pode entregar a letra já acentuada ou só a tecla apertada.
  const hit = e.key === want || (st.dead && e.key === loc.base);
  st.dead = false;
  record(want, hit);
  if (hit) {
    st.i++;
    $("#tr-text").classList.remove("miss");
    if (st.i === st.text.length) return finish();
  } else {
    st.errors++;
    st.miss.set(want, (st.miss.get(want) || 0) + 1);
    const text = $("#tr-text");
    text.classList.remove("miss");
    void text.offsetWidth; // reinicia a animação de erro
    text.classList.add("miss");
  }
  render();
});
setInterval(() => st.start && !st.end && renderStats(), 500);

$("#tr-modes").innerHTML = Object.entries(MODES).map(([m, label]) => `<button data-mode="${m}">${label}</button>`).join("");
$("#tr-modes").onclick = (e) => {
  if (!e.target.dataset.mode) return;
  st.mode = e.target.dataset.mode;
  localStorage.setItem("ks.train.mode", st.mode);
  e.target.blur(); // senão o espaço "clica" o botão em foco
  newRound();
};
$("#tr-lang").value = st.lang;
$("#tr-lang").onchange = (e) => { st.lang = e.target.value; localStorage.setItem("ks.train.lang", st.lang); e.target.blur(); newRound(); };
for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => {
  st.view = st.view === b.dataset.view ? null : b.dataset.view;
  for (const o of document.querySelectorAll("[data-view]")) o.classList.toggle("active", o.dataset.view === st.view);
  b.blur();
  render();
};
$("#tr-tabs").onclick = (e) => { if (st.view && e.target.dataset.layer) { st.viewLayer = Number(e.target.dataset.layer); render(); } };
$("#tr-finger").onchange = (e) => { st.finger = e.target.value === "" ? null : Number(e.target.value); e.target.blur(); newRound(); };
// Só os dedos que digitam algum caractere neste keymap e layout (polegar fica de fora: é quase só espaço).
function fillFingers() {
  const has = new Set([...st.map.keys()].map(fingerOf));
  if (!has.has(st.finger)) st.finger = null;
  $("#tr-finger").innerHTML = `<option value="">Todos os dedos</option>` +
    FINGERS.map((name, f) => (has.has(f) && f !== 4 && f !== 5 ? `<option value="${f}">${name}</option>` : "")).join("");
  $("#tr-finger").value = st.finger ?? "";
}
$("#tr-again").onclick = (e) => { e.target.blur(); newRound(); };

const { ok, json } = await api("/api/keymap");
if (ok) {
  st.data = json;
  setLocale(savedLocale());
  st.map = buildCharMap(json.layers, json.catalog, savedLocale());
  st.fingers = fingerMap(json.layout);
  fillFingers();
  $("#tr-locale").innerHTML = Object.entries(LOCALES).map(([id, l]) => `<option value="${id}">${l.label}</option>`).join("");
  $("#tr-locale").value = savedLocale();
  // Trocar o layout muda quais caracteres o keymap alcança: recomeça a rodada.
  $("#tr-locale").onchange = (e) => {
    localStorage.setItem("ks.locale", e.target.value);
    setLocale(e.target.value);
    st.map = buildCharMap(json.layers, json.catalog, e.target.value);
    fillFingers();
    e.target.blur();
    newRound();
  };
  json.layers[0].bindings.forEach((b, pos) => b.params.some((p) => /SHIFT|SHFT/.test(p)) && st.shiftPos.add(pos));
  $("#tr-profile").textContent = json.profile.name.startsWith("demo") ? "keymap de exemplo" : json.profile.name;
  newRound();
  initCoach({
    // O que sai da máquina: keymap, onde ficam as teclas mais erradas e os contadores. Nada pessoal.
    payload() {
      const erros = Object.entries(stats).filter(([c, s]) => s.m && locate(st.map, c))
        .sort((a, b) => b[1].m / (b[1].m + b[1].h) - a[1].m / (a[1].m + a[1].h)).slice(0, 25)
        .map(([c, s]) => ({ char: c, acertos: s.h, erros: s.m, ...locate(st.map, c) }));
      if (!erros.length) return null;
      return {
        teclado: json.profile.keyboard,
        linhas_por_posicao: json.layout.rows,
        layers: json.layers.map((l) => ({ nome: l.displayName || l.name, teclas: l.bindings.map((b) => `&${b.ref} ${b.params.join(" ")}`.trim()) })),
        erros,
        caracteres_disponiveis: [...st.map.keys()].join(""),
      };
    },
    usable: (text) => text.split(/\s+/).filter((t) => t && reachable(t)).join(" ").slice(0, 400),
    startDrill(text) { st.custom = text; newRound(); },
  });
} else {
  // #tr-text fica fora da tradução automática (é o texto do treino): traduza aqui.
  const en = document.documentElement.lang === "en";
  $("#tr-text").textContent = (en ? "Could not load the keymap: " : "Não consegui carregar o keymap: ") + (json.error || (en ? "unknown error" : "erro desconhecido"));
}
document.body.classList.remove("booting");
