/* ================= Agenda (só admin) =================
   Grade de horários com blocos arrastáveis, fila lateral e organização automática por relevância. */

const JORNADA = {
  ini: 7 * 60 + 30,        // 07:30
  fim: 17 * 60 + 8,        // 17:08
  almocoIni: 11 * 60 + 40, // 11:40
  almocoFim: 12 * 60 + 40, // 12:40
  diasUteis: [1, 2, 3, 4, 5],
};
let GRADE_INI = 7 * 60, GRADE_FIM = 17 * 60 + 30;
const PPM = 1.3, PASSO = 5;
// horário de trabalho salvo em Minha conta (vem do banco); a grade cresce se o expediente passar de 07:00–17:30
const paraMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
async function carregarJornada() {
  const { data } = await sb.rpc("jornada");
  const j = Array.isArray(data) ? data[0] : data;
  if (!j) return;
  Object.assign(JORNADA, { ini: paraMin(j.ini), fim: paraMin(j.fim), almocoIni: paraMin(j.almoco_ini), almocoFim: paraMin(j.almoco_fim) });
  GRADE_INI = Math.min(7 * 60, Math.floor((JORNADA.ini - 30) / 60) * 60);
  GRADE_FIM = Math.max(17 * 60 + 30, Math.ceil((JORNADA.fim + 20) / 30) * 30);
}
const AG = { modo: matchMedia("(max-width: 760px)").matches ? "dia" : "semana", ref: new Date() };
const pesoImp = { urgente: 0, alta: 1, media: 2, baixa: 3 };

/* ---------- divisão no almoço ---------- */
// se a atividade começa antes do almoço e passa dele, pausa às 11:40 e continua às 12:40
function segMin(ini, dur) {
  const f = ini + dur;
  return ini < JORNADA.almocoIni && f > JORNADA.almocoIni
    ? [[ini, JORNADA.almocoIni], [JORNADA.almocoFim, JORNADA.almocoFim + (f - JORNADA.almocoIni)]]
    : [[ini, f]];
}
// divide no almoço e no fim do expediente; o que passa do fim continua no próximo dia útil (igual ao banco)
function segDias(inicio, durMin) {
  const out = []; let d = inicioDia(inicio), t = minDoDia(inicio), resta = Math.max(0, durMin), n = 0;
  if (!resta) return [[inicio.getTime(), inicio.getTime()]];
  while (resta > 0 && n++ < 60) {
    const e = t < JORNADA.almocoIni ? JORNADA.almocoIni : t < JORNADA.fim ? JORNADA.fim : t + resta;
    const leva = Math.min(resta, e - t);
    if (leva > 0) { out.push([emData(d, t).getTime(), emData(d, t + leva).getTime()]); resta -= leva; }
    if (resta <= 0) break;
    if (e === JORNADA.almocoIni) t = JORNADA.almocoFim;
    else {
      let k = 0;
      do d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); while (!diaUtil(d) && k++ < 30);
      t = JORNADA.ini;
    }
  }
  return out;
}
const segMs = (data, durMin) => segDias(data, durMin);
const capacidadeDia = () => (JORNADA.fim - JORNADA.ini) - (JORNADA.almocoFim - JORNADA.almocoIni);
const fimEfetivo = (ini, dur) => { const sg = segMin(ini, dur); return sg[sg.length - 1][1]; };

/* ---------- datas ---------- */
const minDoDia = (d) => d.getHours() * 60 + d.getMinutes();
const inicioDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const emData = (dia, min) => new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), Math.floor(min / 60), min % 60);
const hhmm = (min) => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
const ehUtil = (d) => JORNADA.diasUteis.includes(d.getDay());
// feriados e folgas cadastrados (data "AAAA-MM-DD" → { descricao, tipo })
S.feriados = new Map();
const chaveDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const feriadoDe = (d) => S.feriados.get(chaveDia(d));
const diaUtil = (d) => ehUtil(d) && !feriadoDe(d);
async function carregarFeriados() {
  const { data } = await sb.from("dias_sem_expediente").select("*").order("data");
  S.feriados = new Map((data || []).map((f) => [f.data, f]));
}
function diasVisiveis() {
  const r = inicioDia(AG.ref);
  if (AG.modo === "dia") return [r];
  const seg = new Date(r); seg.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return [0, 1, 2, 3, 4].map((i) => new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + i));
}
function moverRef(n) {
  if (AG.modo === "semana") { AG.ref.setDate(AG.ref.getDate() + 7 * n); return; }
  do { AG.ref.setDate(AG.ref.getDate() + n); } while (!ehUtil(AG.ref));
}

/* ---------- repetições projetadas (próximas vezes, só para visualizar e reservar horário) ---------- */
function projecoes(c, ate) {
  if (c.repeticao === "nenhuma" || !c.agendado_para || !ativo(c)) return [];
  // horário fixo da série (o remanejo de um dia não muda as próximas vezes)
  const base = new Date(c.agendado_para), out = [];
  const [h, m] = c.hora_serie ? c.hora_serie.split(":").map(Number) : [base.getHours(), base.getMinutes()];
  for (let i = 1; i <= 120; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, h, m);
    if (d > ate || (c.repeticao_ate && d > new Date(c.repeticao_ate))) break;
    const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if ((c.repeticao === "diaria" && diaUtil(d)) || (c.repeticao === "semanal" && (c.repeticao_dias || []).includes(d.getDay())) ||
        (c.repeticao === "mensal" && d.getDate() === Math.min(c.repeticao_dia_mes || base.getDate(), ultimo))) {
      // caiu em fim de semana, feriado ou folga: vai para o próximo dia útil, mesmo horário
      const alvo = new Date(d); let n = 0;
      while (!diaUtil(alvo) && n++ < 15) alvo.setDate(alvo.getDate() + 1);
      if (!out.some((x) => +x === +alvo) && alvo > base) out.push(alvo);
    }
  }
  return out;
}

/* ---------- tela ---------- */
function viewAgenda() {
  if (!AG.escolhido) AG.modo = matchMedia("(max-width: 760px)").matches ? "dia" : "semana";
  $("view").innerHTML = `
  <div class="ag-top">
    <div class="ag-nav">
      <button class="btn quiet sm" id="agPrev" aria-label="Anterior">‹</button>
      <button class="btn quiet sm" id="agHoje">Hoje</button>
      <button class="btn quiet sm" id="agNext" aria-label="Próximo">›</button>
      <h1 id="agTitulo"></h1>
    </div>
    <div class="ag-acts">
      <div class="when mini" role="group" aria-label="Visualização">
        <button type="button" data-m="dia">Dia</button><button type="button" data-m="semana">Semana</button>
      </div>
      <button class="btn quiet sm" id="agBloq" title="Reunião, banco, consulta…">＋ Bloquear horário</button>
      <button class="btn quiet sm" id="agManual" title="Lançar algo que você já fez">＋ Atividade feita</button>
      <button class="btn quiet sm" id="agFeriados">Feriados e folgas</button>
      <button class="btn sm" id="agOrganizar">Organizar por relevância</button>
    </div>
  </div>
  <div id="agBanner"></div>
  <div class="ag-wrap">
    <div class="ag-grid-box"><div id="agGrid"></div></div>
    <aside class="tray" id="tray" aria-label="Fila sem horário"></aside>
  </div>`;
  $("agPrev").onclick = () => { moverRef(-1); renderAgenda(); };
  $("agNext").onclick = () => { moverRef(1); renderAgenda(); };
  $("agHoje").onclick = () => { AG.ref = new Date(); if (!ehUtil(AG.ref) && AG.modo === "dia") moverRef(1); renderAgenda(); };
  document.querySelector(".when.mini").onclick = (e) => { const b = e.target.closest("button"); if (b) { AG.modo = b.dataset.m; AG.escolhido = true; renderAgenda(); } };
  $("agOrganizar").onclick = organizar;
  if (ehAdmin()) $("agFeriados").onclick = abrirFeriados; else $("agFeriados").remove();
  if (ehAdmin()) $("agManual").onclick = () => abrirAtividadeFeita(); else $("agManual").remove();
  if (ehAdmin()) $("agBloq").onclick = () => abrirCompromisso(); else $("agBloq").remove();
  if (!ehAdmin()) { $("agOrganizar").textContent = "Reorganizar agenda"; $("agOrganizar").onclick = () => { if (!S.sobre) iniciarRascunho(); }; }
  if (AG.modo === "dia" && !ehUtil(AG.ref)) moverRef(1);
  renderAgenda();
  carregarPainel();
}

function renderAgenda() {
  if (S.view !== "agenda" || !$("agGrid")) return;
  renderBanner();
  if ($("agOrganizar")) $("agOrganizar").classList.toggle("hidden", !!S.sobre);
  const dias = diasVisiveis(), hoje = new Date();
  document.querySelectorAll(".when.mini button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === AG.modo));
  const fmtD = (d, o) => d.toLocaleDateString("pt-BR", o);
  $("agTitulo").textContent = AG.modo === "dia"
    ? fmtD(dias[0], { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (x) => x.toUpperCase())
    : `${fmtD(dias[0], { day: "numeric" })} a ${fmtD(dias[4], { day: "numeric", month: "long" })}`;

  const altura = (GRADE_FIM - GRADE_INI) * PPM, y = (min) => (min - GRADE_INI) * PPM;
  const fimVis = new Date(dias[dias.length - 1].getTime() + 864e5);
  const horas = []; for (let m = Math.ceil(GRADE_INI / 60) * 60; m <= GRADE_FIM; m += 60) horas.push(m);

  const colunas = dias.map((dia, di) => {
    const itens = [];
    // cada começo (o marcado e as repetições previstas) vira trechos; entram os que caem neste dia,
    // inclusive a continuação de uma tarefa que começou num dia anterior
    const limiteAntes = dia.getTime() - 21 * 864e5, fimDia = dia.getTime() + 864e5;
    const partes = [];
    for (const c of S.chamados) {
      if (c.status === "cancelado") continue;
      const comecos = [];
      if (c.agendado_para) comecos.push([new Date(c.agendado_para), false]);
      for (const p of projecoes(c, fimVis)) comecos.push([p, true]);
      for (const [ini, proj] of comecos) {
        if (ini.getTime() >= fimDia || ini.getTime() < limiteAntes) continue;
        const dur = c.registrado_depois ? (c.trabalhado_min || c.duracao_min || 30) : (c.duracao_min || 30);
        const sg = c.registrado_depois || c.compromisso ? [[ini.getTime(), ini.getTime() + dur * 60000]] : segDias(ini, dur);
        sg.forEach(([a, b], k) => {
          const da = new Date(a);
          if (!mesmoDia(da, dia)) return;
          const m = minDoDia(da);
          partes.push({ c, proj, comeco: ini, inicio: minDoDia(ini), termino: minDoDia(new Date(sg[sg.length - 1][1])), fimTotal: new Date(sg[sg.length - 1][1]),
            ini: m, fim: m + (b - a) / 60000, dur: (b - a) / 60000, parte: k, partes: sg.length, prox: sg[k + 1] ? new Date(sg[k + 1][0]) : null });
        });
      }
    }
    itens.length = 0; itens.push(...partes);
    itens.forEach((it) => (it.dia = dia));
    const ocupado = itens.filter((i) => !i.proj ? ativo(i.c) : true).reduce((s, i) => s + i.dur, 0);
    // concluída antes do fim previsto + outra tarefa no tempo que sobrou: dividem o mesmo espaço na diagonal
    const { pares, resto } = parearDivididos(itens);
    const blocosPar = pares.map((pr) => ({ par: pr, ini: Math.min(pr.d.ini, pr.a.ini), fim: Math.max(pr.d.fim, pr.a.fim) }));
    blocosPar.forEach((b) => (b.dur = b.fim - b.ini));
    itens.length = 0; itens.push(...resto, ...blocosPar);
    faixas(itens, !ehAdmin());
    const util = (JORNADA.fim - JORNADA.ini) - (JORNADA.almocoFim - JORNADA.almocoIni);
    const ehHoje = mesmoDia(dia, hoje);
    return `
      <div class="ag-col ${ehHoje ? "today" : ""} ${diaUtil(dia) ? "" : "off"}" data-dia="${di}" style="grid-column:${di + 2};grid-row:2;height:${altura}px">
        ${feriadoDe(dia) ? `<div class="ag-feriado"><span>${feriadoDe(dia).tipo === "folga" ? "🏖" : "📅"} ${esc(feriadoDe(dia).descricao)}</span></div>` : ""}
        <div class="ag-off" style="top:0;height:${y(JORNADA.ini)}px"></div>
        <div class="ag-lunch" style="top:${y(JORNADA.almocoIni)}px;height:${(JORNADA.almocoFim - JORNADA.almocoIni) * PPM}px"><span>Almoço</span></div>
        <div class="ag-off" style="top:${y(JORNADA.fim)}px;bottom:0"></div>
        ${ehHoje && minDoDia(hoje) >= GRADE_INI && minDoDia(hoje) <= GRADE_FIM ? `<div class="ag-now" style="top:${y(minDoDia(hoje))}px"></div>` : ""}
        ${itens.map((it) => (it.par ? blocoDividido(it, y) : bloco(it, y))).join("")}
      </div>
      <div class="ag-dh ${ehHoje ? "today" : ""}" data-dia="${di}" style="grid-column:${di + 2};grid-row:1">
        <span>${fmtD(dia, { weekday: "short" }).replace(".", "")}</span><b>${dia.getDate()}</b>
        ${feriadoDe(dia) ? `<small class="fer-tag">${esc(feriadoDe(dia).descricao)}</small>` : ""}
        <i class="load" title="${duracao(ocupado * 60000)} de ${duracao(util * 60000)} ocupados"><i style="width:${Math.min(100, (ocupado / util) * 100)}%;background:${ocupado > util ? "var(--err)" : "var(--ink)"}"></i></i>
      </div>`;
  });

  $("agGrid").className = "ag-grid";
  $("agGrid").style.gridTemplateColumns = `52px repeat(${dias.length}, minmax(0, 1fr))`;
  $("agGrid").innerHTML = `
    <div class="ag-corner" style="grid-column:1;grid-row:1"></div>
    <div class="ag-hours" style="grid-column:1;grid-row:2;height:${altura}px">
      ${horas.map((m) => `<span style="top:${y(m)}px">${hhmm(m)}</span>`).join("")}
      <span class="mark" style="top:${y(JORNADA.ini)}px">${hhmm(JORNADA.ini)}</span>
      <span class="mark" style="top:${y(JORNADA.fim)}px">${hhmm(JORNADA.fim)}</span>
    </div>
    <div class="ag-lines" style="grid-column:2 / -1;grid-row:2;height:${altura}px">${horas.map((m) => `<i style="top:${y(m)}px"></i>`).join("")}</div>
    ${colunas.join("")}`;
  renderFila();
}

// distribui blocos sobrepostos lado a lado. Com "expandir" (visão da diretoria e da gerência), os blocos ficam em cascata:
// cada um vai até a borda direita e o que começou depois aparece por cima, em vez de todos ficarem finos com espaço vazio.
// Só muda a largura na tela: horários e durações continuam os mesmos.
function faixas(itens, expandir = false) {
  itens.sort((a, b) => a.ini - b.ini || b.dur - a.dur);
  let grupo = [], fimGrupo = -1;
  const fechar = () => {
    const n = Math.max(...grupo.map((g) => g.lane)) + 1;
    grupo.forEach((g) => {
      g.lanes = n; g.span = 1;
    });
    // cascata: a principal ocupa a largura toda; quem entra junto pega a sua parte (metade, se forem duas)
    // só no horário em que esteve junto, por cima, e depois a principal volta a ocupar tudo
    if (expandir) grupo.forEach((g) => {
      const local = Math.max(...grupo.filter((h) => h.ini < g.fim && h.fim > g.ini).map((h) => h.lane)) + 1;
      if (g.lane === 0) { g.span = g.lanes; g.z = 3; return; }
      g.lanes = local; g.span = local - g.lane; g.z = 3 + g.lane; g.cascata = true;
    });
    grupo = [];
  };
  for (const it of itens) {
    if (grupo.length && it.ini >= fimGrupo) fechar();
    const usadas = grupo.filter((g) => g.fim > it.ini).map((g) => g.lane);
    let l = 0; while (usadas.includes(l)) l++;
    it.lane = l; grupo.push(it); fimGrupo = Math.max(fimGrupo, it.fim);
  }
  if (grupo.length) fechar();
}

function bloco(it, y) {
  const c = it.c, t = CH.tipo[c.tipo], top = Math.max(0, y(it.ini)), h = Math.max(22, it.dur * PPM - 2);
  const atras = !it.proj && c.status === "aberto" && atrasado(c);
  const cls = ["blk", it.proj ? "proj" : "", c.status === "concluido" ? "done" : "", c.status === "em_andamento" ? "run" : "",
    c.importancia === "urgente" && ativo(c) ? "urg" : "", atras ? "late" : "", h < 40 ? "tiny" : "", !it.proj && S.sobre?.alterados.has(c.id) ? "changed" : "", c.registrado_depois ? "manual" : "", c.compromisso ? "compromisso" : "", !it.proj && ativo(c) && c.prazo_em && new Date(c.prazo_em) < new Date() ? "sla" : ""].join(" ");
  const titulo = c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c);
  const w = 100 / (it.lanes || 1);
  return `<div class="${cls}${it.cascata ? " cascata" : ""}" data-id="${c.id}" ${it.proj ? "" : 'tabindex="0"'} role="button"
      style="--c:${t.cor};top:${top}px;height:${h}px;left:calc(${it.lane * w}% + 2px);width:calc(${w * (it.span || 1)}% - 4px)${it.z ? `;z-index:${it.z}` : ""}"
      title="${esc(`#${c.id} ${titulo} (${hhmm(it.inicio)}–${hhmm(it.termino)}${it.partes > 1 ? (mesmoDia(it.comeco, it.fimTotal) ? ", com pausa no almoço" : ", termina " + it.fimTotal.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit" }).replace(".", "") + " " + hhmm(minDoDia(it.fimTotal))) : ""})${it.proj ? ", repetição prevista" : c.auto_agendado ? ", posicionado automaticamente" : ""}`)}">
    <div class="blk-h">${meter(c.importancia)}${!it.proj && ehAdmin() && sugestoesPendentesDe(c.id).length ? '<span class="sg-dot" title="Sugestão pendente">💬</span>' : ""}<span class="t">${c.compromisso ? "📌 " : c.status === "em_andamento" ? "▶ " : c.status === "concluido" ? "✓ " : ""}${!it.proj && ativo(c) && c.prazo_em && new Date(c.prazo_em) < new Date() ? "⏱ " : ""}${esc(titulo)}</span></div>
    <div class="blk-s num">${it.partes > 1 ? (it.prox ? `${hhmm(it.ini)}–${hhmm(it.fim)}, continua ${mesmoDia(it.prox, it.dia) ? hhmm(minDoDia(it.prox)) : it.prox.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + " " + hhmm(minDoDia(it.prox))}` : `continuação até ${hhmm(it.fim)}`) : `${hhmm(it.ini)}–${hhmm(it.fim)}, ${esc(tipoNome(c))}`}${it.proj ? " 🔁" : ""}</div>
    ${faixaPrazo(it)}
    ${it.proj || c.status === "concluido" || it.parte !== it.partes - 1 || !mesmoDia(it.comeco, it.dia) ? "" : '<div class="rs" aria-hidden="true"></div>'}
  </div>`;
}

function renderFila() {
  const fila = S.chamados.filter((c) => c.status === "aberto" && !c.agendado_para)
    .sort((a, b) => pesoImp[a.importancia] - pesoImp[b.importancia] || new Date(a.criado_em) - new Date(b.criado_em));
  const tot = fila.reduce((s, c) => s + (c.duracao_min || 30), 0);
  $("tray").innerHTML = painelSugestoes() + `
    <div class="tray-h"><b>Fila sem horário</b><small>${fila.length ? `${fila.length} chamado${fila.length > 1 ? "s" : ""}, ${duracao(tot * 60000)}` : "Vazia"}</small></div>
    ${ehAdmin() ? `<p class="tray-tip">Arraste para a agenda, ou use “Organizar por relevância”. Solte um bloco aqui para tirar o horário.</p>` : `<p class="tray-tip">Chamados ainda sem horário na agenda.</p>`}
    <div class="tray-list">${fila.map((c) => {
      const t = CH.tipo[c.tipo];
      return `<div class="titem" data-id="${c.id}" tabindex="0" role="button" style="--c:${t.cor}">
        <span class="bar"></span>
        <span class="tx"><b>${esc(c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c))}</b>
        <small>${meter(c.importancia)} ${CH.importancia[c.importancia].nome}, ${esc(tipoNome(c))}, ${duracao((c.duracao_min || 30) * 60000)}</small></span>
      </div>`;
    }).join("") || `<div class="tray-empty">Tudo com horário.</div>`}</div>`;
}

/* ---------- arrastar e esticar ---------- */
let D = null;
document.addEventListener("touchmove", (e) => { if (window.__arrastando) e.preventDefault(); }, { passive: false });

document.addEventListener("pointerdown", (e) => {
  if (S.view !== "agenda" || e.button > 0) return;
  const el = e.target.closest(".blk:not(.proj), .titem");
  if (!el) return;
  const c = S.chamados.find((x) => x.id === +el.dataset.id); if (!c) return;
  const gestaoArrasta = ehGestao() && el.classList.contains("blk") && ativo(c);
  if (ehAdmin() && S.sobre?.modo === "previa") { D = { c, el, sx: e.clientX, sy: e.clientY, soClique: true }; return; }
  if (!ehAdmin() && !gestaoArrasta) { D = { c, el, sx: e.clientX, sy: e.clientY, soClique: true }; return; }
  const resize = (ehAdmin() || S.sobre?.modo === "rascunho") && !!e.target.closest(".rs");
  if (el.classList.contains("done") && !resize) { D = { c, el, sx: e.clientX, sy: e.clientY, soClique: true }; return; }
  const r = el.getBoundingClientRect();
  D = {
    c, el, modo: resize ? "resize" : "move", sx: e.clientX, sy: e.clientY, pid: e.pointerId, ativo: false, touch: e.pointerType !== "mouse",
    offMin: el.classList.contains("titem") || !c.agendado_para ? 10
      : Math.round(GRADE_INI + (e.clientY - el.closest(".ag-col").getBoundingClientRect().top) / PPM - minDoDia(new Date(c.agendado_para))),
    dur: c.duracao_min || 30,
    ini: c.agendado_para ? minDoDia(new Date(c.agendado_para)) : null,
  };
  if (D.touch) D.timer = setTimeout(() => { if (D && !D.cancel) iniciarArraste(); }, 280);
});

function iniciarArraste() {
  D.ativo = true; window.__arrastando = true;
  try { D.el.setPointerCapture(D.pid); } catch {}
  D.el.classList.add("lifting");
  document.body.classList.add("dragging");
  if (navigator.vibrate) navigator.vibrate(12);
  D.ghost = document.createElement("div");
  D.ghost.className = "blk ghost";
  D.ghost.style.setProperty("--c", CH.tipo[D.c.tipo].cor);
  D.ghost.innerHTML = `<div class="blk-h"><span class="t"></span></div>`;
}

document.addEventListener("pointermove", (e) => {
  if (!D || D.soClique) return;
  const dx = e.clientX - D.sx, dy = e.clientY - D.sy, dist = Math.hypot(dx, dy);
  if (!D.ativo) {
    if (D.touch) { if (dist > 8) { D.cancel = true; clearTimeout(D.timer); D = null; } return; }
    if (dist < 4) return;
    iniciarArraste();
  }
  e.preventDefault();
  const alvo = alvoEm(e.clientX, e.clientY);
  document.querySelectorAll(".ag-col.over, .tray.over").forEach((x) => x.classList.remove("over"));
  if (alvo.fila) { $("tray").classList.add("over"); D.ghost.remove(); D.dest = { fila: true }; return; }
  if (!alvo.col) { D.ghost.remove(); D.dest = null; return; }
  alvo.col.classList.add("over");
  let ini = D.ini, dur = D.dur;
  if (D.modo === "move") {
    ini = Math.round((alvo.min - D.offMin) / PASSO) * PASSO;
    ini = Math.max(GRADE_INI, Math.min(GRADE_FIM - dur, ini));
  } else {
    const di = +alvo.col.dataset.dia;
    if (D.ini == null || di !== diaOrigDe(D.c)) return;
    let bruto = alvo.min - D.ini;
    if (D.ini < JORNADA.almocoIni && alvo.min > JORNADA.almocoFim) bruto -= JORNADA.almocoFim - JORNADA.almocoIni;
    else if (D.ini < JORNADA.almocoIni && alvo.min > JORNADA.almocoIni) bruto = JORNADA.almocoIni - D.ini;
    dur = Math.max(PASSO, Math.round(bruto / PASSO) * PASSO);
    dur = Math.min(dur, GRADE_FIM - D.ini);
  }
  D.dest = { dia: +alvo.col.dataset.dia, ini, dur };
  const diaAlvo = diasVisiveis()[+alvo.col.dataset.dia];
  const sgG = segDias(emData(diaAlvo, ini), dur), hojeG = sgG.filter(([a]) => mesmoDia(new Date(a), diaAlvo));
  const fimEf = minDoDia(new Date(hojeG[hojeG.length - 1][1])) || ini + dur, divide = hojeG.length > 1, continua = sgG.length > hojeG.length;
  const fora = ini < JORNADA.ini || ini >= JORNADA.fim || (ini >= JORNADA.almocoIni && ini < JORNADA.almocoFim) || !diaUtil(diaAlvo);
  D.ghost.classList.toggle("warn", fora);
  D.ghost.style.top = (ini - GRADE_INI) * PPM + "px";
  D.ghost.style.height = Math.max(22, (fimEf - ini) * PPM - 2) + "px";
  D.ghost.style.left = "2px"; D.ghost.style.width = "calc(100% - 4px)";
  D.ghost.querySelector(".t").textContent = `${hhmm(ini)}–${hhmm(fimEf)}${divide ? ", pausa no almoço" : ""}${continua ? ", continua no próximo dia útil" : ""}${fora ? ", fora do expediente" : ""}`;
  if (D.ghost.parentNode !== alvo.col) alvo.col.appendChild(D.ghost);
}, { passive: false });

function alvoEm(x, yv) {
  const tray = $("tray");
  if (tray) { const r = tray.getBoundingClientRect(); if (x >= r.left && x <= r.right && yv >= r.top && yv <= r.bottom) return { fila: true }; }
  for (const col of document.querySelectorAll(".ag-col")) {
    const r = col.getBoundingClientRect();
    if (x >= r.left && x <= r.right && yv >= r.top - 30 && yv <= r.bottom + 30) return { col, min: GRADE_INI + (yv - r.top) / PPM };
  }
  return {};
}

async function soltar(e) {
  if (!D) return;
  const d = D; D = null;
  clearTimeout(d.timer);
  if (!d.ativo) { if (!d.cancel && e.type === "pointerup") abrirFicha(d.c, ehAdmin()); return; }
  window.__arrastando = false;
  document.body.classList.remove("dragging");
  d.el.classList.remove("lifting");
  d.ghost?.remove();
  document.querySelectorAll(".ag-col.over, .tray.over").forEach((x) => x.classList.remove("over"));
  if (e.type === "pointercancel" || !d.dest) return;
  if (!ehAdmin()) {
    if (d.dest.fila) return;
    if (S.sobre?.modo === "rascunho") {
      if (d.modo === "resize") aplicarLocal(d.c, { duracao_min: d.dest.dur });
      else aplicarLocal(d.c, { agendado_para: emData(diasVisiveis()[d.dest.dia], d.dest.ini).toISOString(), auto_agendado: false });
      return renderAgenda();
    }
    if (d.modo !== "move") return;
    const nova = emData(diasVisiveis()[d.dest.dia], d.dest.ini).toISOString();
    if (d.c.agendado_para && new Date(nova).getTime() === new Date(d.c.agendado_para).getTime()) return;
    return sugerirPorArraste(d.c, nova);
  }
  let campos;
  if (d.dest.fila) {
    if (!d.c.agendado_para) return;
    campos = { agendado_para: null, auto_agendado: false };
  } else if (d.modo === "resize") {
    if (d.dest.dur === d.dur) return;
    campos = { duracao_min: d.dest.dur };
  } else {
    const dia = diasVisiveis()[d.dest.dia];
    const nova = emData(dia, d.dest.ini).toISOString();
    if (nova === (d.c.agendado_para && new Date(d.c.agendado_para).toISOString())) return;
    campos = { agendado_para: nova, auto_agendado: false };
  }
  Object.assign(d.c, campos); renderAgenda();
  const { error } = await sb.from("chamados").update(campos).eq("id", d.c.id);
  if (error) { toast("Não salvou: " + error.message); carregarPainel(); return; }
  toast(campos.duracao_min ? `Duração: ${duracao(campos.duracao_min * 60000)}` : campos.agendado_para ? `Marcado para ${CH.fmtCurto(campos.agendado_para)}` : "Voltou para a fila");
}
document.addEventListener("pointerup", soltar);
document.addEventListener("pointercancel", soltar);
document.addEventListener("keydown", (e) => {
  if (S.view === "agenda" && e.key === "Enter" && document.activeElement?.matches(".blk[tabindex], .titem")) {
    const c = S.chamados.find((x) => x.id === +document.activeElement.dataset.id); if (c) abrirFicha(c, ehAdmin());
  }
});
// dia de origem do bloco sendo esticado
function diaOrigDe(c) { const dias = diasVisiveis(); return dias.findIndex((d) => c.agendado_para && mesmoDia(d, new Date(c.agendado_para))); }

/* ---------- organizar por relevância ---------- */
function planejar(C, agora = new Date()) {
  const passo = (m) => Math.ceil(m / PASSO) * PASSO;
  const candidatos = C.filter((c) => c.status === "aberto" && (!c.agendado_para || c.auto_agendado))
    .sort((a, b) => pesoImp[a.importancia] - pesoImp[b.importancia] || new Date(a.criado_em) - new Date(b.criado_em));
  const ids = new Set(candidatos.map((c) => c.id));
  const horizonte = new Date(agora.getTime() + 60 * 864e5);
  const ocupados = [];
  for (const c of C) {
    if (!ativo(c) || ids.has(c.id)) continue;
    const dur = (c.duracao_min || 30) * 60000;
    const ini = c.status === "em_andamento" && c.iniciado_em ? new Date(c.iniciado_em) : c.agendado_para ? new Date(c.agendado_para) : null;
    const blocoDe = (d) => (c.compromisso ? [[d.getTime(), d.getTime() + (c.duracao_min || 30) * 60000]] : segMs(d, c.duracao_min || 30));
    if (ini) ocupados.push(...blocoDe(ini));
    for (const p of projecoes(c, horizonte)) ocupados.push(...blocoDe(p));
  }
  const plano = [], semLugar = [];
  for (const c of candidatos) {
    const dur = (c.duracao_min || 30) * 60000;
    let achou = null;
    const durMin = c.duracao_min || 30;
    for (let i = 0; i < 60 && achou == null; i++) {
      const dia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + i);
      if (!diaUtil(dia)) continue;
      let t = i === 0 ? Math.max(JORNADA.ini, passo(minDoDia(agora))) : JORNADA.ini;
      while (true) {
        if (t >= JORNADA.almocoIni && t < JORNADA.almocoFim) t = JORNADA.almocoFim;
        if (t >= JORNADA.fim) break;
        const sg = segDias(emData(dia, t), durMin), cabe = sg[sg.length - 1][1] <= emData(dia, JORNADA.fim).getTime() || durMin > capacidadeDia();
        let mx = null;
        for (const [xa, ya] of sg) {
          for (const [o1, o2] of ocupados) if (o1 < ya && o2 > xa) mx = Math.max(mx ?? o2, o2);
        }
        if (mx == null && cabe) { achou = emData(dia, t).getTime(); break; }
        if (mx == null) break;
        const fimConf = new Date(mx);
        t = mesmoDia(fimConf, dia) ? passo(minDoDia(fimConf)) : JORNADA.fim;
      }
    }
    if (achou == null) { semLugar.push(c); continue; }
    ocupados.push(...segMs(new Date(achou), durMin));
    plano.push({ c, quando: new Date(achou) });
  }
  return { plano, semLugar };
}

async function organizar() {
  const { plano, semLugar } = planejar(S.chamados);
  const mudar = plano.filter(({ c, quando }) => !c.agendado_para || new Date(c.agendado_para).getTime() !== quando.getTime() || !c.auto_agendado);
  if (!plano.length) return toast(semLugar.length ? "Não há horário livre para a fila nos próximos 60 dias." : "A fila está vazia.");
  if (!mudar.length) return toast("A agenda já está organizada.");
  const ok = confirm(
    `Encaixar ${mudar.length} chamado${mudar.length > 1 ? "s" : ""} nos horários livres, do mais urgente para o menos urgente?\n\n` +
    `Ficam onde estão: os que você posicionou à mão, os que têm data marcada por quem pediu, os que se repetem e os que estão em andamento.`);
  if (!ok) return;
  $("agOrganizar").disabled = true;
  const res = await Promise.all(mudar.map(({ c, quando }) => sb.from("chamados").update({ agendado_para: quando.toISOString(), auto_agendado: true }).eq("id", c.id)));
  $("agOrganizar").disabled = false;
  const erros = res.filter((r) => r.error);
  await carregarPainel();
  toast(erros.length ? `${mudar.length - erros.length} organizados, ${erros.length} com erro` : `${mudar.length} chamado${mudar.length > 1 ? "s" : ""} organizado${mudar.length > 1 ? "s" : ""}${semLugar.length ? `, ${semLugar.length} sem horário livre` : ""}`);
  const primeiro = mudar.map((m) => m.quando).sort((a, b) => a - b)[0];
  if (primeiro && !diasVisiveis().some((d) => mesmoDia(d, primeiro))) { AG.ref = new Date(primeiro); renderAgenda(); }
}

/* ---------- espaço dividido na diagonal ---------- */
function parearDivididos(itens) {
  const usados = new Set(), pares = [];
  const sobrepoe = (x, z) => x.ini < z.fim && x.fim > z.ini;
  for (const d of itens.filter((i) => !i.proj && i.c.status === "concluido")) {
    const ativos = itens.filter((i) => i !== d && !i.proj && ativo(i.c) && !usados.has(i) && sobrepoe(i, d));
    if (ativos.length !== 1) continue;
    const a = ativos[0];
    if (itens.some((o) => o !== a && o !== d && !o.proj && (sobrepoe(o, a) || sobrepoe(o, d)))) continue;
    usados.add(a); usados.add(d);
    pares.push({ d, a });
  }
  return { pares, resto: itens.filter((i) => !usados.has(i)) };
}

function blocoDividido(it, y) {
  const { d, a } = it.par, top = Math.max(0, y(it.ini)), h = Math.max(44, it.dur * PPM - 2), w = 100 / (it.lanes || 1);
  const tit = (c) => (c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c));
  const tri = (x, cls, txt) => {
    const c = x.c, t = CH.tipo[c.tipo];
    return `<div class="blk tri ${cls} ${cls === "fim" ? "done" : ""} ${c.importancia === "urgente" && ativo(c) ? "urg" : ""}" data-id="${c.id}" tabindex="0" role="button" style="--c:${t.cor}"
        title="${esc(`#${c.id} ${tit(c)} (${hhmm(x.inicio ?? x.ini)}–${hhmm(x.termino ?? x.fim)})${cls === "fim" ? ", concluída antes do previsto" : ""}`)}">
      <div class="blk-h">${meter(c.importancia)}<span class="t">${cls === "fim" ? "✓ " : ""}${esc(tit(c))}</span></div>
      <div class="blk-s num">${txt}</div>
    </div>`;
  };
  return `<div class="split" style="top:${top}px;height:${h}px;left:calc(${it.lane * w}% + 2px);width:calc(${w * (it.span || 1)}% - 4px)${it.z ? `;z-index:${it.z}` : ""}">
    ${tri(d, "fim", "concluída")}
    ${tri(a, "novo", `${hhmm(a.ini)}–${hhmm(a.fim)}`)}
    <svg class="diag" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="0" x2="100" y2="100" vector-effect="non-scaling-stroke"/></svg>
  </div>`;
}

/* ---------- feriados e folgas (só admin) ---------- */
function abrirFeriados() {
  const hoje = chaveDia(new Date());
  const lista = [...S.feriados.values()].filter((f) => f.data >= hoje);
  const fmt = (s) => new Date(s + "T12:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  $("sheetRoot").innerHTML = `
  <div class="scrim" id="scrim"></div>
  <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="ferT">
    <div class="sheet-head"><div class="band" style="--c:var(--ink)"><small>Dias sem expediente</small><h2 id="ferT">Feriados e folgas</h2></div>
      <button class="x" id="shX" aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      <p style="color:var(--muted);margin:0 0 16px">Nesses dias nada é marcado: o encaixe automático, o “Organizar” e a passagem do fim do dia pulam para o próximo dia útil, e as tarefas que se repetem vão para o dia útil seguinte.</p>
      <form id="fFer" class="panel" novalidate style="margin-bottom:18px">
        <div class="row2">
          <label class="field"><span>Data</span><input class="input" type="date" id="ferData" required /></label>
          <label class="field"><span>Tipo</span><select class="input" id="ferTipo"><option value="feriado">Feriado</option><option value="folga">Folga</option></select></label>
        </div>
        <label class="field"><span>Descrição</span><input class="input" id="ferDesc" maxlength="80" placeholder="Ex.: Aniversário da cidade, Folga da equipe" /></label>
        <label class="field" style="margin-bottom:12px"><span>Repetir até <small>(opcional, para folgas de vários dias seguidos)</small></span><input class="input" type="date" id="ferAte" /></label>
        <button class="btn">Incluir</button>
        <div id="ferMsg" role="alert"></div>
      </form>
      <b>Próximos</b>
      <div class="fer-lista">${lista.map((f) => `<div class="fer-item"><span class="num">${fmt(f.data)}</span><span>${f.tipo === "folga" ? "🏖" : "📅"} ${esc(f.descricao)}</span><button class="btn quiet sm" data-fer-del="${f.data}">Remover</button></div>`).join("") || '<p style="color:var(--muted)">Nenhum cadastrado.</p>'}</div>
    </div>
  </aside>`;
  $("scrim").onclick = fecharFicha; $("shX").onclick = fecharFicha;
  $("fFer").onsubmit = async (e) => {
    e.preventDefault();
    const ini = $("ferData").value, ate = $("ferAte").value || ini, desc = $("ferDesc").value.trim();
    const erro = (t) => ($("ferMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
    if (!ini) return erro("Escolha a data.");
    if (desc.length < 2) return erro("Escreva uma descrição.");
    if (ate < ini) return erro("A data final vem antes da inicial.");
    const linhas = [];
    for (let d = new Date(ini + "T12:00"); chaveDia(d) <= ate && linhas.length < 60; d.setDate(d.getDate() + 1)) linhas.push({ data: chaveDia(d), descricao: desc, tipo: $("ferTipo").value });
    const { error } = await sb.from("dias_sem_expediente").upsert(linhas);
    if (error) return erro(error.message);
    toast(linhas.length > 1 ? `${linhas.length} dias incluídos` : "Dia incluído");
    await carregarFeriados(); renderAgenda(); abrirFeriados();
  };
  document.querySelectorAll("[data-fer-del]").forEach((b) => (b.onclick = async () => {
    const { error } = await sb.from("dias_sem_expediente").delete().eq("data", b.dataset.ferDel);
    if (error) return toast("Não removeu: " + error.message);
    toast("Removido"); await carregarFeriados(); renderAgenda(); abrirFeriados();
  }));
}

/* ---------- atividade feita, lançada depois (só admin) ---------- */
function abrirAtividadeFeita(dia) {
  const d = dia || new Date();
  const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  $("sheetRoot").innerHTML = `
  <div class="scrim" id="scrim"></div>
  <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="amT">
    <div class="sheet-head"><div class="band band-manual" style="--c:var(--ink)"><small>Fica listrada na agenda e marcada como editada manualmente</small><h2 id="amT">Registrar atividade feita</h2></div>
      <button class="x" id="shX" aria-label="Fechar">✕</button></div>
    <form class="sheet-body" id="fAm" novalidate>
      <p style="color:var(--muted);margin:0 0 16px">Use para lançar algo que você fez e que não estava na agenda, por exemplo “Limpei o escritório”. O horário conta como tempo real trabalhado.</p>
      <label class="field"><span>O que foi feito</span><input class="input" id="amDesc" maxlength="300" placeholder="Ex.: Limpei o escritório" /></label>
      <div class="row2">
        <label class="field"><span>Tipo</span><select class="input" id="amTipo">${Object.entries(CH.tipo).map(([k, t]) => `<option value="${k}" ${k === "outros" ? "selected" : ""}>${t.icone} ${t.nome}</option>`).join("")}</select></label>
        <label class="field" id="amOutroBox"><span>Qual?</span><input class="input" id="amOutro" maxlength="80" placeholder="Ex.: Limpeza" /></label>
      </div>
      <div class="row2">
        <label class="field"><span>Dia</span><input class="input" type="date" id="amDia" value="${hoje}" max="${chaveDia(new Date())}" /></label>
        <div class="row2" style="gap:8px">
          <label class="field"><span>Início</span><input class="input" type="time" id="amIni" /></label>
          <label class="field"><span>Fim</span><input class="input" type="time" id="amFim" /></label>
        </div>
      </div>
      <button class="btn full" id="amOk">Registrar</button>
      <div id="amMsg" role="alert"></div>
    </form>
  </aside>`;
  $("scrim").onclick = fecharFicha; $("shX").onclick = fecharFicha; $("amDesc").focus();
  $("amTipo").onchange = () => $("amOutroBox").classList.toggle("hidden", $("amTipo").value !== "outros");
  $("fAm").onsubmit = async (e) => {
    e.preventDefault();
    const erro = (t) => ($("amMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
    const desc = $("amDesc").value.trim(), dia = $("amDia").value, ini = $("amIni").value, fim = $("amFim").value;
    if (!desc) return erro("Escreva o que foi feito.");
    if (!dia || !ini || !fim) return erro("Preencha o dia, o início e o fim.");
    const a = new Date(`${dia}T${ini}`), b = new Date(`${dia}T${fim}`);
    if (b <= a) return erro("O horário de fim precisa ser depois do início.");
    if (b > new Date(Date.now() + 5 * 60000)) return erro("Só dá para registrar atividades que já aconteceram.");
    $("amOk").disabled = true;
    const { error } = await sb.rpc("registrar_atividade_feita", {
      p_descricao: desc, p_tipo: $("amTipo").value, p_tipo_outro: $("amTipo").value === "outros" ? $("amOutro").value.trim() || null : null,
      p_inicio: a.toISOString(), p_fim: b.toISOString(),
    });
    $("amOk").disabled = false;
    if (error) return erro(error.message);
    fecharFicha();
    toast(`Registrado: ${ini}–${fim}, marcado como inserido depois`);
    AG.ref = a;
    await carregarPainel();
  };
}

/* ---------- bloquear horário (compromisso), só admin ---------- */
function abrirCompromisso() {
  const d = new Date(AG.ref);
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  $("sheetRoot").innerHTML = `
  <div class="scrim" id="scrim"></div>
  <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="cpT">
    <div class="sheet-head"><div class="band" style="--c:var(--ink)"><small>Ninguém é encaixado neste horário</small><h2 id="cpT">Bloquear horário</h2></div>
      <button class="x" id="shX" aria-label="Fechar">✕</button></div>
    <form class="sheet-body" id="fCp" novalidate>
      <p style="color:var(--muted);margin:0 0 16px">Para reuniões, ida ao banco, consultas ou qualquer horário seu. Os chamados que estiverem nesse intervalo são remanejados para o próximo horário livre.</p>
      <label class="field"><span>O que é</span><input class="input" id="cpDesc" maxlength="200" placeholder="Ex.: Reunião com o contador" /></label>
      <div class="row2">
        <label class="field"><span>Dia</span><input class="input" type="date" id="cpDia" value="${dia}" /></label>
        <div class="row2" style="gap:8px">
          <label class="field"><span>Início</span><input class="input" type="time" id="cpIni" /></label>
          <label class="field"><span>Fim</span><input class="input" type="time" id="cpFim" /></label>
        </div>
      </div>
      <label class="field"><span>Repetir</span><select class="input" id="cpRep">
        <option value="nenhuma">Não repete</option><option value="semanal">Toda semana, no mesmo dia</option>
        <option value="diaria">Todo dia útil</option><option value="mensal">Todo mês, no mesmo dia</option></select></label>
      <button class="btn full" id="cpOk">Bloquear horário</button>
      <div id="cpMsg" role="alert"></div>
    </form>
  </aside>`;
  $("scrim").onclick = fecharFicha; $("shX").onclick = fecharFicha; $("cpDesc").focus();
  $("fCp").onsubmit = async (e) => {
    e.preventDefault();
    const erro = (t) => ($("cpMsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
    const desc = $("cpDesc").value.trim(), dia = $("cpDia").value, ini = $("cpIni").value, fim = $("cpFim").value;
    if (!desc) return erro("Escreva o que é o compromisso.");
    if (!dia || !ini || !fim) return erro("Preencha o dia, o início e o fim.");
    const a = new Date(`${dia}T${ini}`), b = new Date(`${dia}T${fim}`);
    if (b <= a) return erro("O horário de fim precisa ser depois do início.");
    $("cpOk").disabled = true;
    const { data, error } = await sb.rpc("criar_compromisso", { p_descricao: desc, p_inicio: a.toISOString(), p_fim: b.toISOString(), p_repeticao: $("cpRep").value });
    $("cpOk").disabled = false;
    if (error) return erro(error.message);
    fecharFicha();
    toast(`Horário bloqueado: ${ini}–${fim}${data?.remanejados ? `, ${data.remanejados} chamado${data.remanejados > 1 ? "s remanejados" : " remanejado"}` : ""}`);
    AG.ref = a;
    await carregarPainel();
  };
}

/* ---------- tempo além do prazo (em vermelho) ----------
   Se o prazo do chamado cai dentro do bloco (ou antes dele), o trecho depois do prazo fica vermelho,
   com uma linha na hora do prazo e quanto passou. Vale na Agenda e na aba Histórico. */
function faixaPrazo(it) {
  const c = it.c;
  if (!c.prazo_em || c.compromisso || it.proj || !it.dia) return "";
  const p = new Date(c.prazo_em), d0 = inicioDia(it.dia).getTime();
  const pm = (p.getTime() - d0) / 60000;                 // minuto do dia em que vence (pode ser de outro dia)
  if (pm >= it.fim) return "";                            // o bloco termina antes do prazo
  // só pinta o que já passou de verdade: nada de vermelho num horário que ainda não chegou
  const agoraMin = (Date.now() - d0) / 60000;
  const de = Math.max(pm, it.ini), ate = Math.min(it.fim, agoraMin);
  if (ate <= de) return "";
  const topo = (de - it.ini) * PPM, altura = Math.max(3, (ate - de) * PPM);
  const passou = d0 + ate * 60000 - p.getTime();
  return `<div class="prazo-passou ${pm > it.ini ? "com-linha" : ""}" style="top:${topo}px;height:${altura}px" title="Prazo: ${CH.fmt(p)}">
    ${altura >= 15 ? `<span>+${duracao(passou)} além do prazo</span>` : ""}</div>`;
}
