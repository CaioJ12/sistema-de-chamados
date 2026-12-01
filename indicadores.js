/* ================= Indicadores: como os chamados estão sendo atendidos =================
   Visível para o administrador, a gerência e a diretoria. Só leitura; calcula tudo no navegador
   a partir dos chamados e dos trechos de trabalho real. */

const IND = { periodo: "30", cs: [], ss: [] };
const PERIODOS = [["30", "Últimos 30 dias"], ["90", "Últimos 90 dias"], ["mes", "Este mês"], ["passado", "Mês passado"]];

function periodoInd() {
  const agora = new Date(), y = agora.getFullYear(), m = agora.getMonth();
  if (IND.periodo === "mes") return { ini: new Date(y, m, 1), fim: agora };
  if (IND.periodo === "passado") return { ini: new Date(y, m - 1, 1), fim: new Date(y, m, 1) };
  return { ini: new Date(agora.getTime() - +IND.periodo * 864e5), fim: agora };
}

async function viewIndicadores() {
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Indicadores</h1><p>Como os chamados estão sendo atendidos. Compromissos não entram nas contas.</p></div></div>
  <div class="when mini ind-periodo" role="group" aria-label="Período">
    ${PERIODOS.map(([k, n]) => `<button type="button" data-p="${k}" aria-pressed="${k === IND.periodo}">${n}</button>`).join("")}
  </div>
  <div id="indCorpo"><div class="empty">Carregando…</div></div>
  <div id="vizTip" class="viz-tip" role="tooltip" hidden></div>`;
  document.querySelector(".ind-periodo").onclick = (e) => {
    const b = e.target.closest("button[data-p]"); if (!b) return;
    IND.periodo = b.dataset.p;
    document.querySelectorAll(".ind-periodo button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderIndicadores();
  };
  const desde = new Date(Date.now() - 130 * 864e5).toISOString();
  const [{ data: cs, error }, { data: ss }] = await Promise.all([
    sb.from("chamados").select("*").order("criado_em", { ascending: false }).limit(5000),
    sb.from("chamado_sessoes").select("*").gte("inicio", desde).order("inicio").limit(10000),
  ]);
  if (S.view !== "indicadores") return;
  if (error) return ($("indCorpo").innerHTML = `<div class="empty">${esc(error.message)}</div>`);
  IND.cs = cs || []; IND.ss = ss || [];
  renderIndicadores();
  ligarTooltip();
}

const mediana = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const fmtHoras = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h${m ? " " + String(m).padStart(2, "0") : ""}` : `${m} min`; };
const fmtDM = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const segundaDe = (d) => { const x = inicioDia(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

function renderIndicadores() {
  if ($("vizTip")) $("vizTip").hidden = true;
  const { ini, fim } = periodoInd(), agora = new Date();
  const dentro = (v) => v && new Date(v) >= ini && new Date(v) < fim;
  const trabalho = IND.cs.filter((c) => !c.compromisso);
  const concl = trabalho.filter((c) => c.status === "concluido" && dentro(c.concluido_em));
  const comPrazo = concl.filter((c) => c.prazo_em && !c.registrado_depois);
  const noPrazo = (c) => new Date(c.concluido_em) <= new Date(c.prazo_em);
  const qtdNoPrazo = comPrazo.filter(noPrazo).length;
  const pct = comPrazo.length ? Math.round((qtdNoPrazo / comPrazo.length) * 100) : null;
  const tempos = concl.filter((c) => !c.registrado_depois).map((c) => new Date(c.concluido_em) - new Date(c.criado_em));
  const med = mediana(tempos);
  const avs = concl.filter((c) => c.avaliacao_nota);
  const nota = avs.length ? avs.reduce((s, c) => s + c.avaliacao_nota, 0) / avs.length : null;
  // horas trabalhadas: trechos reais recortados no período
  const recorte = (s, a, b) => Math.max(0, Math.min(b, new Date(s.fim || agora).getTime()) - Math.max(a, new Date(s.inicio).getTime())) / 60000;
  const horasMin = IND.ss.reduce((t, s) => t + recorte(s, ini.getTime(), fim.getTime()), 0);
  const abertos = trabalho.filter((c) => ["aberto", "em_andamento", "pausado"].includes(c.status));
  const estourados = abertos.filter((c) => c.prazo_em && new Date(c.prazo_em) < agora).length;

  // semanas do período (segunda a domingo)
  const semanas = [];
  for (let d = segundaDe(ini); d < fim; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
    const a = Math.max(d.getTime(), ini.getTime()), b = Math.min(d.getTime() + 7 * 864e5, fim.getTime());
    const naSemana = (v) => new Date(v).getTime() >= a && new Date(v).getTime() < b;
    const cp = comPrazo.filter((c) => naSemana(c.concluido_em));
    semanas.push({ rotulo: fmtDM(new Date(a)), fimRot: fmtDM(new Date(b - 1)), bom: cp.filter(noPrazo).length, ruim: cp.filter((c) => !noPrazo(c)).length,
      horas: IND.ss.reduce((t, s) => t + recorte(s, a, b), 0) });
  }
  // tempo até concluir por tipo
  const porTipo = Object.keys(CH.tipo).map((k) => {
    const ts = concl.filter((c) => c.tipo === k && !c.registrado_depois).map((c) => new Date(c.concluido_em) - new Date(c.criado_em));
    return { k, nome: CH.tipo[k].nome, icone: CH.tipo[k].icone, med: mediana(ts), n: ts.length };
  }).filter((x) => x.n).sort((a, b) => b.med - a.med);
  // chamados abertos no período por setor de quem pediu
  const setores = {};
  trabalho.filter((c) => dentro(c.criado_em) && !c.registrado_depois).forEach((c) => { const k = c.cargo || "Sem setor"; setores[k] = (setores[k] || 0) + 1; });
  const porSetor = Object.entries(setores).map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n);

  const tile = (valor, rotulo, sub) => `<div class="ind-tile"><b class="num">${valor}</b><span>${rotulo}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const vazio = (t) => `<div class="ind-vazio">${t}</div>`;

  $("indCorpo").innerHTML = `
    <div class="ind-tiles">
      ${tile(pct == null ? "—" : pct + "%", "concluídos dentro do prazo", comPrazo.length ? `${qtdNoPrazo} de ${comPrazo.length}` : "nenhum concluído no período")}
      ${tile(med == null ? "—" : duracao(med), "da abertura à conclusão", med == null ? "" : "mediana")}
      ${tile(nota == null ? "—" : nota.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " ★", "nota das avaliações", avs.length ? `${avs.length} avaliaç${avs.length > 1 ? "ões" : "ão"}` : "nenhuma avaliação")}
      ${tile(fmtHoras(horasMin), "trabalhadas de fato", "trechos registrados")}
      ${tile(abertos.length, "em aberto agora", estourados ? `${estourados} com prazo estourado` : "nenhum com prazo estourado")}
    </div>
    <div class="ind-grid">
      ${painelGrafico("Concluídos por semana", "Dentro e fora do prazo, pela data em que foram concluídos.",
        semanas.some((s) => s.bom + s.ruim) ? barrasEmpilhadas(semanas) : vazio("Nenhum chamado com prazo foi concluído neste período."),
        ["Semana", "Dentro do prazo", "Fora do prazo"], semanas.map((s) => [`${s.rotulo} a ${s.fimRot}`, s.bom, s.ruim]),
        `<div class="viz-legenda"><span><i class="viz-sw bom"></i>Dentro do prazo</span><span><i class="viz-sw ruim"></i>Fora do prazo</span></div>`)}
      ${painelGrafico("Horas trabalhadas por semana", "Soma dos trechos entre Iniciar e Finalizar ou Pausar.",
        semanas.some((s) => s.horas) ? barrasSimples(semanas.map((s) => ({ rot: s.rotulo, v: s.horas, tip: `Semana de ${s.rotulo} a ${s.fimRot}: ${fmtHoras(s.horas)}`, txt: fmtHoras(s.horas) }))) : vazio("Nenhum trabalho registrado neste período."),
        ["Semana", "Horas"], semanas.map((s) => [`${s.rotulo} a ${s.fimRot}`, fmtHoras(s.horas)]))}
      ${painelGrafico("Tempo até concluir, por tipo", "Mediana da abertura à conclusão.",
        porTipo.length ? barrasDeitadas(porTipo.map((x) => ({ rot: `${x.icone} ${x.nome}`, v: x.med, txt: duracao(x.med), tip: `${x.nome}: ${duracao(x.med)} (${x.n} concluído${x.n > 1 ? "s" : ""})` }))) : vazio("Nenhum chamado concluído neste período."),
        ["Tipo", "Mediana", "Concluídos"], porTipo.map((x) => [x.nome, duracao(x.med), x.n]))}
      ${painelGrafico("Chamados abertos por setor", "Quem pediu, pelos chamados abertos no período.",
        porSetor.length ? barrasDeitadas(porSetor.map((x) => ({ rot: x.nome, v: x.n, txt: String(x.n), tip: `${x.nome}: ${x.n} chamado${x.n > 1 ? "s" : ""}` }))) : vazio("Nenhum chamado aberto neste período."),
        ["Setor", "Chamados"], porSetor.map((x) => [x.nome, x.n]))}
    </div>`;
}

function painelGrafico(titulo, sub, corpo, cab, linhas, legenda = "") {
  return `<section class="panel ind-graf" aria-label="${esc(titulo)}">
    <h2>${esc(titulo)}</h2><p class="ind-sub">${esc(sub)}</p>
    ${legenda}${corpo}
    ${linhas.length ? `<details class="ind-tab"><summary>Ver em tabela</summary>
      <table><thead><tr>${cab.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${linhas.map((l) => `<tr>${l.map((v) => `<td class="num">${esc(String(v))}</td>`).join("")}</tr>`).join("")}</tbody></table></details>` : ""}
  </section>`;
}

// colunas por semana: dentro do prazo embaixo, fora do prazo (listrado) em cima
function barrasEmpilhadas(semanas) {
  const max = Math.max(1, ...semanas.map((s) => s.bom + s.ruim));
  const passo = Math.ceil(semanas.length / 7);
  return `<div class="viz-cols" style="--n:${semanas.length}">${semanas.map((s, i) => {
    const tot = s.bom + s.ruim;
    return `<div class="viz-col" tabindex="0" data-tip="Semana de ${s.rotulo} a ${s.fimRot}: ${s.bom} dentro do prazo, ${s.ruim} fora">
      <span class="viz-val num">${tot || ""}</span>
      <div class="viz-pilha" style="height:calc((100% - 20px) * ${tot / max})">
        ${s.ruim ? `<i class="ruim" style="flex:${s.ruim}"></i>` : ""}${s.bom ? `<i class="bom" style="flex:${s.bom}"></i>` : ""}
      </div><span class="viz-rot num">${i % passo ? "" : s.rotulo}</span></div>`;
  }).join("")}</div>`;
}
function barrasSimples(itens) {
  const max = Math.max(1, ...itens.map((x) => x.v));
  const passo = Math.ceil(itens.length / 7);
  return `<div class="viz-cols" style="--n:${itens.length}">${itens.map((x, i) => `
    <div class="viz-col" tabindex="0" data-tip="${esc(x.tip)}">
      <span class="viz-val num">${x.v ? esc(x.txt) : ""}</span>
      <div class="viz-pilha" style="height:calc((100% - 20px) * ${x.v / max})">${x.v ? `<i class="uma" style="flex:1"></i>` : ""}</div><span class="viz-rot num">${i % passo ? "" : esc(x.rot)}</span></div>`).join("")}</div>`;
}
function barrasDeitadas(itens) {
  const max = Math.max(1, ...itens.map((x) => x.v));
  return `<div class="viz-linhas">${itens.map((x) => `
    <div class="viz-linha" tabindex="0" data-tip="${esc(x.tip)}">
      <span class="viz-rot">${esc(x.rot)}</span>
      <span class="viz-trilho"><i class="uma" style="width:${Math.max(2, (x.v / max) * 100)}%"></i></span>
      <span class="viz-val num">${esc(x.txt)}</span></div>`).join("")}</div>`;
}

// dica ao passar o mouse ou focar com o teclado
function ligarTooltip() {
  const corpo = $("indCorpo"), tip = $("vizTip"); if (!corpo || !tip) return;
  const mostrar = (e) => {
    const el = e.target.closest("[data-tip]");
    if (!el) { tip.hidden = true; return; }
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + "px";
  };
  corpo.addEventListener("mouseover", mostrar);
  corpo.addEventListener("focusin", mostrar);
  corpo.addEventListener("mouseleave", () => (tip.hidden = true));
  corpo.addEventListener("focusout", () => (tip.hidden = true));
  window.addEventListener("scroll", () => (tip.hidden = true), { passive: true });
}
