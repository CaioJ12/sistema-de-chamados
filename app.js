// link de "redefinir senha" vindo do e-mail (capturado antes do Supabase limpar o endereço)
const RECUPERACAO = /type=recovery/.test(location.hash);
let ABRIR_ID = +new URLSearchParams(location.search).get("chamado") || null;
let ABRIR_MEUS = new URLSearchParams(location.search).has("meus");
let ABRIR_BACKUP = new URLSearchParams(location.search).has("backup");
const sb = CHAMADOS_CONFIG.demo ? criarClienteDemo() : supabase.createClient(CHAMADOS_CONFIG.url, CHAMADOS_CONFIG.anonKey);
const $ = (id) => document.getElementById(id);
const esc = CH.esc;
const S = { me: null, view: null, chamados: [], pessoas: [], filtro: "fila", busca: "", fTipo: "", fImp: "", fPessoa: "", fPeriodo: "", fDe: "", fAte: "" };

/* ================= utilidades ================= */
function toast(t) {
  const el = document.createElement("div");
  el.className = "toast"; el.setAttribute("role", "status"); el.textContent = t;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}
function iniciais(n) { return (n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase(); }
function meter(imp) { const i = CH.importancia[imp]; return `<span class="meter" data-n="${i.nivel}" style="--c:${i.cor}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`; }
function tipoNome(c) { return c.tipo === "outros" && c.tipo_outro ? c.tipo_outro : CH.tipo[c.tipo].nome; }
function localInput(d) { if (!d) return ""; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); }
function duracao(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 1) return "menos de 1 min";
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  if (h < 24) return h + " h " + String(m % 60).padStart(2, "0") + " min";
  return Math.floor(h / 24) + " d " + (h % 24) + " h";
}
const hora = (d) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const ativo = (c) => c.status === "aberto" || c.status === "em_andamento" || c.status === "pausado";
// tempo realmente trabalhado (soma dos trechos já fechados + o trecho atual, se estiver rodando)
function tempoGasto(c) {
  let ms = (c.trabalhado_min || 0) * 60000;
  if (c.status === "em_andamento" && c.iniciado_em) ms += Date.now() - new Date(c.iniciado_em);
  if (!ms && c.status === "concluido" && c.iniciado_em && c.concluido_em) ms = new Date(c.concluido_em) - new Date(c.iniciado_em);
  return ms;
}
const atrasado = (c) => ativo(c) && c.agendado_para && new Date(c.agendado_para) < new Date();
async function erroFuncao(error) {
  try { const j = await error.context.json(); return j.error || error.message; } catch { return error.message; }
}

/* ================= login ================= */
let modoSetup = false;
function montarLogin() {
  $("tabsStack").innerHTML = Object.values(CH.tipo).map((t, i) =>
    `<div class="ftab" style="--c:${t.cor};--i:${i};--w:${92 - (i % 3) * 9}%"><span>${t.icone} ${t.nome}</span><span>${["Contas a pagar", "Cobranças", "Clientes e fornecedores", "Retornar contato", "Achar documento", "Notas fiscais", "O que for"][i]}</span></div>`).join("");
  $("legendImp").innerHTML = Object.values(CH.importancia).map((i) => `<div>${meter(Object.keys(CH.importancia).find((k) => CH.importancia[k] === i))}${i.nome}</div>`).join("");
}
$("esqueci").onclick = () => esqueciSenha();
$("pwToggle").onclick = () => {
  const s = $("lSenha"), show = s.type === "password";
  s.type = show ? "text" : "password"; $("pwToggle").textContent = show ? "Ocultar" : "Mostrar";
};
function setModoSetup(on) {
  $("sCargo").innerHTML = CH.opcoesCargo("");
  modoSetup = on;
  $("setupFields").classList.toggle("hidden", !on);
  $("lTitle").textContent = on ? "Configure o administrador" : "Entrar";
  $("lSub").textContent = on
    ? "Primeiro acesso. A conta criada agora administra todos os chamados e cadastra as outras pessoas."
    : "Use o e-mail e a senha que o administrador cadastrou para você.";
  $("lBtn").textContent = on ? "Criar conta de administrador" : "Entrar";
  $("lSenha").autocomplete = on ? "new-password" : "current-password";
  $("lFoot").classList.toggle("hidden", on);
}
function lErro(t) { $("lMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`; }
function traduz(m) {
  if (/Invalid login/i.test(m)) return "E-mail ou senha incorretos.";
  if (/Email not confirmed/i.test(m)) return "Esta conta ainda não foi liberada pelo administrador.";
  if (/already registered/i.test(m)) return "Este e-mail já tem conta.";
  if (/Password should be|at least/i.test(m)) return "A senha precisa ter pelo menos 8 caracteres.";
  if (/rate limit/i.test(m)) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  return m;
}
$("loginForm").onsubmit = async (e) => {
  e.preventDefault(); $("lMsg").innerHTML = "";
  const email = $("lEmail").value.trim(), password = $("lSenha").value;
  if (!email || !password) return lErro("Preencha e-mail e senha.");
  $("lBtn").disabled = true;
  try {
    if (modoSetup) {
      const nome = $("sNome").value.trim(), cargo = $("sCargo").value.trim();
      if (nome.length < 2) return lErro("Informe seu nome.");
      if (password.length < 8) return lErro("A senha precisa ter pelo menos 8 caracteres.");
      const r = await sb.auth.signUp({ email, password, options: { data: { nome, cargo } } });
      if (r.error) return lErro(traduz(r.error.message));
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return lErro(traduz(error.message));
    await entrar();
  } finally { $("lBtn").disabled = false; }
};

async function mostrarLogin() {
  $("boot").classList.add("hidden"); $("app").classList.add("hidden"); $("login").classList.remove("hidden");
  montarLogin();
  const { data } = await sb.rpc("existe_admin");
  setModoSetup(data === false);
}

/* ================= sessão ================= */
async function entrar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return mostrarLogin();
  const { data: me } = await sb.from("perfis").select("*").eq("id", session.user.id).maybeSingle();
  if (!me || me.situacao !== "ativo") {
    await sb.auth.signOut(); await mostrarLogin();
    return lErro(me?.situacao === "bloqueado" ? "Esta conta foi bloqueada." : "Esta conta ainda não foi liberada pelo administrador.");
  }
  S.me = me;
  $("boot").classList.add("hidden"); $("login").classList.add("hidden"); $("app").classList.remove("hidden");
  $("meNome").textContent = me.nome; $("meCargo").textContent = me.cargo || (me.papel === "admin" ? "Administrador" : "");
  $("meAv").textContent = iniciais(me.nome);
  montarNav();
  if (ABRIR_MEUS) { ABRIR_MEUS = false; history.replaceState(null, "", location.pathname); ir("meus"); }
  else if (ABRIR_BACKUP && ehAdmin()) { ABRIR_BACKUP = false; history.replaceState(null, "", location.pathname); ir("conta"); }
  else ir(podeVerAgenda() ? "agenda" : "novo");
}
$("sair").onclick = async () => { await sb.auth.signOut(); location.reload(); };

const ehAdmin = () => S.me?.papel === "admin";
const podeVerAgenda = () => ehAdmin() || CH.cargosAgenda.includes(S.me?.cargo);
function montarNav() {
  const itens = ehAdmin()
    ? [["agenda", "Agenda"], ["historico", "Histórico"], ["painel", "Lista"], ["indicadores", "Indicadores"], ["novo", "Novo chamado"], ["pessoas", "Pessoas"], ["conta", "Minha conta"]]
    : podeVerAgenda() ? [["agenda", "Agenda"], ["historico", "Histórico"], ["indicadores", "Indicadores"], ["novo", "Novo chamado"], ["meus", "Meus chamados"], ["conta", "Minha conta"]]
    : [["novo", "Novo chamado"], ["meus", "Meus chamados"], ["conta", "Minha conta"]];
  $("nav").innerHTML = itens.map(([k, n]) => `<button data-v="${k}">${n}</button>`).join("");
  $("nav").onclick = (e) => { const b = e.target.closest("button"); if (b) ir(b.dataset.v); };
}
function ir(v) {
  if (S.sobre && v !== "agenda" && !sairSobre()) return;
  S.view = v;
  [...$("nav").children].forEach((b) => b.dataset.v === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  fecharFicha();
  if (!ehAdmin() && !["novo", "conta", "meus"].concat(podeVerAgenda() ? ["agenda", "historico", "indicadores"] : []).includes(v)) v = S.view = "novo";
  ({ novo: viewNovo, painel: viewPainel, pessoas: viewPessoas, agenda: viewAgenda, conta: viewConta, historico: viewHistorico, meus: viewMeus, indicadores: viewIndicadores })[v]();
  window.scrollTo(0, 0);
}

/* ================= novo chamado ================= */
function viewNovo() {
  const me = S.me;
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Novo chamado</h1><p>Entra na fila ou na data que você escolher.</p></div></div>
  <form class="compose" id="fNovo" novalidate>
    <div class="as"><div class="avatar">${esc(iniciais(me.nome))}</div><div><small>Abrindo como</small><b>${esc(me.nome)}</b>${me.cargo ? `, ${esc(me.cargo)}` : ""}</div></div>

    <fieldset class="group" style="border:0;padding:0;margin:0 0 26px">
      <legend class="gl">Importância</legend>
      <div class="imp-pick">${Object.entries(CH.importancia).map(([k, i]) =>
        `<label style="--c:${i.cor}"><input type="radio" name="imp" value="${k}"><span class="opt">${meter(k)}${i.nome}</span></label>`).join("")}</div>
    </fieldset>

    <fieldset class="group" style="border:0;padding:0;margin:0 0 26px">
      <legend class="gl">Tipo</legend>
      <div class="type-pick">${Object.entries(CH.tipo).map(([k, t]) =>
        `<label style="--c:${t.cor}"><input type="radio" name="tipo" value="${k}"><span class="opt"><span aria-hidden="true">${t.icone}</span>${t.nome}</span></label>`).join("")}</div>
      <input class="input hidden" id="tipoOutro" maxlength="80" placeholder="Qual é o tipo?" style="margin-top:10px" />
    </fieldset>

    <label class="field group"><span>Observações</span>
      <textarea class="input" id="obs" maxlength="4000" placeholder="Valor, para quem, número da nota, prazo…"></textarea></label>

    <div class="group">
      <span class="gl">Quando</span>
      <div class="when" id="when" role="group" aria-label="Quando">
        <button type="button" data-v="fila" aria-pressed="true">Pôr na fila</button>
        <button type="button" data-v="data" aria-pressed="false">Data marcada</button>
        <button type="button" data-v="repetir" aria-pressed="false">Repetir</button>
      </div>
      <p class="hint" id="pFila">Entra no horário livre mais próximo da agenda, ou no próximo dia útil.</p>
      <div class="sub-panel hidden" id="pData"><label class="field" style="margin:0"><span>Dia e hora</span><input class="input" type="datetime-local" id="dataHora" /></label></div>
      <div class="sub-panel hidden" id="pRep">
        <div class="rep-pick" style="margin-bottom:14px">
          <label><input type="radio" name="rep" value="diaria"><span>Todo dia</span></label>
          <label><input type="radio" name="rep" value="semanal"><span>Dias da semana</span></label>
          <label><input type="radio" name="rep" value="mensal"><span>Todo mês</span></label>
        </div>
        <div class="day-pick hidden" id="pSemana" style="margin-bottom:14px">${CH.diasSemana.map((d, i) =>
          `<label><input type="checkbox" name="dia" value="${i}"><span>${d}</span></label>`).join("")}</div>
        <label class="field hidden" id="pMes"><span>Dia do mês</span><input class="input" type="number" id="diaMes" min="1" max="31" value="5" style="max-width:120px" /></label>
        <div class="row2">
          <label class="field" style="margin:0"><span>Horário</span><input class="input" type="time" id="horaRep" value="09:00" /></label>
          <label class="field" style="margin:0"><span>Começar em <small>(opcional)</small></span><input class="input" type="date" id="inicioRep" /></label>
        </div>
        <span class="gl" style="margin:16px 0 8px;font-weight:600;font-size:.9rem;color:var(--ink-2)">Por quanto tempo repete</span>
        <div class="rep-pick">
          <label><input type="radio" name="fim" value="sempre" checked><span>Não para</span></label>
          <label><input type="radio" name="fim" value="7"><span>7 dias</span></label>
          <label><input type="radio" name="fim" value="30"><span>30 dias</span></label>
          <label><input type="radio" name="fim" value="data"><span>Até uma data</span></label>
        </div>
        <input class="input hidden" type="date" id="fimData" style="max-width:200px;margin-top:10px" aria-label="Repetir até" />
      </div>
    </div>

    ${campoAnexos()}

    <label class="field group"><span>Tempo estimado <small>(quanto tempo leva para fazer)</small></span>
      <select class="input" id="duracao" style="max-width:220px">
        ${[[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hora"], [90, "1h30"], [120, "2 horas"], [180, "3 horas"], [240, "4 horas"]].map(([v, n]) => `<option value="${v}" ${v === 30 ? "selected" : ""}>${n}</option>`).join("")}
      </select></label>

    <button class="btn" id="bEnviar" type="submit" style="padding:13px 26px">Abrir chamado</button>
    <div id="nMsg" role="alert"></div>
  </form>`;

  let quando = "fila";
  ligarCampoAnexos();
  $("when").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    quando = b.dataset.v;
    [...$("when").children].forEach((x) => x.setAttribute("aria-pressed", x === b));
    $("pData").classList.toggle("hidden", quando !== "data");
    $("pFila").classList.toggle("hidden", quando !== "fila");
    $("nMsg").innerHTML = "";
    $("pRep").classList.toggle("hidden", quando !== "repetir");
  };
  $("fNovo").onchange = (e) => {
    if (e.target.name === "tipo") $("tipoOutro").classList.toggle("hidden", e.target.value !== "outros");
    if (e.target.name === "fim") $("fimData").classList.toggle("hidden", e.target.value !== "data");
    if (e.target.name === "rep") {
      $("pSemana").classList.toggle("hidden", e.target.value !== "semanal");
      $("pMes").classList.toggle("hidden", e.target.value !== "mensal");
    }
  };
  const val = (n) => document.querySelector(`#fNovo input[name="${n}"]:checked`)?.value;
  const erro = (t) => ($("nMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);

  $("fNovo").onsubmit = async (e) => {
    e.preventDefault(); $("nMsg").innerHTML = "";
    const imp = val("imp"), tipo = val("tipo");
    if (!imp) return erro("Escolha a importância.");
    if (!tipo) return erro("Escolha o tipo.");
    if (tipo === "outros" && !$("tipoOutro").value.trim()) return erro("Escreva qual é o tipo.");
    const p = {
      p_importancia: imp, p_tipo: tipo, p_observacoes: $("obs").value, p_tipo_outro: tipo === "outros" ? $("tipoOutro").value : null,
      p_agendado_para: null, p_repeticao: "nenhuma", p_repeticao_dias: null, p_repeticao_dia_mes: null,
      p_duracao_min: +$("duracao").value,
    };
    if (quando === "data") {
      if (!$("dataHora").value) return erro("Escolha o dia e a hora.");
      p.p_agendado_para = new Date($("dataHora").value).toISOString();
    }
    if (quando === "repetir") {
      const rep = val("rep"); if (!rep) return erro("Escolha como o chamado se repete.");
      p.p_repeticao = rep;
      if (rep === "semanal") {
        p.p_repeticao_dias = [...document.querySelectorAll('#fNovo input[name="dia"]:checked')].map((x) => +x.value);
        if (!p.p_repeticao_dias.length) return erro("Marque pelo menos um dia da semana.");
      }
      if (rep === "mensal") {
        p.p_repeticao_dia_mes = +$("diaMes").value;
        if (!(p.p_repeticao_dia_mes >= 1 && p.p_repeticao_dia_mes <= 31)) return erro("O dia do mês vai de 1 a 31.");
      }
      p.p_agendado_para = primeiraOcorrencia(rep, p.p_repeticao_dias, p.p_repeticao_dia_mes, $("horaRep").value || "09:00", $("inicioRep").value);
      const fim = val("fim");
      if (fim === "data") {
        if (!$("fimData").value) return erro("Escolha até que dia repete.");
        p.p_repeticao_ate = fimDoDia(new Date($("fimData").value + "T00:00"));
      } else if (fim !== "sempre") {
        const base = p.p_agendado_para ? new Date(p.p_agendado_para) : new Date();
        p.p_repeticao_ate = fimDoDia(new Date(base.getFullYear(), base.getMonth(), base.getDate() + +fim - 1));
      }
      if (p.p_repeticao_ate && p.p_agendado_para && new Date(p.p_repeticao_ate) < new Date(p.p_agendado_para)) return erro("A data final vem antes da primeira vez.");
    }
    enviar(p);
  };

  async function enviar(p) {
    $("bEnviar").disabled = true; $("bEnviar").textContent = "Enviando…";
    const { data, error } = await sb.rpc("abrir_chamado", p);
    $("bEnviar").disabled = false; $("bEnviar").textContent = "Abrir chamado";
    if (error) return erro(error.message);

    if (data.conflito) {
      const sug = data.sugestao ? new Date(data.sugestao) : null;
      $("nMsg").innerHTML = `
        <div class="conflict" role="alertdialog" aria-labelledby="cfT">
          <b id="cfT">${data.motivo === "sem_expediente" ? `Dia sem expediente: ${esc(data.descricao || "")}` : data.motivo === "fora_expediente" ? "Horário fora do expediente" : "Horário escolhido ocupado"}</b>
          ${data.motivo === "fora_expediente" && data.descricao ? `<p style="margin:4px 0 0">${esc(data.descricao)}</p>` : ""}
          <p>Deseja escolher outro horário${sug ? ` ou inserir no horário vago mais próximo (<span class="num">${esc(CH.fmtCurto(sug))}</span>)` : ""}?</p>
          <div class="cf-acts">
            <button type="button" class="btn emph" id="cfOutro">Escolher outro horário</button>
            ${sug ? `<button type="button" class="btn quiet" id="cfProximo">Inserir no horário vago mais próximo</button>` : ""}
          </div>
        </div>`;
      $("cfOutro").focus();
      $("cfOutro").onclick = () => {
        $("nMsg").innerHTML = "";
        const campo = quando === "repetir" ? $("horaRep") : $("dataHora");
        campo.scrollIntoView({ behavior: "smooth", block: "center" });
        campo.classList.add("pulse"); setTimeout(() => campo.classList.remove("pulse"), 1600);
        setTimeout(() => { campo.focus(); try { campo.showPicker?.(); } catch {} }, 350);
      };
      if ($("cfProximo")) $("cfProximo").onclick = () => enviar({ ...p, p_ao_conflito: "proximo" });
      return;
    }

    // envia os anexos escolhidos para o chamado recém-criado
    let anexosTxt = "";
    if (S.novosAnexos.length) {
      const r = await enviarAnexosNovos(data.id, (i, n) => { $("bEnviar").disabled = true; $("bEnviar").textContent = `Enviando anexo ${i} de ${n}…`; });
      anexosTxt = r.enviados ? ` ${r.enviados} anexo${r.enviados > 1 ? "s" : ""} enviado${r.enviados > 1 ? "s" : ""}.` : "";
      if (r.erros.length) anexosTxt += ` Não foi possível enviar: ${r.erros.join("; ")}. Você pode anexar de novo em “Meus chamados”.`;
    }
    const quandoTxt = data.agendado_para
      ? (data.modo === "fila" || data.modo === "proximo" ? "Encaixado no horário livre mais próximo: " : "Marcado para ") + CH.fmt(data.agendado_para) + "."
      : "Sem horário livre nos próximos 60 dias; ficou na fila.";
    const extra = data.modo === "tomou"
      ? ` Como este chamado é mais urgente, ficou com o horário escolhido${S.me.papel === "admin" ? ` e ${data.realocados} chamado${data.realocados > 1 ? "s foram remanejados" : " foi remanejado"} para o próximo horário livre` : ""}.`
      : "";
    $("view").innerHTML = `
      <div class="page-h"><div><h1>Chamado aberto</h1></div></div>
      <div class="done-card">
        <div class="proto num">#${data.id}</div>
        <h2>Registrado às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} de ${new Date().toLocaleDateString("pt-BR")}</h2>
        <p>${quandoTxt}${extra}${esc(anexosTxt)}${p.p_repeticao !== "nenhuma" ? " Repete " + CH.repeticaoTexto({ repeticao: p.p_repeticao, repeticao_dias: p.p_repeticao_dias, repeticao_dia_mes: p.p_repeticao_dia_mes, repeticao_ate: p.p_repeticao_ate }).toLowerCase() + "." : ""}</p>
        <div class="acts"><button class="btn" id="bOutro">Abrir outro chamado</button>
        ${S.me.papel === "admin" ? `<button class="btn quiet" id="bVer">Ver na agenda</button>` : `<button class="btn quiet" id="bVer">Ver meus chamados</button>`}</div>
      </div>`;
    $("bOutro").onclick = () => ir("novo");
    if ($("bVer")) $("bVer").onclick = () => { if (!ehAdmin()) return ir("meus"); if (data.agendado_para) AG.ref = new Date(data.agendado_para); ir("agenda"); };
  }
}
function fimDoDia(d) { const x = new Date(d); x.setHours(23, 59, 59, 0); return x.toISOString(); }
function primeiraOcorrencia(rep, dias, diaMes, hora, inicio) {
  const [h, m] = hora.split(":").map(Number);
  const agora = new Date();
  const base = inicio ? new Date(inicio + "T00:00") : new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  for (let i = 0; i < 400; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, h, m);
    if (d <= agora) continue;
    const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (rep === "diaria" || (rep === "semanal" && dias.includes(d.getDay())) || (rep === "mensal" && d.getDate() === Math.min(diaMes, ultimo))) return d.toISOString();
  }
  return null;
}

/* ================= linhas ================= */
function linha(c, mostrarQuem = true) {
  const t = CH.tipo[c.tipo], i = CH.importancia[c.importancia];
  const cls = [atrasado(c) ? "late" : "", ativo(c) ? "" : "closed"].join(" ");
  const titulo = c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c);
  const quando = c.status === "em_andamento"
    ? `<b style="color:${CH.status.em_andamento.cor}">▶ ${duracao(tempoGasto(c))} trabalhado</b>`
    : c.status === "pausado"
    ? `<b style="color:${CH.status.pausado.cor}">⏸ ${duracao(tempoGasto(c))} trabalhado</b>${c.agendado_para ? `<small>volta ${CH.fmtCurto(c.agendado_para)}</small>` : ""}`
    : c.status === "concluido" && tempoGasto(c)
    ? `<b>Levou ${duracao(tempoGasto(c))}</b>`
    : c.agendado_para
    ? `<b title="${atrasado(c) ? "Atrasado" : ""}">${atrasado(c) ? "⚠ " : ""}${CH.fmtCurto(c.agendado_para)}</b>`
    : `<b>Na fila</b>`;
  const statusPill = (c.compromisso ? `<span class="pill" style="--c:#15181e">📌 Compromisso</span>` : "")
    + (c.status !== "aberto" ? `<span class="pill" style="--c:${CH.status[c.status].cor}">${CH.status[c.status].nome}</span>` : "") + pillPrazo(c);
  const rep = c.repeticao !== "nenhuma" ? `<span class="pill" style="--c:#0f9488" title="${esc(CH.repeticaoTexto(c))}">🔁 ${esc(CH.repeticaoTexto(c))}</span>` : "";
  return `<button class="trow ${cls}" data-id="${c.id}">
    <span class="tag" style="--c:${t.cor}"><span aria-hidden="true">${t.icone}</span><span>${esc(tipoNome(c))}</span></span>
    <span class="body">
      <span class="title" style="display:block"><span class="id num">#${c.id}</span>${esc(titulo)}</span>
      <span class="by" style="display:block"><span class="mob-imp" style="vertical-align:-2px;margin-right:6px">${meter(c.importancia)}</span>${mostrarQuem ? esc(c.nome) + (c.cargo ? ", " + esc(c.cargo) : "") : "Aberto " + CH.fmtCurto(c.criado_em)}${statusPill}${rep}${c.avaliacao_nota ? `<span class="pill" style="--c:#c98a00" title="Avaliação de quem pediu">★ ${c.avaliacao_nota}</span>` : ""}${c.registrado_depois ? `<span class="pill tag-manual" title="Atividade lançada depois de feita">✎ Inserida depois</span>` : ""}</span>
    </span>
    <span class="imp">${meter(c.importancia)}${i.nome}</span>
    <span class="due num">${quando}<small>aberto ${CH.fmtCurto(c.criado_em)}</small></span>
  </button>`;
}

/* ================= painel (admin) ================= */
const hojeFim = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const VISOES = [
  ["fila", "Na fila", (c) => c.status === "aberto" && !c.agendado_para],
  ["hoje", "Para hoje", (c) => ativo(c) && c.agendado_para && new Date(c.agendado_para) <= hojeFim()],
  ["agendados", "Agendados", (c) => ativo(c) && c.agendado_para],
  ["andamento", "Em andamento ou pausado", (c) => c.status === "em_andamento" || c.status === "pausado"],
  ["urgentes", "Urgentes", (c) => ativo(c) && c.importancia === "urgente"],
  ["prazo", "Prazo estourado", (c) => ativo(c) && c.prazo_em && new Date(c.prazo_em) < new Date()],
  ["vencehoje", "Prazo vence hoje", (c) => ativo(c) && c.prazo_em && new Date(c.prazo_em) >= new Date() && new Date(c.prazo_em) <= hojeFim()],
  ["compromissos", "Compromissos", (c) => ativo(c) && c.compromisso],
  ["recorrentes", "Que se repetem", (c) => ativo(c) && c.repeticao !== "nenhuma"],
  "-",
  ["concluidos", "Concluídos", (c) => c.status === "concluido"],
  ["cancelados", "Cancelados", (c) => c.status === "cancelado"],
  ["todos", "Histórico completo", () => true],
];
async function viewPainel() {
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Painel</h1><p id="resumo">Carregando…</p></div>
    <div class="inline"><button class="btn quiet sm" id="bAtual">Atualizar</button><button class="btn sm" id="bExport">Compartilhar histórico</button></div></div>
  <div class="board">
    <nav class="views" id="views" aria-label="Visões"></nav>
    <div>
      <div class="filters">
        <input class="input search" type="search" id="busca" placeholder="Buscar por nome, observação ou número" value="${esc(S.busca)}" />
        <select class="input" id="fTipo"><option value="">Todos os tipos</option>${Object.entries(CH.tipo).map(([k, t]) => `<option value="${k}">${t.icone} ${t.nome}</option>`).join("")}</select>
        <select class="input" id="fImp"><option value="">Qualquer importância</option>${Object.entries(CH.importancia).map(([k, t]) => `<option value="${k}">${t.nome}</option>`).join("")}</select>
        <select class="input" id="fPessoa"><option value="">Qualquer pessoa</option>${[...new Set(S.chamados.map((c) => c.nome))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => `<option>${esc(n)}</option>`).join("")}</select>
        <select class="input" id="fPeriodo" aria-label="Aberto em">
          <option value="">Qualquer data</option><option value="hoje">Aberto hoje</option><option value="7">Últimos 7 dias</option>
          <option value="30">Últimos 30 dias</option><option value="mes">Este mês</option><option value="mespassado">Mês passado</option><option value="entre">Entre datas…</option>
        </select>
      </div>
      <div class="filters periodo ${S.fPeriodo === "entre" ? "" : "hidden"}" id="fEntre">
        <label class="inline" style="align-items:center;gap:6px;flex:0 1 auto"><span style="color:var(--muted);font-size:.9rem">De</span><input class="input" type="date" id="fDe" value="${S.fDe}" /></label>
        <label class="inline" style="align-items:center;gap:6px;flex:0 1 auto"><span style="color:var(--muted);font-size:.9rem">até</span><input class="input" type="date" id="fAte" value="${S.fAte}" /></label>
        <button class="btn quiet sm" id="fLimpar" type="button">Limpar filtros</button>
      </div>
      <div class="rows" id="lista"></div>
    </div>
  </div>`;
  $("fTipo").value = S.fTipo; $("fImp").value = S.fImp;
  $("busca").oninput = (e) => { S.busca = e.target.value; renderPainel(); };
  $("fTipo").onchange = (e) => { S.fTipo = e.target.value; renderPainel(); };
  $("fImp").onchange = (e) => { S.fImp = e.target.value; renderPainel(); };
  $("fPessoa").value = S.fPessoa; $("fPeriodo").value = S.fPeriodo;
  $("fPessoa").onchange = (e) => { S.fPessoa = e.target.value; renderPainel(); };
  $("fPeriodo").onchange = (e) => { S.fPeriodo = e.target.value; $("fEntre").classList.toggle("hidden", S.fPeriodo !== "entre"); renderPainel(); };
  $("fDe").onchange = (e) => { S.fDe = e.target.value; renderPainel(); };
  $("fAte").onchange = (e) => { S.fAte = e.target.value; renderPainel(); };
  $("fLimpar").onclick = () => { Object.assign(S, { busca: "", fTipo: "", fImp: "", fPessoa: "", fPeriodo: "", fDe: "", fAte: "" }); viewPainel(); };
  $("bAtual").onclick = carregarPainel;
  $("bExport").onclick = abrirExport;
  $("views").onclick = (e) => { const b = e.target.closest("button"); if (b) { S.filtro = b.dataset.k; renderPainel(); } };
  $("lista").onclick = (e) => { const r = e.target.closest(".trow"); if (r) abrirFicha(S.chamados.find((c) => c.id === +r.dataset.id), true); };
  await carregarPainel();
}
async function carregarPainel() {
  const { data, error } = await sb.from("chamados").select("*").order("criado_em", { ascending: false }).limit(3000);
  if (error) { $("lista").innerHTML = `<div class="empty">${esc(error.message)}</div>`; return; }
  if (podeVerAgenda()) await carregarJornada();
  S.chamados = data; reaplicarSobre(); await carregarSugestoes();
  if (podeVerAgenda()) {
    const { data: ss } = await sb.from("chamado_sessoes").select("*").gte("inicio", new Date(Date.now() - 70 * 864e5).toISOString()).order("inicio").limit(5000);
    S.sessoes = ss || [];
    await carregarFeriados();
  } if (S.view === "agenda") renderAgenda(); else renderPainel();
  // veio do toque na notificação: abre o chamado
  if (ABRIR_ID) {
    const c = S.chamados.find((x) => x.id === ABRIR_ID);
    ABRIR_ID = null; history.replaceState(null, "", location.pathname);
    if (c) abrirFicha(c, ehAdmin());
  }
}
setInterval(() => { if ((S.view === "painel" || S.view === "agenda") && !document.querySelector(".sheet") && !window.__arrastando && !S.sobre) carregarPainel(); }, 60000);

const peso = { urgente: 0, alta: 1, media: 2, baixa: 3 };
function renderPainel() {
  if (S.view !== "painel" || !$("views")) return;
  const C = S.chamados;
  const abertos = C.filter(ativo).length, atrasados = C.filter(atrasado).length;
  $("resumo").textContent = `${abertos} em aberto${atrasados ? `, ${atrasados} atrasado${atrasados > 1 ? "s" : ""}` : ""}.`;
  $("views").innerHTML = VISOES.map((v) => {
    if (v === "-") return "<hr>";
    const [k, n, f] = v, qtd = C.filter(f).length;
    const hot = (k === "urgentes" || k === "hoje") && qtd > 0;
    return `<button data-k="${k}" aria-current="${k === S.filtro}"><span>${n}</span><span class="count ${hot ? "hot" : ""}">${qtd}</span></button>`;
  }).join("");
  const f = VISOES.find((v) => v[0] === S.filtro)[2];
  const q = S.busca.toLowerCase().trim();
  const [p0, p1] = intervaloPeriodo();
  const l = C.filter(f).filter((c) => !S.fTipo || c.tipo === S.fTipo).filter((c) => !S.fImp || c.importancia === S.fImp)
    .filter((c) => !S.fPessoa || c.nome === S.fPessoa).filter((c) => (!p0 || new Date(c.criado_em) >= p0) && (!p1 || new Date(c.criado_em) < p1))
    .filter((c) => !q || `#${c.id} ${c.nome} ${c.cargo || ""} ${c.observacoes || ""} ${c.tipo_outro || ""}`.toLowerCase().includes(q))
    .sort((a, b) => {
      if (ativo(a) !== ativo(b)) return ativo(a) ? -1 : 1;
      if (!ativo(a)) return new Date(b.atualizado_em) - new Date(a.atualizado_em);
      if (atrasado(a) !== atrasado(b)) return atrasado(a) ? -1 : 1;
      if (["agendados", "hoje", "recorrentes"].includes(S.filtro)) return new Date(a.agendado_para) - new Date(b.agendado_para);
      return peso[a.importancia] - peso[b.importancia] || new Date(a.criado_em) - new Date(b.criado_em);
    });
  $("lista").innerHTML = l.length ? l.map((c) => linha(c)).join("")
    : `<div class="empty"><b>${q || S.fTipo || S.fImp ? "Nada com esses filtros" : "Nada aqui"}</b>${q || S.fTipo || S.fImp ? "Limpe a busca ou os filtros para ver mais." : "Quando alguém abrir um chamado, ele aparece nesta lista."}</div>`;
}

/* ================= compartilhar histórico (admin) ================= */
function carregarScript(src) {
  return new Promise((ok, falha) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => falha(new Error("Não carregou " + src));
    document.head.appendChild(s);
  });
}
function abrirExport() {
  $("sheetRoot").innerHTML = `
  <div class="scrim" id="scrim"></div>
  <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="exTitle">
    <div class="sheet-head"><div class="band" style="--c:var(--ink)"><small>Só você gera este arquivo</small><h2 id="exTitle">Compartilhar histórico</h2></div>
      <button class="x" id="shX" aria-label="Fechar">✕</button></div>
    <form class="sheet-body" id="fEx">
      <div class="sec" style="margin-top:0"><b>Período</b><div class="rep-pick">
        <label><input type="radio" name="per" value="7" checked><span>Última semana</span></label>
        <label><input type="radio" name="per" value="30"><span>Últimos 30 dias</span></label>
        <label><input type="radio" name="per" value="60"><span>Últimos 60 dias</span></label></div></div>
      <div class="sec"><b>Formato</b><div class="rep-pick">
        <label><input type="radio" name="fmt" value="pdf" checked><span>PDF</span></label>
        <label><input type="radio" name="fmt" value="xlsx"><span>Excel</span></label></div></div>
      <p style="color:var(--muted);font-size:.92rem;margin:20px 0">Entram os chamados abertos ou movimentados no período, com quem pediu, tipo, importância, status, horários de início e fim e tempo gasto. No Excel vai também uma aba com cada atividade registrada.</p>
      <button class="btn full" id="bGerar">Gerar arquivo</button>
      <div id="exMsg" role="alert"></div>
    </form>
  </aside>`;
  $("scrim").onclick = fecharFicha; $("shX").onclick = fecharFicha;
  $("fEx").onsubmit = async (e) => {
    e.preventDefault();
    const dias = +document.querySelector('#fEx input[name="per"]:checked').value;
    const fmt = document.querySelector('#fEx input[name="fmt"]:checked').value;
    $("bGerar").disabled = true; $("bGerar").textContent = "Gerando…"; $("exMsg").innerHTML = "";
    try { await gerarHistorico(dias, fmt); }
    catch (err) { $("exMsg").innerHTML = `<div class="alert err">${esc(err.message || err)}</div>`; }
    finally { $("bGerar").disabled = false; $("bGerar").textContent = "Gerar arquivo"; }
  };
}

async function gerarHistorico(dias, fmt) {
  const ate = new Date(), desde = new Date(ate.getTime() - dias * 864e5);
  const iso = desde.toISOString();
  const [{ data: ch, error: e1 }, { data: ev, error: e2 }] = await Promise.all([
    sb.from("chamados").select("*").or(`criado_em.gte.${iso},atualizado_em.gte.${iso}`).order("criado_em"),
    sb.from("chamado_eventos").select("*").gte("criado_em", iso).order("criado_em"),
  ]);
  if (e1 || e2) throw new Error((e1 || e2).message);
  if (!ch.length) throw new Error("Nenhum chamado nesse período.");

  const dia = (d) => d.toLocaleDateString("pt-BR");
  const periodo = `${dia(desde)} a ${dia(ate)}`;
  const tempo = (c) => (tempoGasto(c) ? duracao(tempoGasto(c)) : "");
  const linhas = ch.map((c) => ({
    "Nº": c.id, "Aberto em": CH.fmt(c.criado_em), "Pedido por": c.nome, "Cargo": c.cargo || "",
    "Tipo": tipoNome(c), "Importância": CH.importancia[c.importancia].nome, "Status": CH.status[c.status].nome,
    "Agendado para": c.agendado_para ? CH.fmt(c.agendado_para) : "Fila", "Repete": CH.repeticaoTexto(c),
    "Iniciado em": c.iniciado_em ? CH.fmt(c.iniciado_em) : "", "Finalizado em": c.concluido_em ? CH.fmt(c.concluido_em) : "",
    "Tempo gasto": tempo(c), "Observações": c.observacoes || "", "Anotação": c.nota_admin || "",
    "Prazo": c.prazo_em ? CH.fmt(c.prazo_em) : "", "No prazo": textoNoPrazo(c), "Compromisso": c.compromisso ? "Sim" : "",
    "Devolutiva": c.devolutiva || "", "Registro": c.registrado_depois ? "Inserida depois (editado manualmente)" : "", "Avaliação": c.avaliacao_nota ? `${c.avaliacao_nota}/5` : "", "Comentário da avaliação": c.avaliacao_comentario || "",
  }));
  const concl = ch.filter((c) => c.status === "concluido").length;
  const resumo = `${ch.length} chamados, ${concl} concluídos, ${ch.filter(ativo).length} em aberto`;
  const nomeArq = `historico-chamados-${dias}dias-${ate.toISOString().slice(0, 10)}`;
  let blob, nome;

  if (fmt === "xlsx") {
    await carregarScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhas);
    ws["!cols"] = [6, 17, 20, 16, 14, 11, 13, 17, 18, 17, 17, 12, 50, 40].map((w) => ({ wch: w }));
    ws["!autofilter"] = { ref: ws["!ref"] };
    XLSX.utils.book_append_sheet(wb, ws, "Chamados");
    const nomesEv = { iniciado: "Iniciado", finalizado: "Finalizado", aberto: "Aberto", status: "Status", agenda: "Agenda", importancia: "Importância", nota: "Anotação", recorrencia: "Repetição", sugestao: "Sugestão", pausado: "Pausado", cancelado: "Cancelamento", devolutiva: "Devolutiva", avaliacao: "Avaliação", manual: "✎ Editado manualmente", anexo: "Anexo" };
    const ws2 = XLSX.utils.json_to_sheet(ev.map((e) => ({ "Data e hora": CH.fmt(e.criado_em), "Chamado": e.chamado_id, "Atividade": nomesEv[e.acao] || e.acao, "Detalhe": e.detalhe || "", "Por": e.feito_por || "" })));
    ws2["!cols"] = [17, 9, 13, 50, 20].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws2, "Atividades");
    const { data: ses } = await sb.from("chamado_sessoes").select("*").gte("inicio", iso).order("inicio");
    const wsR = XLSX.utils.json_to_sheet((ses || []).map((s) => {
      const c = ch.find((x) => x.id === s.chamado_id) || S.chamados.find((x) => x.id === s.chamado_id) || {};
      return { "Chamado": s.chamado_id, "Tarefa": c.observacoes ? c.observacoes.split("\n")[0] : (c.tipo ? tipoNome(c) : ""), "Pedido por": c.nome || "",
        "Início real": CH.fmt(s.inicio), "Fim real": s.fim ? CH.fmt(s.fim) : "Em andamento", "Duração": duracao((s.fim ? new Date(s.fim) : new Date()) - new Date(s.inicio)) };
    }));
    wsR["!cols"] = [9, 40, 20, 17, 17, 12].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, wsR, "Tempo real");
    const ws3 = XLSX.utils.aoa_to_sheet([["Histórico de chamados"], ["Período", periodo], ["Resumo", resumo], ["Gerado em", CH.fmt(ate)], ["Gerado por", S.me.nome]]);
    ws3["!cols"] = [{ wch: 14 }, { wch: 50 }];
    XLSX.utils.book_append_sheet(wb, ws3, "Resumo");
    const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    nome = nomeArq + ".xlsx";
  } else {
    await carregarScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await carregarScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
    const doc = new jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(21, 24, 30);
    doc.text("Histórico de chamados", 14, 16);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(100, 109, 122);
    doc.text(`${periodo}   |   ${resumo}   |   gerado em ${CH.fmt(ate)} por ${S.me.nome}`, 14, 23);
    const cols = ["Nº", "Aberto em", "Pedido por", "Tipo", "Importância", "Status", "Agendado", "Iniciado", "Finalizado", "Tempo", "Observações"];
    doc.autoTable({
      startY: 28, head: [cols],
      body: ch.map((c) => [c.id, CH.fmt(c.criado_em), c.nome + (c.cargo ? "\n" + c.cargo : ""), tipoNome(c), CH.importancia[c.importancia].nome, CH.status[c.status].nome,
        c.agendado_para ? CH.fmt(c.agendado_para) : "Fila", c.iniciado_em ? CH.fmt(c.iniciado_em) : "", c.concluido_em ? CH.fmt(c.concluido_em) : "", tempo(c),
        (c.observacoes || "").slice(0, 300) + (c.nota_admin ? "\nAnotação: " + c.nota_admin.slice(0, 200) : "") + (c.registrado_depois ? "\n[Inserida depois]" : "") + (c.avaliacao_nota ? `\nAvaliação: ${c.avaliacao_nota}/5${c.avaliacao_comentario ? " " + c.avaliacao_comentario.slice(0, 150) : ""}` : "")]),
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: 1.8, valign: "middle", textColor: [21, 24, 30], lineColor: [217, 221, 227], lineWidth: 0.1 },
      headStyles: { fillColor: [21, 24, 30], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [246, 247, 248] },
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 25 }, 2: { cellWidth: 28 }, 3: { cellWidth: 20 }, 4: { cellWidth: 21 }, 5: { cellWidth: 21 }, 6: { cellWidth: 25 }, 7: { cellWidth: 25 }, 8: { cellWidth: 25 }, 9: { cellWidth: 16 } },
      didParseCell: (d) => {
        if (d.section !== "body") return;
        const c = ch[d.row.index];
        if (d.column.index === 3) { d.cell.styles.fillColor = rgb(CH.tipo[c.tipo].cor); d.cell.styles.textColor = 255; d.cell.styles.fontStyle = "bold"; }
        if (d.column.index === 4) { d.cell.styles.fillColor = rgb(CH.importancia[c.importancia].cor); d.cell.styles.textColor = 255; d.cell.styles.fontStyle = "bold"; }
        if (d.column.index === 5) { d.cell.styles.textColor = rgb(CH.status[c.status].cor); d.cell.styles.fontStyle = "bold"; }
      },
      didDrawPage: (d) => { doc.setFontSize(8); doc.setTextColor(150); doc.text(`Página ${doc.internal.getNumberOfPages()}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: "right" }); },
    });
    blob = doc.output("blob"); nome = nomeArq + ".pdf";
  }

  const arquivo = new File([blob], nome, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [arquivo] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [arquivo], title: "Histórico de chamados", text: `Histórico de chamados, ${periodo}` }); $("exMsg").innerHTML = `<div class="alert ok">Arquivo compartilhado.</div>`; return; }
    catch (err) { if (err.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  $("exMsg").innerHTML = `<div class="alert ok">Baixado: ${esc(nome)}. Agora é só enviar por WhatsApp ou e-mail.</div>`;
}

/* ================= ficha do chamado ================= */
function fecharFicha() { $("sheetRoot").innerHTML = ""; }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharFicha(); });

async function abrirFicha(c, admin) {
  if (!c) return;
  const t = CH.tipo[c.tipo];
  const segBtns = (obj, atual, campo, extra = () => "") => Object.entries(obj).map(([k, o]) =>
    `<button style="--c:${o.cor}" aria-pressed="${k === atual}" data-campo="${campo}" data-val="${k}">${extra(k)}${o.nome}</button>`).join("");
  $("sheetRoot").innerHTML = `
  <div class="scrim" id="scrim"></div>
  <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="shTitle">
    <div class="sheet-head"><div class="band" style="--c:${t.cor}">
      <small class="num">#${c.id}, ${t.icone} ${esc(tipoNome(c))}</small>
      <h2 id="shTitle">${esc(c.observacoes ? c.observacoes.split("\n")[0].slice(0, 90) : tipoNome(c))}</h2>
    </div><button class="x" id="shX" aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      ${admin ? relogio(c) : ""}
      <dl class="facts">
        <dt>Pedido por</dt><dd>${esc(c.nome)}${c.cargo ? `, ${esc(c.cargo)}` : ""}</dd>
        <dt>Aberto em</dt><dd class="num">${CH.fmt(c.criado_em)}</dd>
        <dt>Importância</dt><dd style="display:flex;gap:8px;align-items:center">${meter(c.importancia)}${CH.importancia[c.importancia].nome}</dd>
        <dt>Status</dt><dd>${CH.status[c.status].nome}</dd>
        <dt>Quando</dt><dd class="num">${c.agendado_para ? CH.fmt(c.agendado_para) : "Na fila"}</dd>
        ${c.repeticao !== "nenhuma" ? `<dt>Repete</dt><dd>${esc(CH.repeticaoTexto(c))}</dd>` : ""}
        ${c.prazo_em ? `<dt>Prazo</dt><dd class="num">${CH.fmt(c.prazo_em)} ${pillPrazo(c, true)}</dd>` : ""}
        ${c.registrado_depois ? `<dt>Registro</dt><dd><span class="pill tag-manual" style="margin:0">✎ Editado manualmente</span><br><small style="color:var(--muted)">Atividade lançada depois, em ${CH.fmt(c.criado_em)}</small></dd>` : ""}
        ${c.devolutiva ? `<dt>Devolutiva</dt><dd>${esc(c.devolutiva)}</dd>` : ""}
        ${c.avaliacao_nota ? `<dt>Avaliação</dt><dd><span class="stars-ro" aria-label="${c.avaliacao_nota} de 5">${CH.estrelas(c.avaliacao_nota)}</span>${c.avaliacao_comentario ? `<br>“${esc(c.avaliacao_comentario)}”` : ""}</dd>` : ""}
        ${c.status === "cancelado" && c.cancelado_motivo ? `<dt>Cancelado</dt><dd>${{ ja_resolvido: "Já resolvido", obsoleto: "Obsoleto", outro: "Outro" }[c.cancelado_motivo]}${c.cancelado_detalhe ? ": " + esc(c.cancelado_detalhe) : ""}<br><small style="color:var(--muted)">por ${esc(c.cancelado_por || "")} em ${CH.fmt(c.cancelado_em)}</small></dd>` : ""}
        ${c.iniciado_em ? `<dt>Iniciado em</dt><dd class="num">${CH.fmt(c.iniciado_em)}</dd>` : ""}
        ${c.concluido_em ? `<dt>Finalizado em</dt><dd class="num">${CH.fmt(c.concluido_em)}</dd>` : ""}
        ${tempoGasto(c) ? `<dt>Tempo trabalhado</dt><dd class="num">${duracao(tempoGasto(c))}</dd>` : ""}
        ${c.origem_id ? `<dt>Origem</dt><dd>Repetição do #${c.origem_id}</dd>` : ""}
      </dl>
      ${c.observacoes ? `<div class="note">${esc(c.observacoes)}</div>` : ""}
      ${!admin && c.nota_admin ? `<div class="sec"><b>Anotação do administrador</b><div class="note">${esc(c.nota_admin)}</div></div>` : ""}
      ${admin ? `
      <div class="sec"><b>Status</b><div class="seg">${segBtns(CH.status, c.status, "status")}</div>
        ${c.repeticao !== "nenhuma" && ativo(c) ? `<small style="color:var(--muted);display:block;margin-top:6px">Ao concluir, a próxima vez já é criada.</small>` : ""}</div>
      <div class="sec"><b>Importância</b><div class="seg">${segBtns(CH.importancia, c.importancia, "importancia", (k) => meter(k))}</div></div>
      <div class="sec"><b>Agenda</b><div class="inline">
        <input class="input" type="datetime-local" id="shAg" value="${localInput(c.agendado_para)}" aria-label="Dia e hora" />
        <button class="btn sm" id="shAgSalvar">Salvar data</button>
      </div><div class="inline" style="margin-top:8px;align-items:center">
        <span style="color:var(--muted);font-size:.9rem">Duração</span>
        <select class="input" id="shDur" style="flex:0 1 140px">${[15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480].concat([c.duracao_min || 30]).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b)
          .map((v) => `<option value="${v}" ${v === (c.duracao_min || 30) ? "selected" : ""}>${v < 60 ? v + " min" : Math.floor(v / 60) + "h" + (v % 60 ? String(v % 60).padStart(2, "0") : "")}</option>`).join("")}</select>
        ${c.agendado_para ? `<button class="btn quiet sm" id="shFila">Pôr na fila</button>` : ""}
        ${c.repeticao !== "nenhuma" ? `<button class="btn quiet sm" id="shParar">Parar de repetir</button>` : ""}
      </div></div>
      ${c.repeticao !== "nenhuma" ? `
      <div class="sec"><b>Por quanto tempo repete</b>
        <p style="margin:0 0 8px;color:var(--muted);font-size:.9rem">${c.repeticao_ate ? "Repete até " + new Date(c.repeticao_ate).toLocaleDateString("pt-BR") + "." : "Não tem data para parar."}</p>
        <div class="inline">
          <button class="btn quiet sm" data-fim="sempre">Não para</button>
          <button class="btn quiet sm" data-fim="7">7 dias</button>
          <button class="btn quiet sm" data-fim="30">30 dias</button>
          <input class="input" type="date" id="shFimData" value="${c.repeticao_ate ? localInput(c.repeticao_ate).slice(0, 10) : ""}" aria-label="Repetir até" style="flex:0 1 170px" />
          <button class="btn sm" id="shFimSalvar">Salvar data</button>
        </div>
        <small style="color:var(--muted);display:block;margin-top:6px">7 e 30 dias contam a partir de hoje.</small>
      </div>` : ""}
      <div class="sec"><b>Anotação</b>
        <textarea class="input" id="shNota" maxlength="4000" placeholder="Só você vê esta anotação">${esc(c.nota_admin || "")}</textarea>
        <div class="inline" style="margin-top:8px"><button class="btn sm" id="shNotaSalvar">Salvar anotação</button></div></div>` : ""}
      ${secaoSugestoes(c, admin)}
      <div class="sec"><b>Anexos</b><div id="anexosFicha"><small style="color:var(--muted)">Carregando…</small></div></div>
      <div class="sec"><b>Trabalho real</b><ul class="timeline" id="tlReal"><li><div>Carregando…</div></li></ul></div>
      <div class="sec"><b>Histórico</b><ul class="timeline" id="tl"><li>Carregando…</li></ul></div>
      ${admin ? `<div class="sec" style="margin-top:32px"><button class="btn danger sm" id="shApagar">Apagar chamado</button></div>` : ""}
    </div>
  </aside>`;
  $("scrim").onclick = fecharFicha; $("shX").onclick = fecharFicha; $("shX").focus();
  ligarSugestoes(c, admin);
  montarAnexos($("anexosFicha"), c.id, { podeAdicionar: admin, podeRemover: admin });

  if (admin) {
    if ($("bDesbloquear")) $("bDesbloquear").onclick = async () => {
      if (c.repeticao !== "nenhuma") { const esc2 = await perguntarSerie(c, "Remover o bloqueio"); if (esc2) salvar(c.id, { status: "cancelado", serie_encerrada: esc2 === "serie" }, esc2 === "serie" ? "Bloqueio e repetição removidos" : "Bloqueio removido só desta vez"); return; }
      if (confirm("Remover este bloqueio da agenda? O horário volta a ficar livre.")) salvar(c.id, { status: "cancelado" }, "Bloqueio removido");
    };
    if ($("bIniciar")) $("bIniciar").onclick = () => salvar(c.id, { status: "em_andamento" }, "Iniciado às " + hora(new Date()));
    if ($("bFinalizar")) $("bFinalizar").onclick = () => {
      const box = $("finBox"); if (!box) return;
      const outro = c.criado_por && c.criado_por !== S.me.id;
      box.classList.remove("hidden");
      box.innerHTML = `
        <label class="field" style="margin:0 0 10px"><span>${outro ? `Devolutiva para ${esc(c.nome)}` : "Anotação de conclusão"} <small>(opcional)</small></span>
          <textarea class="input" id="finTexto" maxlength="1000" style="min-height:80px" placeholder="${outro ? "Ex.: Boleto pago, comprovante enviado no seu e-mail." : "O que foi feito"}">${esc(c.devolutiva || "")}</textarea></label>
        ${outro ? `<small style="display:block;color:var(--muted);margin:-4px 0 10px">${esc(c.nome)} vê esta mensagem em “Meus chamados” e recebe um aviso, se tiver ativado.</small>` : ""}
        <div class="inline"><button class="btn stop" id="finOk">${outro ? "Finalizar e avisar" : "Finalizar"}</button><button class="btn quiet" id="finVoltar">Voltar</button></div>`;
      $("finTexto").focus();
      $("finVoltar").onclick = () => { box.classList.add("hidden"); box.innerHTML = ""; };
      $("finOk").onclick = () => salvar(c.id, { status: "concluido", devolutiva: $("finTexto").value.trim() || null }, "Finalizado às " + hora(new Date()));
    };
    if ($("bPausar")) $("bPausar").onclick = () => salvar(c.id, { status: "pausado" }, "Pausado às " + hora(new Date()));
    if ($("bRetomar")) $("bRetomar").onclick = () => salvar(c.id, { status: "em_andamento" }, "Retomado às " + hora(new Date()));
    if ($("bReabrir")) $("bReabrir").onclick = () => salvar(c.id, { status: "aberto" }, "Reaberto");
    clearInterval(S.tick);
    if (c.status === "em_andamento" && c.iniciado_em)
      S.tick = setInterval(() => { const el = $("clkDur"); if (!el) return clearInterval(S.tick); el.textContent = duracao(tempoGasto(c)); }, 15000);
    document.querySelector(".sheet").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-campo]"); if (!b) return;
      if (b.dataset.campo === "status" && b.dataset.val === "cancelado" && c.repeticao !== "nenhuma" && c.status !== "cancelado") {
        perguntarSerie(c, "Cancelar").then((r) => r && salvar(c.id, { status: "cancelado", serie_encerrada: r === "serie" }, r === "serie" ? "Cancelado e repetição encerrada" : "Cancelado só desta vez"));
        return;
      }
      salvar(c.id, { [b.dataset.campo]: b.dataset.val }, "Alteração salva");
    });
    $("shAgSalvar").onclick = () => salvar(c.id, { agendado_para: $("shAg").value ? new Date($("shAg").value).toISOString() : null, auto_agendado: false }, "Data salva");
    $("shDur").onchange = () => salvar(c.id, { duracao_min: +$("shDur").value }, "Duração salva");
    if ($("shFila")) $("shFila").onclick = () => salvar(c.id, { agendado_para: null, auto_agendado: false }, "Voltou para a fila");
    document.querySelectorAll("[data-fim]").forEach((b) => (b.onclick = () => {
      const v = b.dataset.fim, h = new Date();
      const ate = v === "sempre" ? null : fimDoDia(new Date(h.getFullYear(), h.getMonth(), h.getDate() + +v - 1));
      salvar(c.id, { repeticao_ate: ate }, ate ? "Repete até " + new Date(ate).toLocaleDateString("pt-BR") : "Repete sem data para parar");
    }));
    if ($("shFimSalvar")) $("shFimSalvar").onclick = () => {
      if (!$("shFimData").value) return toast("Escolha a data final");
      const ate = fimDoDia(new Date($("shFimData").value + "T00:00"));
      salvar(c.id, { repeticao_ate: ate }, "Repete até " + new Date(ate).toLocaleDateString("pt-BR"));
    };
    if ($("shParar")) $("shParar").onclick = () => confirm("Parar de repetir este chamado? Ele continua aberto, só não gera o próximo.") && salvar(c.id, { repeticao: "nenhuma" }, "Não repete mais");
    $("shNotaSalvar").onclick = () => salvar(c.id, { nota_admin: $("shNota").value.trim() || null }, "Anotação salva");
    $("shApagar").onclick = async () => {
      if (!confirm(`Apagar o chamado #${c.id} e todo o histórico dele? Isso não pode ser desfeito.`)) return;
      const { error } = await sb.from("chamados").delete().eq("id", c.id);
      if (error) return toast("Não apagou: " + error.message);
      fecharFicha(); toast(`Chamado #${c.id} apagado`); carregarPainel();
    };
  }

  const [{ data: ev }, { data: ses }] = await Promise.all([
    sb.from("chamado_eventos").select("*").eq("chamado_id", c.id).order("criado_em"),
    sb.from("chamado_sessoes").select("*").eq("chamado_id", c.id).order("inicio"),
  ]);
  if ($("tlReal")) $("tlReal").innerHTML = (ses || []).map((s) => {
    const a = new Date(s.inicio), b = s.fim ? new Date(s.fim) : null;
    const mesmo = b && a.toDateString() === b.toDateString();
    return `<li style="--c:${CH.tipo[c.tipo].cor}" data-sess="${s.id}" data-ini="${s.inicio}" data-fim="${s.fim || ""}"><div><b class="num">${CH.fmt(a)} – ${b ? (mesmo ? hora(b) : CH.fmt(b)) : "agora"}</b>
      ${s.manual ? '<span class="pill tag-manual" style="margin-left:6px">✎ manual</span>' : ""}
      <small class="num">${duracao((b || new Date()) - a)}${b ? "" : ", em andamento"}</small>
      ${admin ? `<button type="button" class="link sess-aj" style="font-size:.84rem">${b ? "Ajustar horário" : "Ajustar / encerrar"}</button><div class="sess-form hidden"></div>` : ""}</div></li>`;
  }).join("") || "<li><div>Ainda não foi iniciado.</div></li>";
  if (admin && $("tlReal")) ligarAjusteSessao(c);
  const cores = { iniciado: "#7a3fe0", finalizado: "#1f9d55", aberto: "#2563eb", status: "#7a3fe0", agenda: "#0b87b0", importancia: "#ea6a0c", nota: "#566170", recorrencia: "#0f9488", sugestao: "#e0a100", pausado: "#c98a00", cancelado: "#d92d20", devolutiva: "#1f9d55", avaliacao: "#c98a00", manual: "#566170", anexo: "#2563eb" };
  const nomes = { iniciado: "Iniciado", finalizado: "Finalizado", aberto: "Aberto", status: "Status", agenda: "Agenda", importancia: "Importância", nota: "Anotação", recorrencia: "Repetição",
    sugestao: "Sugestão", pausado: "Pausado", cancelado: "Cancelamento", devolutiva: "Devolutiva", avaliacao: "Avaliação", anexo: "Anexo",
    manual: '<span class="pill tag-manual" style="margin:0 2px 0 0">✎ Editado manualmente</span>' };
  const traduzDet = (s) => String(s || "").replace(/em_andamento/g, "em andamento").replace(/concluido/g, "concluído").replace(/\bmedia\b/g, "média");
  if ($("tl")) $("tl").innerHTML = (ev || []).map((e) =>
    `<li style="--c:${cores[e.acao] || "#15181e"}"><div><b>${nomes[e.acao] || esc(e.acao)}:</b> ${esc(traduzDet(e.detalhe))}<small class="num">${CH.fmt(e.criado_em)}, por ${esc(e.feito_por || "sistema")}</small></div></li>`).join("") || "<li><div>Sem registros.</div></li>";
}
function relogio(c) {
  if (c.status === "cancelado") return "";
  if (c.compromisso) return `
    <div class="clock compromisso-box">
      <div><b>📌 Compromisso</b><small>Este horário fica bloqueado: o encaixe automático e o “Organizar” desviam dele.${c.status === "concluido" ? " Já passou." : ""}</small></div>
      ${ativo(c) ? '<button class="btn quiet sm" id="bDesbloquear">Remover bloqueio</button>' : ""}
    </div>`;
  if (c.status === "aberto") return `
    <div class="clock">
      <div><b>Ainda não iniciado</b><small>Ao clicar, o horário de início fica registrado.</small></div>
      <button class="btn go" id="bIniciar">▶ Iniciar</button>
    </div>`;
  if (c.status === "em_andamento") return `
    <div class="clock running">
      <div><small>${c.trabalhado_min ? "Retomado" : "Iniciado"} às <span class="num">${c.iniciado_em ? hora(c.iniciado_em) : "—"}</span>, tempo trabalhado</small>
        <b class="num" id="clkDur">${duracao(tempoGasto(c))}</b></div>
      <div class="clock-acts"><button class="btn quiet" id="bPausar">⏸ Pausar</button><button class="btn stop" id="bFinalizar">■ Finalizar</button></div>
    </div><div class="fin-box hidden" id="finBox"></div>`;
  if (c.status === "pausado") return `
    <div class="clock paused">
      <div><small>Pausado${c.agendado_para ? `, continua ${CH.fmtCurto(c.agendado_para)}` : ""}. Tempo trabalhado</small>
        <b class="num">${duracao(tempoGasto(c))}</b></div>
      <div class="clock-acts"><button class="btn go" id="bRetomar">▶ Retomar</button><button class="btn quiet" id="bFinalizar">■ Finalizar</button></div>
    </div><div class="fin-box hidden" id="finBox"></div>`;
  return `
    <div class="clock done">
      <div><small>${c.iniciado_em ? `Iniciado às <span class="num">${hora(c.iniciado_em)}</span>, finalizado às` : "Finalizado às"} <span class="num">${hora(c.concluido_em)}</span></small>
        <b class="num">${tempoGasto(c) ? "Levou " + duracao(tempoGasto(c)) : "Concluído"}</b></div>
      <button class="btn quiet sm" id="bReabrir">Reabrir</button>
    </div>`;
}
async function salvar(id, campos, msg) {
  const { error } = await sb.from("chamados").update(campos).eq("id", id);
  if (error) return toast("Não salvou: " + error.message);
  toast(msg);
  await carregarPainel();
  abrirFicha(S.chamados.find((c) => c.id === id), true);
}

/* ================= pessoas (admin) ================= */
async function viewPessoas() {
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Pessoas</h1><p>Quem pode abrir chamados. Nome e cargo aparecem em cada pedido.</p></div></div>
  <div class="people">
    <form class="panel" id="fPessoa" novalidate>
      <h2>Cadastrar pessoa</h2>
      <label class="field"><span>Nome</span><input class="input" id="pNome" maxlength="120" autocomplete="off" /></label>
      <label class="field"><span>Cargo <small>(Diretoria e Gerência também veem a agenda)</small></span><select class="input" id="pCargo">${CH.opcoesCargo("")}</select></label>
      <label class="field"><span>E-mail</span><input class="input" type="email" id="pEmail" autocomplete="off" /></label>
      <label class="field"><span>Senha inicial <small>(mínimo 8 caracteres)</small></span><input class="input" type="text" id="pSenha" autocomplete="new-password" /></label>
      <label class="field"><span>Acesso</span><select class="input" id="pPapel">
        <option value="solicitante">Só abre chamados (não vê a agenda)</option>
        <option value="admin">Administrador: vê e gerencia toda a agenda</option></select></label>
      <button class="btn full" id="bPessoa">Cadastrar</button>
      <div id="pMsg" role="alert"></div>
    </form>
    <div class="rows" id="plista"><div class="empty">Carregando…</div></div>
  </div>`;
  $("fPessoa").onsubmit = async (e) => {
    e.preventDefault(); $("pMsg").innerHTML = "";
    const body = { acao: "criar", nome: $("pNome").value.trim(), cargo: $("pCargo").value.trim(), email: $("pEmail").value.trim(), senha: $("pSenha").value, papel: $("pPapel").value };
    $("bPessoa").disabled = true;
    const { error } = await sb.functions.invoke("gerenciar-pessoas", { body });
    $("bPessoa").disabled = false;
    if (error) return ($("pMsg").innerHTML = `<div class="alert err">${esc(await erroFuncao(error))}</div>`);
    $("pMsg").innerHTML = `<div class="alert ok">${esc(body.nome)} já pode entrar com o e-mail e a senha cadastrados.</div>`;
    ["pNome", "pCargo", "pEmail", "pSenha"].forEach((id) => ($(id).value = ""));
    carregarPessoas();
  };
  carregarPessoas();
}
async function carregarPessoas() {
  const { data, error } = await sb.from("perfis").select("*").order("situacao").order("nome");
  if (error) return ($("plista").innerHTML = `<div class="empty">${esc(error.message)}</div>`);
  S.pessoas = data;
  const sit = { ativo: ["Ativo", "#1f9d55"], pendente: ["Aguardando liberação", "#e0a100"], bloqueado: ["Bloqueado", "#d92d20"] };
  $("plista").innerHTML = data.map((p) => {
    const eu = p.id === S.me.id;
    return `<div class="prow" data-id="${p.id}">
      <div class="avatar" style="${p.papel === "admin" ? "" : "background:var(--sunk);color:var(--ink);border:1px solid var(--line)"}">${esc(iniciais(p.nome))}</div>
      <div class="info"><b>${esc(p.nome)}${eu ? " (você)" : ""}</b>
        <small>${esc(p.cargo || "Sem cargo")}, ${esc(p.email || "")}</small>
        <div><span class="pill" style="--c:${sit[p.situacao][1]};margin:4px 0 0">${sit[p.situacao][0]}</span>${p.papel === "admin" ? `<span class="pill" style="--c:#15181e;margin:4px 0 0 6px">Administrador</span>` : ""}</div></div>
      <div class="acts">${eu ? "" : `
        ${p.situacao !== "ativo" ? `<button class="btn sm" data-a="ativar">Liberar</button>` : `<button class="btn quiet sm" data-a="bloquear">Bloquear</button>`}
        <button class="btn quiet sm" data-a="papel">${p.papel === "admin" ? "Tirar admin" : "Tornar admin"}</button>
        <button class="btn quiet sm" data-a="senha">Nova senha</button>`}
        <select class="input" data-a="cargo" aria-label="Cargo de ${esc(p.nome)}" style="width:auto;padding:6px 10px;font-size:.86rem">${CH.opcoesCargo(p.cargo)}</select></div>
    </div>`;
  }).join("") || `<div class="empty">Ninguém cadastrado.</div>`;
  $("plista").onchange = async (e) => {
    const sel = e.target.closest("select[data-a=cargo]"); if (!sel) return;
    const p = S.pessoas.find((x) => x.id === sel.closest(".prow").dataset.id);
    const { error } = await sb.from("perfis").update({ cargo: sel.value || null }).eq("id", p.id);
    if (error) return toast("Não salvou: " + error.message);
    toast(`${p.nome}: ${sel.value || "sem cargo"}${CH.cargosAgenda.includes(sel.value) ? ", agora vê a agenda" : ""}`); carregarPessoas();
  };
  $("plista").onclick = async (e) => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    if (b.tagName !== "BUTTON") return;
    const p = S.pessoas.find((x) => x.id === b.closest(".prow").dataset.id);
    let r;
    if (b.dataset.a === "ativar") r = await sb.from("perfis").update({ situacao: "ativo" }).eq("id", p.id);
    if (b.dataset.a === "bloquear") { if (!confirm(`Bloquear ${p.nome}? Essa pessoa não vai mais conseguir entrar nem abrir chamados.`)) return; r = await sb.from("perfis").update({ situacao: "bloqueado" }).eq("id", p.id); }
    if (b.dataset.a === "papel") r = await sb.from("perfis").update({ papel: p.papel === "admin" ? "solicitante" : "admin" }).eq("id", p.id);
    if (b.dataset.a === "senha") {
      const senha = prompt(`Nova senha para ${p.nome} (mínimo 8 caracteres):`); if (!senha) return;
      const { error } = await sb.functions.invoke("gerenciar-pessoas", { body: { acao: "senha", id: p.id, senha } });
      if (error) return toast(await erroFuncao(error));
      if (p.situacao === "pendente") await sb.from("perfis").update({ situacao: "ativo" }).eq("id", p.id);
      toast("Senha trocada"); return carregarPessoas();
    }
    if (r?.error) return toast("Não salvou: " + r.error.message);
    toast("Salvo"); carregarPessoas();
  };
}

/* ================= início ================= */
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && S.me) location.reload(); });
/* ================= senha ================= */
const senhaForte = (p) => p.length >= 8;
function viewConta() {
  const me = S.me;
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Minha conta</h1><p>Seus dados aparecem em cada chamado que você abre.</p></div></div>
  <div class="people" style="grid-template-columns:minmax(0,420px) minmax(0,420px)">
    <div class="panel">
      <h2>Dados</h2>
      <dl class="facts" style="grid-template-columns:80px 1fr">
        <dt>Nome</dt><dd>${esc(me.nome)}</dd><dt>Cargo</dt><dd>${esc(me.cargo || "Sem cargo")}</dd>
        <dt>E-mail</dt><dd>${esc(me.email || "")}</dd><dt>Acesso</dt><dd>${me.papel === "admin" ? "Administrador" : podeVerAgenda() ? "Vê a agenda e abre chamados" : "Abre chamados"}</dd>
      </dl>
      <small style="color:var(--muted)">Para mudar nome ou cargo, ${me.papel === "admin" ? "use a aba Pessoas." : "fale com o administrador."}</small>
    </div>
    <form class="panel" id="fSenha" novalidate>
      <h2>Trocar senha</h2>
      <label class="field"><span>Senha atual</span><input class="input" type="password" id="sAtual" autocomplete="current-password" /></label>
      <label class="field"><span>Nova senha <small>(mínimo 8 caracteres)</small></span><input class="input" type="password" id="sNova" autocomplete="new-password" /></label>
      <label class="field"><span>Repita a nova senha</span><input class="input" type="password" id="sNova2" autocomplete="new-password" /></label>
      <button class="btn full" id="bSenha">Trocar senha</button>
      <div id="sMsg" role="alert"></div>
    </form>
    <div class="panel" id="aparenciaBox" style="grid-column:1 / -1;max-width:860px"></div>
    ${me.papel === "admin" ? `<form class="panel" id="jornadaBox" style="grid-column:1 / -1;max-width:860px" novalidate><h2>Horário de trabalho</h2><p>Carregando…</p></form>` : ""}
    <div class="panel" id="avisosBox" style="grid-column:1 / -1;max-width:860px"><h2>Avisos no celular</h2><p>Carregando…</p></div>
    ${me.papel === "admin" ? `<div class="panel" id="backupBox" style="grid-column:1 / -1;max-width:860px"><h2>Cópias de segurança</h2><p>Carregando…</p></div>` : ""}
  </div>`;
  montarAparencia();
  montarSecaoAvisos();
  if (me.papel === "admin") { montarBackups(); montarJornada(); }
  $("fSenha").onsubmit = async (e) => {
    e.preventDefault();
    const msg = (t, ok) => ($("sMsg").innerHTML = `<div class="alert ${ok ? "ok" : "err"}">${esc(t)}</div>`);
    const atual = $("sAtual").value, nova = $("sNova").value;
    if (!atual) return msg("Digite a senha atual.");
    if (!senhaForte(nova)) return msg("A nova senha precisa ter pelo menos 8 caracteres.");
    if (nova !== $("sNova2").value) return msg("As duas senhas novas não são iguais.");
    if (nova === atual) return msg("A nova senha é igual à atual.");
    $("bSenha").disabled = true;
    try {
      const v = await sb.auth.signInWithPassword({ email: me.email, password: atual });
      if (v.error) return msg("A senha atual está incorreta.");
      const { error } = await sb.auth.updateUser({ password: nova });
      if (error) return msg(traduz(error.message));
      ["sAtual", "sNova", "sNova2"].forEach((id) => ($(id).value = ""));
      msg("Senha trocada. Use a nova senha no próximo acesso.", true);
    } finally { $("bSenha").disabled = false; }
  };
}

// tela de "definir nova senha" quando a pessoa chega pelo link do e-mail
function mostrarRedefinir() {
  $("boot").classList.add("hidden"); $("app").classList.add("hidden"); $("login").classList.remove("hidden");
  montarLogin();
  $("loginForm").classList.add("hidden");
  const f = document.createElement("form");
  f.className = "login-form"; f.id = "fRedef"; f.noValidate = true;
  f.innerHTML = `
    <h2>Defina sua nova senha</h2>
    <p>Você chegou pelo link de recuperação. Escolha uma senha nova para entrar.</p>
    <label class="field"><span>Nova senha <small>(mínimo 8 caracteres)</small></span><input class="input" type="password" id="rNova" autocomplete="new-password" /></label>
    <label class="field"><span>Repita a nova senha</span><input class="input" type="password" id="rNova2" autocomplete="new-password" /></label>
    <button class="btn full" id="rBtn">Salvar nova senha</button>
    <div id="rMsg" role="alert"></div>`;
  $("loginForm").after(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const msg = (t) => ($("rMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
    const nova = $("rNova").value;
    if (!senhaForte(nova)) return msg("A senha precisa ter pelo menos 8 caracteres.");
    if (nova !== $("rNova2").value) return msg("As duas senhas não são iguais.");
    $("rBtn").disabled = true;
    const { error } = await sb.auth.updateUser({ password: nova });
    $("rBtn").disabled = false;
    if (error) return msg(/session|jwt|expired/i.test(error.message) ? "O link expirou. Peça um novo em \"Esqueci minha senha\"." : traduz(error.message));
    history.replaceState(null, "", location.pathname);
    f.remove(); $("loginForm").classList.remove("hidden");
    toast("Senha salva");
    entrar();
  };
}

// "esqueci minha senha" na tela de login
async function esqueciSenha() {
  const email = $("lEmail").value.trim();
  if (!email) return lErro("Digite seu e-mail acima e clique de novo em \"Esqueci minha senha\".");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) return lErro(traduz(error.message));
  $("lMsg").innerHTML = `<div class="alert ok">Se este e-mail tiver conta, chega um link para criar uma senha nova. Abra o link neste mesmo aparelho.</div>`;
}

/* ================= início ================= */
(async () => {
  if (RECUPERACAO) {
    await sb.auth.getSession();
    const { data: { session } } = await sb.auth.getSession();
    if (session) return mostrarRedefinir();
  }
  entrar();
})();

/* ================= prazo por urgência ================= */
function pillPrazo(c, longo = false) {
  if (!c.prazo_em) return "";
  const prazo = new Date(c.prazo_em);
  if (c.status === "concluido") {
    if (!c.concluido_em) return "";
    const ok = new Date(c.concluido_em) <= prazo;
    return `<span class="pill" style="--c:${ok ? "var(--ok)" : "var(--alarme)"}">${ok ? "✓ no prazo" : "fora do prazo"}</span>`;
  }
  if (!ativo(c)) return "";
  const resta = prazo - Date.now();
  if (resta < 0) return `<span class="pill" style="--c:var(--alarme)" title="Prazo: ${CH.fmt(prazo)}">⏱ ${longo ? "estourado há " : "atrasado "}${duracao(-resta)}</span>`;
  const total = prazo - new Date(c.criado_em);
  if (resta < Math.max(2 * 3600e3, total * 0.25)) return `<span class="pill" style="--c:#c98a00" title="Prazo: ${CH.fmt(prazo)}">⏱ vence em ${duracao(resta)}</span>`;
  return longo ? `<span class="pill" style="--c:#566170">faltam ${duracao(resta)}</span>` : "";
}
function textoNoPrazo(c) {
  if (!c.prazo_em) return "";
  if (c.status === "concluido" && c.concluido_em) return new Date(c.concluido_em) <= new Date(c.prazo_em) ? "Sim" : "Não";
  if (ativo(c)) return new Date(c.prazo_em) < new Date() ? "Estourado" : "Em andamento";
  return "";
}

/* ================= período da Lista ================= */
function intervaloPeriodo() {
  const h = new Date(), d0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  switch (S.fPeriodo) {
    case "hoje": return [d0, null];
    case "7": return [new Date(d0.getTime() - 6 * 864e5), null];
    case "30": return [new Date(d0.getTime() - 29 * 864e5), null];
    case "mes": return [new Date(h.getFullYear(), h.getMonth(), 1), null];
    case "mespassado": return [new Date(h.getFullYear(), h.getMonth() - 1, 1), new Date(h.getFullYear(), h.getMonth(), 1)];
    case "entre": return [S.fDe ? new Date(S.fDe + "T00:00") : null, S.fAte ? new Date(new Date(S.fAte + "T00:00").getTime() + 864e5) : null];
    default: return [null, null];
  }
}

/* ================= ajustar horário real ================= */
function ligarAjusteSessao(c) {
  const doisDig = (n) => String(n).padStart(2, "0");
  const paraInput = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}T${doisDig(d.getHours())}:${doisDig(d.getMinutes())}`; };
  $("tlReal").querySelectorAll("li[data-sess]").forEach((li) => {
    const bt = li.querySelector(".sess-aj"), box = li.querySelector(".sess-form"); if (!bt) return;
    const aberto = !li.dataset.fim;
    bt.onclick = () => {
      box.classList.toggle("hidden");
      if (box.classList.contains("hidden")) return;
      box.innerHTML = `
        <div class="row2" style="margin-top:8px">
          <label class="field" style="margin:0"><span>Início</span><input class="input" type="datetime-local" data-a="ini" value="${paraInput(li.dataset.ini)}" /></label>
          <label class="field" style="margin:0"><span>Fim</span><input class="input" type="datetime-local" data-a="fim" value="${paraInput(li.dataset.fim)}" /></label>
        </div>
        ${aberto ? `<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:.9rem"><input type="checkbox" data-a="concluir" checked /> Encerrar o chamado neste horário de fim (senão, fica pausado)</label>
          <small style="color:var(--muted);display:block">Deixe o fim em branco para só corrigir o início e manter em andamento.</small>` : ""}
        <div class="inline" style="margin-top:8px"><button type="button" class="btn sm" data-a="salvar">Salvar ajuste</button></div>
        <small style="color:var(--muted);display:block;margin-top:4px">O trecho fica listrado e o histórico ganha a tag “Editado manualmente”.</small>
        <div class="sess-msg" role="alert"></div>`;
      box.querySelector('[data-a="salvar"]').onclick = async () => {
        const ini = box.querySelector('[data-a="ini"]').value, fim = box.querySelector('[data-a="fim"]').value;
        const concluir = !!box.querySelector('[data-a="concluir"]')?.checked && !!fim;
        const msg = (t) => (box.querySelector(".sess-msg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
        if (!ini) return msg("Informe o início.");
        if (!aberto && !fim) return msg("Informe o fim.");
        if (fim && new Date(fim) <= new Date(ini)) return msg("O fim precisa ser depois do início.");
        const { error } = await sb.rpc("ajustar_sessao", { p_sessao_id: +li.dataset.sess, p_inicio: new Date(ini).toISOString(), p_fim: fim ? new Date(fim).toISOString() : null, p_concluir: concluir });
        if (error) return msg(error.message);
        toast(concluir ? "Horário ajustado e chamado encerrado" : "Horário ajustado");
        await carregarPainel();
        abrirFicha(S.chamados.find((x) => x.id === c.id), true);
      };
    };
  });
}

/* ================= cópias de segurança (Minha conta, admin) ================= */
async function montarBackups() {
  const box = $("backupBox"); if (!box) return;
  const { data, error } = await sb.storage.from("backups").list("", { limit: 50, sortBy: { column: "name", order: "desc" } });
  const lista = (data || []).filter((f) => f.name.endsWith(".xlsx"));
  box.innerHTML = `
    <h2>Cópias de segurança</h2>
    <p style="color:var(--muted);margin:-6px 0 14px;font-size:.92rem">Toda sexta às 18:00 o sistema gera um Excel com todo o histórico (chamados, tempo real, sugestões, pessoas e feriados) e guarda as 12 mais recentes. Você recebe um aviso quando fica pronta.</p>
    <div class="inline" style="margin-bottom:12px"><button class="btn sm" id="bkAgora">Gerar cópia agora</button></div>
    <div id="bkMsg" role="alert"></div>
    ${error ? `<div class="alert err">${esc(error.message)}</div>` : lista.length ? `<div class="anx-lista">${lista.map((f) => `
      <div class="anx"><span>💾</span><span class="nm">${esc(f.name)}</span><small>${f.metadata?.size ? tamanhoTxt(f.metadata.size) : ""}</small>
        <button type="button" class="link" data-bk="${esc(f.name)}">Baixar</button></div>`).join("")}</div>` : '<small style="color:var(--muted)">Nenhuma cópia ainda.</small>'}`;
  box.querySelectorAll("[data-bk]").forEach((b) => (b.onclick = async () => {
    const { data: u, error: e } = await sb.storage.from("backups").createSignedUrl(b.dataset.bk, 120, { download: b.dataset.bk });
    if (e) return toast("Não baixou: " + e.message);
    location.href = u.signedUrl;
  }));
  $("bkAgora").onclick = async () => {
    if (CHAMADOS_CONFIG.demo) return toast("Na demonstração a cópia não é gerada, porque não há servidor.");
    $("bkAgora").disabled = true; $("bkAgora").textContent = "Gerando…";
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(CHAMADOS_CONFIG.url + "/functions/v1/backup", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token, apikey: CHAMADOS_CONFIG.anonKey }, body: "{}",
    }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (r.error) { $("bkAgora").disabled = false; $("bkAgora").textContent = "Gerar cópia agora"; return ($("bkMsg").innerHTML = `<div class="alert err">${esc(r.error)}</div>`); }
    toast("Cópia gerada: " + r.arquivo);
    montarBackups();
  };
}

/* ================= horário de trabalho (Minha conta, admin) ================= */
async function montarJornada() {
  const box = $("jornadaBox"); if (!box) return;
  await carregarJornada();
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  box.innerHTML = `
    <h2>Horário de trabalho</h2>
    <p style="color:var(--muted);margin:-6px 0 14px;font-size:.92rem">Vale para a agenda: encaixe automático, divisão no almoço, grade da agenda, resumo do dia (chega no início do expediente) e passagem das pendências (2 minutos depois do fim). Os chamados já marcados não mudam de lugar.</p>
    <div class="jornada-grid">
      <label class="field"><span>Início do expediente</span><input class="input" type="time" id="jIni" value="${hm(JORNADA.ini)}" /></label>
      <label class="field"><span>Início do almoço</span><input class="input" type="time" id="jAlmIni" value="${hm(JORNADA.almocoIni)}" /></label>
      <label class="field"><span>Fim do almoço</span><input class="input" type="time" id="jAlmFim" value="${hm(JORNADA.almocoFim)}" /></label>
      <label class="field"><span>Fim do expediente</span><input class="input" type="time" id="jFim" value="${hm(JORNADA.fim)}" /></label>
    </div>
    <div class="inline"><button class="btn sm" id="jSalvar">Salvar horário</button></div>
    <div id="jMsg" role="alert"></div>`;
  box.onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => $(id).value;
    const msg = (t, ok) => ($("jMsg").innerHTML = `<div class="alert ${ok ? "ok" : "err"}">${esc(t)}</div>`);
    if (!v("jIni") || !v("jFim") || !v("jAlmIni") || !v("jAlmFim")) return msg("Preencha os quatro horários.");
    $("jSalvar").disabled = true;
    const { error } = await sb.rpc("salvar_jornada", { p_ini: v("jIni"), p_fim: v("jFim"), p_almoco_ini: v("jAlmIni"), p_almoco_fim: v("jAlmFim") });
    $("jSalvar").disabled = false;
    if (error) return msg(error.message);
    await carregarJornada();
    msg(`Salvo: expediente das ${v("jIni")} às ${v("jFim")}, almoço das ${v("jAlmIni")} às ${v("jAlmFim")}.`, true);
  };
}

/* ================= aparência (Minha conta, todos) ================= */
TEMA.paleta();
function montarAparencia() {
  const box = $("aparenciaBox"); if (!box) return;
  const temas = [
    ["auto", "Automático", "Segue o aparelho"],
    ["claro", "Claro", "Fundo branco"],
    ["escuro", "Escuro", "Para pouca luz"],
    ["chiclete", "Bola de chiclete", "Rosa, cobalto e creme"],
    ["club", "Club", "Azul elétrico e limão"],
    ["magic", "Magic", "Roxo e azul-claro"],
    ["jardim", "Jardim", "Musgo, sálvia e mostarda"],
    ["fliperama", "Fliperama", "Laranja, petróleo e amarelo"],
    ["grafite", "Grafite", "Grafite, cinza e vinho"],
    ["pomar", "Pomar", "Laranjas em aquarela"],
  ];
  const a = TEMA.ler();
  const mini = (k) => `<span class="tema-mini${k === "auto" ? " dupla" : ""}" ${k === "auto" ? "" : `data-tema="${k}"`} aria-hidden="true">
      <span class="t-bar"><i></i><b></b></span>
      <span class="t-body"><span class="t-card"><span class="t-l"></span><span class="t-l m"></span><span class="t-b"></span></span></span></span>`;
  const amostra = Object.entries(CH.importancia).map(([, i]) => `<span style="--c:${i.cor}">${i.nome}</span>`).join("");
  box.innerHTML = `
    <h2>Aparência</h2>
    <p style="color:var(--muted);margin:-6px 0 14px;font-size:.92rem">Fica salva neste aparelho. As cores de urgência e de tipo continuam as mesmas em todos os modos.</p>
    <fieldset class="temas"><legend class="hidden">Modo de cor</legend>
      ${temas.map(([k, nome, sub]) => `<label class="tema-op"><input type="radio" name="tema" value="${k}" ${a.tema === k ? "checked" : ""} />${mini(k)}<span class="t-nome">${nome}<small>${sub}</small></span></label>`).join("")}
    </fieldset>
    <label class="dalt"><input type="checkbox" id="aDalt" ${a.cores === "daltonismo" ? "checked" : ""} />
      <span><b>Cores para daltonismo</b><small>Troca vermelho e verde por azul e laranja nas urgências, prazos e avisos. Funciona com qualquer modo.</small>
      <span class="amostra" id="aAmostra">${amostra}</span></span></label>`;
  const salvar = () => {
    TEMA.salvar({ tema: box.querySelector('input[name="tema"]:checked').value, cores: $("aDalt").checked ? "daltonismo" : "normal" });
    $("aAmostra").innerHTML = Object.entries(CH.importancia).map(([, i]) => `<span style="--c:${i.cor}">${i.nome}</span>`).join("");
  };
  box.querySelectorAll('input[name="tema"]').forEach((r) => (r.onchange = salvar));
  $("aDalt").onchange = salvar;
}

/* ================= tarefa que se repete: cancelar só esta vez ou a repetição inteira ================= */
function perguntarSerie(c, acao) {
  return new Promise((resolve) => {
    document.getElementById("serieDlg")?.remove();
    const box = document.createElement("div");
    box.id = "serieDlg"; box.className = "serie-dlg"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-labelledby", "serieT");
    box.innerHTML = `
      <div class="conflict">
        <b id="serieT">${esc(acao)}: esta tarefa se repete (${esc(CH.repeticaoTexto(c))})</b>
        <p>Vale só para esta vez ou para todas as próximas?</p>
        <div class="cf-acts">
          <button type="button" class="btn emph" data-r="esta">Só esta vez</button>
          <button type="button" class="btn quiet" data-r="serie">Encerrar a repetição</button>
          <button type="button" class="btn quiet" data-r="">Voltar</button>
        </div>
      </div>`;
    (document.querySelector(".sheet .sheet-body") || document.querySelector(".sheet") || document.body).prepend(box);
    box.querySelector("button").focus();
    box.onclick = (e) => { const b = e.target.closest("button[data-r]"); if (!b) return; box.remove(); resolve(b.dataset.r || null); };
  });
}
