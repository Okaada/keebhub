// Configuração da IA num lugar só: chave do OpenRouter, modelo e raciocínio. Vale para o
// coach do Treino e para o Assistente do Editor. Abre pelo botão "IA" do cabeçalho.
// A chave nunca fica no JS da página: é enviada uma vez e guardada no servidor.

export async function call(path, body) {
  const res = await fetch("/api/ai/" + path, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  // Resposta que não é JSON (página de erro do proxy): pelo menos o status aparece.
  return { ok: res.ok, json: await res.json().catch(() => (res.ok ? {} : { error: "HTTP " + res.status })) };
}

const CHANGED = "ks-ai"; // evento em `window`: chave, modelo ou raciocínio mudou
const EFFORTS = { low: "baixo", medium: "médio", high: "alto" };
const DEFAULT_MODEL = "anthropic/claude-sonnet-5.5"; // bom custo-benefício
const price = (m) => (m.in == null || m.out == null ? "" : ` · $${m.in} / $${m.out} por 1M`);

let statusP = null, modelsP = null;
// → { connected, signedIn, local }, buscado uma vez por página.
export const aiStatus = () => (statusP ??= call("status").then((r) => r.json));
const models = () => (modelsP ??= call("models").then((r) => r.json.models || []));

// Modelo válido da lista do OpenRouter: o escolhido, senão um padrão que exista.
async function currentModel() {
  const list = await models();
  const saved = localStorage.getItem("ks.ai.model");
  const has = (id) => list.some((m) => m.id === id);
  return has(saved) ? saved : has(DEFAULT_MODEL) ? DEFAULT_MODEL
    : list.find((m) => m.id.startsWith("anthropic/claude-sonnet"))?.id || list.find((m) => m.id.startsWith("anthropic/claude"))?.id || list[0]?.id || "";
}
const currentEffort = () => (Object.hasOwn(EFFORTS, localStorage.getItem("ks.ai.effort")) ? localStorage.getItem("ks.ai.effort") : "low");

// O que os pedidos usam: { model, effort }.
export const aiPrefs = async () => ({ model: await currentModel(), effort: currentEffort() });
export const onAiChange = (fn) => window.addEventListener(CHANGED, fn);
const changed = () => window.dispatchEvent(new Event(CHANGED));

// Linha "modelo · raciocínio" com atalho para o diálogo, usada nos dois painéis.
export function aiSummary(el) {
  el.classList.add("pos", "ai-summary");
  const text = document.createElement("span");
  const btn = Object.assign(document.createElement("button"), { type: "button", className: "quiet", textContent: "Configurar IA" });
  btn.onclick = openAiSettings;
  el.replaceChildren(text, btn);
  const draw = async () => {
    const { model, effort } = await aiPrefs();
    const name = (await models()).find((m) => m.id === model)?.name || model;
    text.textContent = model ? `${name} · raciocínio ${EFFORTS[effort]}` : "";
  };
  onAiChange(draw);
  draw();
}

let dialog = null;
function build() {
  const to = /\/(editor)?$/.test(location.pathname) ? "editor" : "trainer";
  dialog = document.createElement("dialog");
  dialog.className = "ai-dialog";
  dialog.setAttribute("aria-labelledby", "ai-title");
  dialog.innerHTML = `
    <div class="dlg-head">
      <strong id="ai-title">IA</strong><span class="soon">opcional</span>
      <span class="spacer"></span>
      <button class="ai-close">Fechar</button>
    </div>
    <p class="pos">Vale para o coach do Treino e para o Assistente do Editor. Você usa a sua própria conta do <a href="https://openrouter.ai" rel="noopener">OpenRouter</a>; o KeebHub não cobra nada.</p>

    <section class="ai-sec">
      <h3>Chave do OpenRouter <span class="soon ai-state"></span></h3>
      <p class="note ai-gone hidden">Chave apagada do KeebHub. Ela continua válida no OpenRouter até expirar: para cancelá-la de vez, apague-a em <a href="https://openrouter.ai/settings/keys" rel="noopener">openrouter.ai/settings/keys</a>.</p>
      <p class="pos ai-local hidden">Modo local: defina a variável de ambiente <code>OPENROUTER_API_KEY</code> e reinicie o servidor.</p>
      <p class="pos ai-local-on hidden">Modo local: a chave vem da variável de ambiente <code>OPENROUTER_API_KEY</code> e não sai da sua máquina.</p>
      <div class="ai-web">
        <div class="ai-connected hidden">
          <p class="pos">Guardada cifrada na sua conta do GitHub. Só é aberta para enviar um pedido seu.</p>
          <button class="ai-out">Desconectar</button>
        </div>
        <div class="ai-missing hidden">
          <p class="note ai-signin hidden">Para conectar, <a href="/api/auth/login">entre com o GitHub</a>: a chave fica guardada, cifrada, na sua conta.</p>
          <div class="ai-ways">
            <p class="pos">Um clique. O OpenRouter cria uma chave só para o KeebHub, com teto de gasto e validade que você confirma.</p>
            <a class="btn-primary" href="/api/ai/login?to=${to}">Conectar com OpenRouter</a>
            <form class="ai-key-form">
              <label for="ai-key-input">Ou cole uma chave <code>sk-or-…</code></label>
              <div class="ai-row">
                <input type="text" name="username" autocomplete="username" value="openrouter" hidden />
                <input id="ai-key-input" type="password" name="password" autocomplete="current-password" placeholder="sk-or-…" required />
                <button>Usar chave</button>
              </div>
              <p class="pos ai-key-msg" role="alert"></p>
            </form>
          </div>
          <details>
            <summary>Rodar na sua máquina, sem entregar a chave</summary>
            <p>A chave não passa pelo KeebHub nem exige login: fica numa variável de ambiente no seu computador.</p>
            <pre class="diff">git clone https://github.com/Okaada/keebhub
cd keebhub
OPENROUTER_API_KEY=sk-or-… npm start</pre>
          </details>
        </div>
        <details>
          <summary>Como sua chave é tratada</summary>
          <ul>
            <li>A IA é opcional. Editor, treino e mapa de erros funcionam sem ela e sem chave nenhuma. O KeebHub não vende créditos nem ganha comissão: você paga só o OpenRouter, pelo que usar.</li>
            <li>A chave é separada. Em "Conectar com OpenRouter" ele cria uma chave só para o KeebHub; não é a sua senha nem a sua chave principal. Sugerimos teto de US$ 5 e validade de 30 dias, e você pode baixar os dois na tela de autorização. Se for colar uma chave, crie uma só para o KeebHub, com teto baixo.</li>
            <li>Ela é guardada cifrada. O servidor manda a chave para o AWS KMS cifrar e grava só o resultado, ligado à sua conta do GitHub. A chave que abre esse cofre fica dentro do KMS e não pode ser copiada de lá: um vazamento do banco de dados não revela a sua chave.</li>
            <li>Ela só é aberta quando você envia um pedido ao coach ou ao Assistente. O servidor pede ao KMS para abrir, chama o OpenRouter e descarta. A chave não volta para o navegador, não vai para cookie e não é escrita em log.</li>
            <li>O que você ainda precisa confiar: para fazer a chamada, o servidor do KeebHub consegue abrir a chave, então quem opera o site poderia, em tese, usá-la. O prejuízo possível é o teto que você definiu, cada abertura fica no registro de auditoria da AWS e o código é aberto. Se preferir não confiar, rode na sua máquina.</li>
            <li>Desconectar apaga a chave cifrada do KeebHub na hora, mas não cancela a chave no OpenRouter (ele não deixa um aplicativo fazer isso): apague-a também no painel do OpenRouter. Sair do GitHub não apaga nada; a chave continua guardada para a próxima visita.</li>
            <li>Só vai para o modelo o que aparece em "O que será enviado", no coach e no Assistente.</li>
          </ul>
        </details>
      </div>
    </section>

    <section class="ai-sec ai-prefs hidden">
      <h3><label for="ai-model">Modelo</label></h3>
      <input id="ai-model" list="ai-models" placeholder="Buscar modelo…" autocomplete="off" spellcheck="false" />
      <datalist id="ai-models"></datalist>
      <p class="pos ai-model-info"></p>
      <h3><label for="ai-effort">Raciocínio</label></h3>
      <select id="ai-effort">
        <option value="low">Baixo · gasta menos</option>
        <option value="medium">Médio</option>
        <option value="high">Alto · gasta mais</option>
      </select>
      <p class="pos">Quanto o modelo pensa antes de responder. Raciocínio é cobrado como resposta: mais raciocínio gasta mais da sua chave e demora mais.</p>
    </section>`;
  document.body.append(dialog);
  const q = (s) => dialog.querySelector(s);
  const show = (s, on) => q(s).classList.toggle("hidden", !on);

  async function draw() {
    const st = await aiStatus();
    q(".ai-state").textContent = st.connected ? "conectada" : "sem chave";
    show(".ai-local", st.local && !st.connected);
    show(".ai-local-on", st.local && st.connected);
    show(".ai-web", !st.local);
    show(".ai-connected", st.connected);
    show(".ai-missing", !st.connected);
    // No site a chave fica guardada na conta do GitHub: sem login não há como conectar.
    show(".ai-signin", !st.signedIn);
    show(".ai-ways", st.signedIn);
    show(".ai-prefs", st.connected);
    if (st.connected) picker();
  }

  let picked = false;
  // Campo de busca com a lista do OpenRouter (centenas de modelos): digitar filtra por nome
  // ou id. Só vale um id da lista; fora disso volta o último escolhido.
  async function picker() {
    if (picked) return;
    picked = true;
    const list = await models(), input = q("#ai-model");
    const byId = new Map(list.map((m) => [m.id, m]));
    q("#ai-models").replaceChildren(...list.map((m) => new Option(m.name + price(m), m.id)));
    let current = await currentModel();
    const paint = () => {
      input.value = current;
      const m = byId.get(current);
      q(".ai-model-info").textContent = m ? m.name + price(m) + " tokens (entrada / saída)" : "";
    };
    paint();
    input.onfocus = () => input.select(); // digitar já substitui e abre a busca
    input.oninput = () => {
      if (!byId.has(input.value)) return;
      current = input.value;
      localStorage.setItem("ks.ai.model", current);
      paint();
      changed();
    };
    input.onblur = paint;
    q("#ai-effort").value = currentEffort();
    q("#ai-effort").onchange = () => { localStorage.setItem("ks.ai.effort", q("#ai-effort").value); changed(); };
  }

  q(".ai-close").onclick = () => dialog.close();
  q(".ai-key-form").onsubmit = async (e) => {
    e.preventDefault(); // envio por fetch: a chave não vai pra URL nem recarrega a página
    const { ok, json } = await call("key", { key: q("#ai-key-input").value.trim() });
    q("#ai-key-input").value = "";
    q(".ai-key-msg").textContent = ok ? "" : json.error || "Não consegui salvar a chave.";
    if (!ok) return;
    (await aiStatus()).connected = true;
    show(".ai-gone", false);
    await draw();
    changed();
  };
  q(".ai-out").onclick = async () => {
    if (!(await call("logout", {})).ok) return; // nada foi apagado: não finge que desconectou
    (await aiStatus()).connected = false;
    show(".ai-gone", true); // lembra de cancelar a chave no OpenRouter
    await draw();
    changed();
  };
  return draw();
}

export async function openAiSettings() {
  if (!dialog) await build();
  dialog.showModal();
}
