/* ================= Histórico da agenda (tempo real) =================
   Mostra o que de fato aconteceu: cada bloco preenchido é um trecho real em que a tarefa foi trabalhada
   (de "Iniciar"/"Retomar" até "Pausar"/"Finalizar"), no dia e na hora reais. Só leitura. */

const HG = { modo: null, ref: new Date(), sessoes: [] };

function hgDias() {
  const r = inicioDia(HG.ref);
  if (HG.modo === "dia") return [r];
  const seg = new Date(r); seg.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return [0, 1, 2, 3, 4].map((i) => new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + i));
}
function hgMover(n) {
  if (HG.modo === "semana") { HG.ref.setDate(HG.ref.getDate() + 7 * n); return; }
  do { HG.ref.setDate(HG.ref.getDate() + n); } while (!ehUtil(HG.ref));
}

function viewHistorico() {
  if (!HG.modo) HG.modo = matchMedia("(max-width: 760px)").matches ? "dia" : "semana";
  $("view").innerHTML = `
  <div class="ag-top">
    <div class="ag-nav">
      <button class="btn quiet sm" id="hgPrev" aria-label="Anterior">‹</button>
      <button class="btn quiet sm" id="hgHoje">Hoje</button>
      <button class="btn quiet sm" id="hgNext" aria-label="Próximo">›</button>
      <h1 id="hgTitulo"></h1>
    </div>
    <div class="ag-acts">
      <div class="when mini" id="hgModo" role="group" aria-label="Visualização">
        <button type="button" data-m="dia">Dia</button><button type="button" data-m="semana">Semana</button>
      </div>
    </div>
  </div>
  <p class="hg-resumo" id="hgResumo">Carregando…</p>
  <div class="ag-grid-box"><div id="hgGrid"></div></div>`;
  $("hgPrev").onclick = () => { hgMover(-1); carregarHistorico(); };
  $("hgNext").onclick = () => { hgMover(1); carregarHistorico(); };
  $("hgHoje").onclick = () => { HG.ref = new Date(); if (!ehUtil(HG.ref) && HG.modo === "dia") hgMover(-1); carregarHistorico(); };
  $("hgModo").onclick = (e) => { const b = e.target.closest("button"); if (b) { HG.modo = b.dataset.m; carregarHistorico(); } };
  $("hgGrid").onclick = (e) => {
    const b = e.target.closest(".blk[data-id]"); if (!b) return;
    const c = S.chamados.find((x) => x.id === +b.dataset.id); if (c) abrirFicha(c, ehAdmin());
  };
  $("hgGrid").onkeydown = (e) => { if (e.key === "Enter" && e.target.matches(".blk[data-id]")) e.target.click(); };
  carregarHistorico();
}

async function carregarHistorico() {
  const dias = hgDias(), ini = dias[0], fim = new Date(dias[dias.length - 1].getTime() + 864e5);
  if (!S.chamados.length) { const { data } = await sb.from("chamados").select("*").limit(3000); S.chamados = data || []; }
  const { data, error } = await sb.from("chamado_sessoes").select("*")
    .lt("inicio", fim.toISOString()).or(`fim.is.null,fim.gte.${ini.toISOString()}`).order("inicio");
  if (S.view !== "historico") return;
  if (error) { $("hgResumo").textContent = error.message; return; }
  HG.sessoes = data || [];
  renderHistorico();
}

function renderHistorico() {
  const dias = hgDias(), hoje = new Date();
  document.querySelectorAll("#hgModo button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === HG.modo));
  const fmtD = (d, o) => d.toLocaleDateString("pt-BR", o);
  $("hgTitulo").textContent = HG.modo === "dia"
    ? fmtD(dias[0], { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (x) => x.toUpperCase())
    : `${fmtD(dias[0], { day: "numeric" })} a ${fmtD(dias[4], { day: "numeric", month: "long" })}`;

  // recorta cada trecho real no dia em que aconteceu
  const porDia = dias.map((dia) => {
    const d0 = inicioDia(dia).getTime(), d1 = d0 + 864e5, itens = [];
    for (const s of HG.sessoes) {
      const a = new Date(s.inicio).getTime(), b = s.fim ? new Date(s.fim).getTime() : Date.now();
      if (b <= d0 || a >= d1) continue;
      const c = S.chamados.find((x) => x.id === s.chamado_id); if (!c) continue;
      const ini = minDoDia(new Date(Math.max(a, d0))), fim = b >= d1 ? 24 * 60 : minDoDia(new Date(b)) + new Date(b).getSeconds() / 60;
      itens.push({ c, dia, ini, fim: Math.max(fim, ini + 1), dur: Math.max(fim - ini, 1), aberta: !s.fim, manual: !!s.manual || !!c.registrado_depois, ms: Math.min(b, d1) - Math.max(a, d0) });
    }
    return itens;
  });

  // a grade cresce se houve trabalho fora do horário normal
  const todos = porDia.flat();
  const gIni = Math.min(GRADE_INI, ...todos.map((i) => Math.floor(i.ini / 60) * 60));
  const gFim = Math.max(GRADE_FIM, ...todos.map((i) => Math.ceil(i.fim / 60) * 60));
  const y = (m) => (m - gIni) * PPM, altura = (gFim - gIni) * PPM;
  const horas = []; for (let m = Math.ceil(gIni / 60) * 60; m <= gFim; m += 60) horas.push(m);

  const totalMs = todos.reduce((s, i) => s + i.ms, 0), tarefas = new Set(todos.map((i) => i.c.id)).size;
  $("hgResumo").innerHTML = todos.length
    ? `Tempo real trabalhado ${HG.modo === "dia" ? "no dia" : "na semana"}: <b>${duracao(totalMs)}</b>, em ${tarefas} tarefa${tarefas > 1 ? "s" : ""}. Cada bloco colorido é o horário em que a tarefa foi de fato trabalhada.`
    : `Nenhum trabalho registrado ${HG.modo === "dia" ? "neste dia" : "nesta semana"}. O tempo real é gravado quando alguém clica em Iniciar, Pausar, Retomar e Finalizar.`;
  // avaliações de quem pediu, dos chamados concluídos no período
  const p0 = dias[0].getTime(), p1 = dias[dias.length - 1].getTime() + 864e5;
  const avs = S.chamados.filter((c) => c.avaliacao_nota && c.concluido_em && +new Date(c.concluido_em) >= p0 && +new Date(c.concluido_em) < p1);
  if (avs.length) {
    const media = avs.reduce((s, c) => s + c.avaliacao_nota, 0) / avs.length;
    $("hgResumo").innerHTML += ` <span class="hg-aval">Avaliação média: <b>${media.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ★</b> (${avs.length} avaliaç${avs.length > 1 ? "ões" : "ão"})</span>`;
  }

  const colunas = dias.map((dia, di) => {
    const itens = porDia[di];
    faixas(itens, !ehAdmin());
    const ms = itens.reduce((s, i) => s + i.ms, 0), ehHoje = mesmoDia(dia, hoje);
    const li = JORNADA.almocoIni, lf = JORNADA.almocoFim;
    return `
      <div class="ag-col ${ehHoje ? "today" : ""}" style="grid-column:${di + 2};grid-row:2;height:${altura}px">
        <div class="ag-off" style="top:0;height:${Math.max(0, y(JORNADA.ini))}px"></div>
        <div class="ag-lunch" style="top:${y(li)}px;height:${(lf - li) * PPM}px"><span>Almoço</span></div>
        <div class="ag-off" style="top:${y(JORNADA.fim)}px;bottom:0"></div>
        ${ehHoje && minDoDia(hoje) >= gIni && minDoDia(hoje) <= gFim ? `<div class="ag-now" style="top:${y(minDoDia(hoje))}px"></div>` : ""}
        ${itens.map((it) => blocoHistorico(it, y)).join("")}
      </div>
      <div class="ag-dh ${ehHoje ? "today" : ""}" style="grid-column:${di + 2};grid-row:1">
        <span>${fmtD(dia, { weekday: "short" }).replace(".", "")}</span><b>${dia.getDate()}</b>
        <small class="hg-tot num">${ms ? duracao(ms) : "—"}</small>
      </div>`;
  });

  $("hgGrid").className = "ag-grid";
  $("hgGrid").style.gridTemplateColumns = `52px repeat(${dias.length}, minmax(0, 1fr))`;
  $("hgGrid").innerHTML = `
    <div class="ag-corner" style="grid-column:1;grid-row:1"></div>
    <div class="ag-hours" style="grid-column:1;grid-row:2;height:${altura}px">
      ${horas.map((m) => `<span style="top:${y(m)}px">${hhmm(m)}</span>`).join("")}
    </div>
    <div class="ag-lines" style="grid-column:2 / -1;grid-row:2;height:${altura}px">${horas.map((m) => `<i style="top:${y(m)}px"></i>`).join("")}</div>
    ${colunas.join("")}`;
}

function blocoHistorico(it, y) {
  const c = it.c, t = CH.tipo[c.tipo], top = Math.max(0, y(it.ini)), h = Math.max(12, it.dur * PPM - 1);
  const titulo = c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c);
  const w = 100 / (it.lanes || 1);
  const ini = hhmm(Math.floor(it.ini)), fim = it.aberta ? "agora" : hhmm(Math.min(Math.floor(it.fim), 24 * 60 - 1));
  return `<div class="blk real ${it.aberta ? "aberta" : ""} ${it.manual ? "manual" : ""} ${h < 34 ? "tiny" : ""}${it.cascata ? " cascata" : ""}" data-id="${c.id}" tabindex="0" role="button"
      style="--c:${t.cor};top:${top}px;height:${h}px;left:calc(${it.lane * w}% + 2px);width:calc(${w * (it.span || 1)}% - 4px)${it.z ? `;z-index:${it.z}` : ""}"
      title="${esc(`#${c.id} ${titulo}: trabalhado de ${ini} a ${fim} (${duracao(it.ms)})${c.nome ? ", pedido por " + c.nome : ""}`)}">
    <div class="blk-h">${meter(c.importancia)}<span class="t">${it.aberta ? "▶ " : ""}${esc(titulo)}</span></div>
    <div class="blk-s num">${ini}–${fim}, ${duracao(it.ms)}</div>
    ${faixaPrazo(it)}
  </div>`;
}
