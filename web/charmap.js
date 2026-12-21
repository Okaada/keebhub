// Onde cada caractere mora no keymap do usuário: é o que deixa o treino mostrar a
// tecla certa (e a layer a segurar) no teclado dele. Puro, sem DOM.

const NAMED = {
  SPACE: " ", GRAVE: "`", MINUS: "-", EQUAL: "=", LBKT: "[", RBKT: "]", BSLH: "\\", SEMI: ";", SQT: "'",
  COMMA: ",", DOT: ".", FSLH: "/", LEFT_BRACKET: "[", RIGHT_BRACKET: "]", BACKSLASH: "\\", SEMICOLON: ";",
  SINGLE_QUOTE: "'", APOS: "'", APOSTROPHE: "'", PERIOD: ".", SLASH: "/",
  EXCL: "!", EXCLAMATION: "!", AT: "@", AT_SIGN: "@", HASH: "#", POUND: "#", DLLR: "$", DOLLAR: "$",
  PRCNT: "%", PERCENT: "%", CARET: "^", AMPS: "&", AMPERSAND: "&", STAR: "*", ASTRK: "*", ASTERISK: "*",
  LPAR: "(", RPAR: ")", LEFT_PARENTHESIS: "(", RIGHT_PARENTHESIS: ")", UNDER: "_", UNDERSCORE: "_", PLUS: "+",
  LBRC: "{", RBRC: "}", LEFT_BRACE: "{", RIGHT_BRACE: "}", PIPE: "|", COLON: ":", DQT: '"', DOUBLE_QUOTES: '"',
  LT: "<", GT: ">", LESS_THAN: "<", GREATER_THAN: ">", QMARK: "?", QUESTION: "?", TILDE: "~",
  KP_PLUS: "+", KP_MINUS: "-", KP_MULTIPLY: "*", KP_ASTERISK: "*", KP_DIVIDE: "/", KP_SLASH: "/", KP_EQUAL: "=", KP_DOT: ".",
};
// Layout US: caractere com Shift → tecla base.
const SHIFTED = { "!": "1", "@": "2", "#": "3", $: "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0",
  _: "-", "+": "=", "{": "[", "}": "]", "|": "\\", ":": ";", '"': "'", "<": ",", ">": ".", "?": "/", "~": "`" };
const UNSHIFT = Object.fromEntries(Object.entries(SHIFTED).map(([s, b]) => [b, s]));

// Layout de teclado configurado no sistema operacional. O keycode do ZMK aponta uma tecla
// física (as de um teclado US); quem decide o caractere é o sistema. Cada tabela lista só
// as teclas que diferem do US: tecla física (pelo caractere US sem Shift) → "sem Shift" + "com Shift".
// INT1 e NUBS são as duas teclas a mais do ABNT2 (ao lado do Shift direito e do esquerdo).
// Layout escolhido pelo usuário (vale para o editor e o treino, neste navegador).
export const savedLocale = () => (LOCALES[globalThis.localStorage?.getItem("ks.locale")] ? localStorage.getItem("ks.locale") : "us");

// `accents`: marca Unicode do acento (forma NFD da letra) → tecla morta que o produz.
const ACUTE = "\u0301", GRAVE = "\u0300", TILDE = "\u0303", CIRC = "\u0302", TREMA = "\u0308", CEDILLA = "\u0327";
export const LOCALES = {
  us: { label: "US", keys: {}, dead: "", accents: {} },
  // Teclas do US, mas ' ` ~ ^ " são mortas. shortcut: ' + c = ç como no Windows e no macOS;
  // no Linux sai ć, criar um layout próprio se pedirem.
  usintl: { label: "US Internacional", keys: {}, dead: "'`~^\"", accents: { [ACUTE]: "'", [GRAVE]: "`", [TILDE]: "~", [CIRC]: "^", [TREMA]: '"', [CEDILLA]: "'" } },
  abnt2: {
    label: "ABNT2",
    keys: { "6": "6¨", "`": "'\"", "[": "´`", "]": "[{", "\\": "]}", ";": "çÇ", "'": "~^", "/": ";:", INT1: "/?", NUBS: "\\|" },
    dead: "´`~^¨", // teclas mortas: sozinhas não digitam nada
    accents: { [ACUTE]: "´", [GRAVE]: "`", [TILDE]: "~", [CIRC]: "^", [TREMA]: "¨" },
  },
};
const usToken = (c) => (/[0-9]/.test(c) ? "N" + c : SHIFTED[c] ? `LS(${usToken(SHIFTED[c])})` : Object.keys(NAMED).find((t) => NAMED[t] === c && !/KP_/.test(t)));
const EXTRA = { INT1: "INT1", INT_RO: "INT1", INTERNATIONAL_1: "INT1", NUBS: "NUBS", NON_US_BSLH: "NUBS", NON_US_BACKSLASH: "NUBS" };

// Keycode ZMK → caractere num sistema com layout US (null se não digita texto).
function usChar(tok) {
  const shifted = /^[LR]S\((.+)\)$/.exec(tok);
  if (shifted) {
    const c = usChar(shifted[1]);
    return c == null ? null : /^[a-z]$/.test(c) ? c.toUpperCase() : UNSHIFT[c] ?? null;
  }
  if (/^[A-Z]$/.test(tok)) return tok.toLowerCase();
  const digit = /^(?:N|NUMBER_|KP_N|KP_NUMBER_)([0-9])$/.exec(tok);
  if (digit) return digit[1];
  return NAMED[tok] ?? null;
}

// Keycode ZMK → caractere que ele digita no layout `locale` (null se não digita texto).
export function keycodeChar(tok, locale = "us") {
  if (typeof tok !== "string") return null;
  const keys = (LOCALES[locale] || LOCALES.us).keys;
  const inner = /^[LR]S\((.+)\)$/.exec(tok)?.[1];
  const extra = EXTRA[inner ?? tok];
  if (extra) return keys[extra]?.[inner ? 1 : 0] ?? null; // tecla que não existe no layout US
  const c = usChar(tok);
  if (c == null || /KP_/.test(tok)) return c; // teclado numérico não muda com o layout
  const base = SHIFTED[c] ?? c; // tecla física
  return keys[base] ? [...keys[base]][c === base ? 0 : 1] : c;
}

// Keycode enviado no toque: o parâmetro `keycode` do behavior; em behaviors custom
// (hold-tap do usuário, sem tipos) o último parâmetro, como o editor já assume.
function tapToken(b, catalog) {
  const entry = catalog.find((e) => e.ref === b.ref);
  if (!entry || entry.custom) return b.params.length ? b.params[b.params.length - 1] : null;
  const i = entry.params.findIndex((p) => p.type === "keycode");
  return i < 0 ? null : b.params[i] ?? null;
}

// Map caractere → { layer, pos }. Em empate vence a layer mais baixa. Teclas mortas do
// layout ficam de fora do mapa (sozinhas não digitam nada) e vão para `map.deadKeys`.
export function buildCharMap(layers, catalog, locale = "us") {
  const map = new Map();
  const loc = LOCALES[locale] || LOCALES.us;
  map.locale = loc;
  map.deadKeys = new Map(); // com as mortas: onde fica a tecla de cada acento
  layers.forEach((l, layer) => l.bindings.forEach((b, pos) => {
    const c = keycodeChar(tapToken(b, catalog), locale);
    if (c == null) return;
    if (!map.deadKeys.has(c)) map.deadKeys.set(c, { layer, pos });
    if (!loc.dead.includes(c) && !map.has(c)) map.set(c, { layer, pos });
  }));
  // Caractere com Shift → o sem Shift da mesma tecla, neste layout.
  map.deadShifted = Object.fromEntries(Object.entries(SHIFTED).map(([s, base]) => [keycodeChar(usToken(s), locale), keycodeChar(usToken(base), locale)]));
  for (const k of Object.values(loc.keys)) map.deadShifted[[...k][1]] = [...k][0];
  map.shifted = { ...map.deadShifted };
  for (const d of loc.dead) delete map.shifted[d];
  return map;
}

// Tecla (e Shift) de um caractere em `keys`, ou null.
function keyOf(keys, shifted, ch) {
  if (keys.has(ch)) return { ...keys.get(ch), shift: false };
  const base = ch !== ch.toLowerCase() ? ch.toLowerCase() : shifted[ch];
  return base != null && keys.has(base) ? { ...keys.get(base), shift: true } : null;
}

// Como digitar `ch`: { layer, pos, shift } ou null se o keymap não alcança. Letra acentuada
// (ou o próprio acento) num layout com teclas mortas sai em duas teclas: vem também
// `dead` (a tecla morta, apertada antes, e o caractere `ch` dela) e `base` (o que a segunda
// tecla digita sozinha: a letra, ou espaço para o acento solto).
export function locate(map, ch) {
  const direct = keyOf(map, map.shifted || SHIFTED, ch);
  const loc = map.locale;
  if (direct || !loc?.dead) return direct;
  const [letter, mark, more] = ch.normalize("NFD");
  const accent = more ? null : mark ? loc.accents[mark] : loc.dead.includes(ch) ? ch : null;
  if (!accent) return null;
  const base = mark ? letter : " ";
  const second = keyOf(map, map.shifted, base), dead = keyOf(map.deadKeys, map.deadShifted, accent);
  return second && dead ? { ...second, base, dead: { ...dead, ch: accent } } : null;
}

// Posição, na layer base, da tecla que dá acesso à layer `target` (null se não achar).
// Behaviors custom (ex.: `&mo_mt 2 LBKT`) não têm tipos: vale o 1º parâmetro de um
// hold-tap, só quando nenhum behavior tipado aponta pra layer.
export function layerKeyPos(layers, catalog, target) {
  const t = String(target);
  const entryOf = (b) => catalog.find((e) => e.ref === b.ref);
  const base = layers[0].bindings;
  let pos = base.findIndex((b) => entryOf(b)?.params.some((p, i) => p.type === "layer" && String(b.params[i]) === t));
  if (pos < 0) pos = base.findIndex((b) => entryOf(b)?.custom && b.params.length >= 2 && String(b.params[0]) === t);
  return pos < 0 ? null : pos;
}

// Acertos e erros por tecla física, a partir do histórico por caractere do treino: soma os
// caracteres que moram na mesma posição (com e sem Shift). Chave "layer:pos" → { h, m }.
export function heatByPos(stats, map) {
  const out = new Map();
  for (const [ch, s] of Object.entries(stats || {})) {
    const loc = locate(map, ch);
    if (!loc) continue; // caractere que este keymap (ou layout) não alcança
    const key = `${loc.layer}:${loc.pos}`;
    const cur = out.get(key) || { h: 0, m: 0 };
    out.set(key, { h: cur.h + (Number(s.h) || 0), m: cur.m + (Number(s.m) || 0) });
  }
  return out;
}

// Faixa de cor pela taxa de erro: 0 (sem erro) a 4 (mais de 20%). null = menos de 5
// tentativas, pouco pra dizer qualquer coisa.
export function heatLevel(cell) {
  const n = cell ? cell.h + cell.m : 0;
  if (n < 5) return null;
  const rate = cell.m / n;
  return rate === 0 ? 0 : rate <= 0.05 ? 1 : rate <= 0.1 ? 2 : rate <= 0.2 ? 3 : 4;
}

// Dedo de cada tecla, pela geometria: [pos] → 0..9, da esquerda para a direita
// (0 mindinho esq. … 3 indicador esq., 4 e 5 polegares, 6 indicador dir. … 9 mindinho dir.).
// A coluna mais alta da linha de cima é a do dedo médio (column stagger); sem stagger, a
// 3ª a partir do centro. Daí para fora: anelar e mindinho; para dentro: indicador.
// Polegar = última linha, menos a tecla que continua uma coluna num teclado de até 4 linhas.
// shortcut: vale para split ortho/column-stagger. Em row-stagger, ou sem layout físico
// (grade derivada do keymap), sai aproximado; trocar por dedo declarado no layout se pedirem.
export function fingerMap(layout) {
  const { keys, rows, unit = 56 } = layout;
  const xs = keys.map((k) => k.x);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const lastRow = rows.length > 1 ? rows[rows.length - 1][0] : keys.length;
  const sides = [false, true].map((right) => {
    const cols = keys.slice(...rows[0]).filter((k) => (k.x >= mid) === right).sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid));
    const top = Math.min(...cols.map((k) => k.y));
    const middle = cols.map((_, i) => i).filter((i) => cols[i].y - top < 1).sort((a, b) => Math.abs(a - 2) - Math.abs(b - 2))[0];
    return { cols, middle };
  });
  return keys.map((k, pos) => {
    const right = k.x >= mid, { cols, middle } = sides[+right];
    const col = cols.reduce((best, c, i) => (Math.abs(c.x - k.x) < Math.abs(cols[best].x - k.x) ? i : best), 0);
    const inColumn = cols.length && Math.abs(cols[col].x - k.x) <= unit / 8;
    const thumb = pos >= lastRow && !(rows.length <= 4 && inColumn);
    const f = thumb ? 4 : col < middle ? 3 : col === middle ? 2 : col === middle + 1 ? 1 : 0;
    return right ? 9 - f : f;
  });
}
