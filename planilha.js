// Monta o Excel da cópia semanal: abas de análise na frente (resumo, produtividade por dia e por semana,
// por tipo, por setor, chamados detalhados) e, no fim, os dados brutos de todas as tabelas (a cópia de segurança).
// Módulo sem dependências próprias: recebe o ExcelJS de quem chama (Deno na função, Node no teste).

const TIPOS = { pagamento: "Pagamento", a_receber: "A receber", cadastrar: "Cadastrar", ligar: "Ligar para", procurar: "Procurar", nfe: "NFe", outros: "Outros" };
const URG = { baixa: ["Baixa", "1F9D55"], media: ["Média", "E0A100"], alta: ["Alta", "EA6A0C"], urgente: ["Urgente", "D92D20"] };
const STATUS = { aberto: "Aberto", em_andamento: "Em andamento", pausado: "Pausado", concluido: "Concluído", cancelado: "Cancelado" };
const MOTIVOS = { ja_resolvido: "Já resolvido", obsoleto: "Obsoleto", outro: "Outro" };
const REP = { nenhuma: "", diaria: "Todo dia útil", semanal: "Toda semana", mensal: "Todo mês" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const EVENTOS = { iniciado: "Iniciado", finalizado: "Finalizado", aberto: "Aberto", status: "Status", agenda: "Agenda", importancia: "Urgência", nota: "Anotação", recorrencia: "Repetição",
  sugestao: "Sugestão", pausado: "Pausado", cancelado: "Cancelamento", devolutiva: "Devolutiva", avaliacao: "Avaliação", manual: "Editado manualmente", anexo: "Anexo" };

const H3 = 3 * 3600e3;                                     // Brasília = UTC−3 (sem horário de verão)
const ms = (v) => (v ? new Date(v).getTime() : null);
const brt = (v) => (v ? new Date(ms(v) - H3) : null);     // data com o "relógio" de Brasília, para a célula do Excel
const chave = (t) => new Date(t - H3).toISOString().slice(0, 10);
const dataDe = (k) => new Date(k + "T00:00:00Z");          // meia-noite de Brasília, em "relógio" de Brasília
const meiaNoite = (k) => Date.parse(k + "T03:00:00Z");     // instante real da meia-noite de Brasília
const somaDias = (k, n) => new Date(Date.parse(k + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const segunda = (k) => { const d = new Date(k + "T12:00:00Z").getUTCDay(); return somaDias(k, -((d + 6) % 7)); };
const minParaDia = (m) => m / 1440;                        // minutos → fração de dia (formato [h]:mm)
const mediana = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const hm = (t) => { const p = (v) => String(v).padStart(2, "0"); const d = new Date(t - H3); return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
const paraMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };

const COR = { tinta: "FF15181E", cinza: "FF646D7A", linha: "FFD9DDE3", zebra: "FFF6F7F8", bom: "FF1F9D55", ruim: "FFD92D20", aviso: "FFE0A100", barra: "FF2563EB" };

export async function montarPlanilha(ExcelJS, d) {
  const { chamados, eventos = [], sessoes, sugestoes = [], anexos = [], perfis = [], feriados, jornada, agora = new Date(), origem = "semanal" } = d;
  const o = { titulo: "Sistema de chamados: relatório da semana", subtitulo: null, periodos: null, diasDia: 90, semanas: 26, diasGrupo: 90,
    brutos: true, atividades: false, chamadosDesde: null, inicio: null, ...(d.opcoes || {}) };
  const agoraMs = agora.getTime(), hoje = chave(agoraMs);
  // dias antes de o.inicio (ex.: semana de integração) ficam fora de todas as contas
  const iniK = o.inicio ? String(o.inicio).slice(0, 10) : null, iniMs = iniK ? meiaNoite(iniK) : -Infinity;
  const valeK = (k) => !iniK || k >= iniK, vale = (v) => v && ms(v) >= iniMs;
  const jor = { ini: paraMin(jornada?.ini || "07:30"), fim: paraMin(jornada?.fim || "17:08"), ai: paraMin(jornada?.almoco_ini || "11:40"), af: paraMin(jornada?.almoco_fim || "12:40") };
  const capDia = jor.fim - jor.ini - (jor.af - jor.ai);
  const ferMap = Object.fromEntries((feriados || []).map((f) => [String(f.data).slice(0, 10), f]));
  const util = (k) => { const w = new Date(k + "T12:00:00Z").getUTCDay(); return w >= 1 && w <= 5 && !ferMap[k]; };
  const porId = Object.fromEntries(chamados.map((c) => [c.id, c]));
  const trabalho = chamados.filter((c) => !c.compromisso);

  // ---------- minutos trabalhados por dia (trechos reais, cortados na meia-noite) ----------
  const dia = {};
  const D = (k) => (dia[k] ||= { min: 0, iv: [], ini: null, fim: null, tarefas: new Set(), concl: 0, bom: 0, ruim: 0, novos: 0, depois: 0, trabConcl: [] });
  for (const s of sessoes) {
    const c = porId[s.chamado_id]; if (c?.compromisso) continue;
    let a = ms(s.inicio); const b = s.fim ? ms(s.fim) : agoraMs; if (!a || b <= a) continue;
    while (a < b) {
      const k = chave(a), corte = Math.min(b, meiaNoite(somaDias(k, 1)));
      if (!valeK(k)) { a = corte; continue; }
      const x = D(k); x.iv.push([a, corte]); x.tarefas.add(s.chamado_id);
      x.ini = x.ini == null ? a : Math.min(x.ini, a); x.fim = x.fim == null ? corte : Math.max(x.fim, corte);
      a = corte;
    }
  }
  // horas trabalhadas = tempo com alguma tarefa em andamento (trechos simultâneos contam uma vez só)
  for (const x of Object.values(dia)) {
    x.iv.sort((p, q) => p[0] - q[0]); let fimU = -Infinity;
    for (const [a, b] of x.iv) { if (b <= fimU) continue; x.min += (b - Math.max(a, fimU)) / 60000; fimU = b; }
  }
  const situacaoPrazo = (c) => {
    if (c.compromisso || c.registrado_depois || !c.prazo_em) return "Sem prazo";
    if (c.status === "concluido") return ms(c.concluido_em) <= ms(c.prazo_em) ? "Dentro do prazo" : "Fora do prazo";
    if (c.status === "cancelado") return "Cancelado";
    return ms(c.prazo_em) < agoraMs ? "Atrasado (em aberto)" : "No prazo (em aberto)";
  };
  for (const c of trabalho) {
    if (c.criado_em && !c.registrado_depois && vale(c.criado_em)) D(chave(ms(c.criado_em))).novos++;
    if (c.status === "concluido" && c.concluido_em && vale(c.concluido_em)) {
      const x = D(chave(ms(c.concluido_em)));
      if (c.registrado_depois) { x.depois++; continue; }
      x.concl++; const sp = situacaoPrazo(c);
      if (sp === "Dentro do prazo") x.bom++; else if (sp === "Fora do prazo") x.ruim++;
      if (c.trabalhado_min) x.trabConcl.push(c.trabalhado_min);
    }
  }

  // ---------- indicadores de um período (para o resumo) ----------
  const periodo = (ini, fim) => {
    ini = Math.max(ini, iniMs);
    const dentro = (v) => v && ms(v) >= ini && ms(v) < fim;
    const concl = trabalho.filter((c) => c.status === "concluido" && dentro(c.concluido_em) && !c.registrado_depois);
    const cp = concl.filter((c) => c.prazo_em), bom = cp.filter((c) => ms(c.concluido_em) <= ms(c.prazo_em)).length;
    const avs = concl.filter((c) => c.avaliacao_nota);
    let min = 0, cap = 0, diasTrab = 0;
    for (let k = chave(ini); meiaNoite(k) < fim; k = somaDias(k, 1)) { min += dia[k]?.min || 0; if (util(k)) cap += capDia; if (dia[k]?.min) diasTrab++; }
    return { concl: concl.length, cp: cp.length, bom, pct: cp.length ? bom / cp.length : null,
      med: mediana(concl.map((c) => ms(c.concluido_em) - ms(c.criado_em))), nota: avs.length ? avs.reduce((s, c) => s + c.avaliacao_nota, 0) / avs.length : null, navs: avs.length,
      min, cap, ocup: cap ? min / cap : null, novos: trabalho.filter((c) => dentro(c.criado_em) && !c.registrado_depois).length, diasTrab };
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = "Sistema de chamados"; wb.created = agora;

  // estilo comum das tabelas
  const tabela = (ws, colunas, linhas, opc = {}) => {
    ws.columns = colunas.map((c) => ({ header: c.t, key: c.k, width: c.w || 14, style: c.fmt ? { numFmt: c.fmt } : {} }));
    linhas.forEach((l) => ws.addRow(l));
    const cab = ws.getRow(1);
    cab.height = 30;
    cab.eachCell((cel) => {
      cel.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR.tinta } };
      cel.alignment = { vertical: "middle", wrapText: true };
    });
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: opc.travaColuna || 0 }];
    if (linhas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: linhas.length + 1, column: colunas.length } };
    for (let r = 2; r <= linhas.length + 1; r++) if (r % 2 === 1) ws.getRow(r).eachCell({ includeEmpty: true }, (cel) => { if (!cel.fill || cel.fill.type !== "pattern") cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR.zebra } }; });
    return ws;
  };
  const barra = (ws, ref, cor = COR.barra) => ws.addConditionalFormatting({ ref, rules: [{ type: "dataBar", cfvo: [{ type: "num", value: 0 }, { type: "max" }], color: { argb: cor }, gradient: false }] });
  const semaforoPct = (ws, ref) => ws.addConditionalFormatting({ ref, rules: [
    { type: "cellIs", operator: "greaterThanOrEqual", formulae: [0.9], style: { font: { color: { argb: COR.bom }, bold: true } } },
    { type: "cellIs", operator: "lessThan", formulae: [0.7], style: { font: { color: { argb: COR.ruim }, bold: true } } },
  ] });

  // ---------- Resumo ----------
  const iniSemana = meiaNoite(segunda(hoje));
  const iniMes = meiaNoite(hoje.slice(0, 8) + "01");
  const pers = (o.periodos || [{ nome: "Hoje", ini: meiaNoite(hoje), fim: agoraMs }, { nome: "Esta semana", ini: iniSemana, fim: agoraMs }, { nome: "Este mês", ini: iniMes, fim: agoraMs }])
    .map((p) => ({ nome: p.nome, ...periodo(p.ini, p.fim) }));
  const nP = pers.length;
  const abertos = trabalho.filter((c) => ["aberto", "em_andamento", "pausado"].includes(c.status));
  const estourados = abertos.filter((c) => c.prazo_em && ms(c.prazo_em) < agoraMs);
  const ult30 = Object.entries(dia).filter(([k]) => meiaNoite(k) >= iniMes).sort((a, b) => b[1].min - a[1].min);
  const rs = wb.addWorksheet("Resumo", { properties: { tabColor: { argb: COR.tinta } }, views: [{ showGridLines: false }] });
  rs.columns = [{ width: 38 }, ...pers.map(() => ({ width: 20 })), { width: 46 }];
  rs.addRow([o.titulo]).font = { bold: true, size: 16 };
  rs.addRow([o.subtitulo || `Gerado em ${brt(agora).toISOString().slice(0, 16).replace("T", " às ").replace(/^(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1")} · ${origem === "semanal" ? "automático (sexta-feira)" : "gerado à mão"}`]).font = { color: { argb: COR.cinza } };
  rs.addRow([`Horário de trabalho: ${jornada?.ini?.slice(0, 5) || "07:30"} às ${jornada?.fim?.slice(0, 5) || "17:08"}, almoço ${jornada?.almoco_ini?.slice(0, 5) || "11:40"}–${jornada?.almoco_fim?.slice(0, 5) || "12:40"} (${Math.floor(capDia / 60)} h ${capDia % 60} min úteis por dia)`]).font = { color: { argb: COR.cinza } };
  if (iniK) rs.addRow([`Contagem a partir de ${iniK.split("-").reverse().join("/")} (dias anteriores, de integração, ficam de fora)`]).font = { color: { argb: COR.cinza } };
  rs.addRow([]);
  const cabR = rs.addRow(["Indicador", ...pers.map((p) => p.nome), "Como é calculado"]);
  cabR.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR.tinta } }; });
  const linhaR = (nome, vals, como, fmt) => {
    const r = rs.addRow([nome, ...vals, como]);
    for (let j = 2; j <= nP + 1; j++) { if (fmt) r.getCell(j).numFmt = fmt; r.getCell(j).alignment = { horizontal: "right" }; }
    r.getCell(nP + 2).font = { color: { argb: COR.cinza }, size: 9 }; r.getCell(nP + 2).alignment = { wrapText: true };
    return r;
  };
  const cada = (f) => pers.map(f);
  linhaR("Horas trabalhadas", cada((p) => minParaDia(p.min)), "Tempo com alguma tarefa em andamento (trechos simultâneos contam uma vez)", "[h]:mm");
  linhaR("Horas disponíveis no expediente", cada((p) => minParaDia(p.cap)), "Dias úteis × horas úteis por dia (sem feriados e folgas)", "[h]:mm");
  const ocR = linhaR("Ocupação do expediente", cada((p) => p.ocup), "Horas trabalhadas ÷ horas disponíveis", "0%");
  linhaR("Dias com trabalho registrado", cada((p) => p.diasTrab), "Dias com pelo menos um trecho de trabalho");
  linhaR("Chamados novos", cada((p) => p.novos), "Abertos no período (sem compromissos)");
  linhaR("Chamados concluídos", cada((p) => p.concl), "Concluídos no período (sem atividades lançadas depois)");
  const pR = linhaR("Concluídos dentro do prazo", cada((p) => p.pct), pers.map((p) => `${p.nome}: ${p.bom} de ${p.cp}`).join(". "), "0%");
  linhaR("Da abertura à conclusão (mediana)", cada((p) => (p.med == null ? null : p.med / 864e5)), "Metade dos chamados levou menos que isso", "[h]:mm");
  linhaR("Nota média das avaliações", cada((p) => p.nota), pers.map((p) => `${p.nome}: ${p.navs} avaliação(ões)`).join(". "), "0.0");
  rs.addRow([]);
  const cabA = rs.addRow(["Agora", "Quantidade", ...Array(nP).fill("")]);
  cabA.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR.tinta } }; });
  rs.addRow(["Chamados em aberto", abertos.length]);
  const est = rs.addRow(["Com prazo estourado", estourados.length]);
  if (estourados.length) est.getCell(2).font = { bold: true, color: { argb: COR.ruim } };
  rs.addRow(["Na fila sem horário", abertos.filter((c) => !c.agendado_para).length]);
  if (ult30.length) rs.addRow(["Dia com mais horas (este mês)", `${dataDe(ult30[0][0]).toISOString().slice(0, 10).split("-").reverse().join("/")} · ${Math.floor(ult30[0][1].min / 60)} h ${String(Math.round(ult30[0][1].min % 60)).padStart(2, "0")}`]);
  rs.addRow([]);
  const cabI = rs.addRow(["Abas deste arquivo", ...Array(nP + 1).fill("")]);
  cabI.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR.tinta } }; });
  [["Produtividade por dia", `Cada dia dos últimos ${o.diasDia}: horas, ocupação, concluídos e prazo`], ["Produtividade por semana", `Total de horas e contas de cada semana (até ${o.semanas} semanas)`], ["Produtividade por mês", "Total de horas e contas de cada mês"],
    ["Por tipo", `Volume, prazo e horas por tipo de chamado (${o.diasGrupo} dias)`], ["Por setor", `Quem pede, quanto e com que resultado (${o.diasGrupo} dias)`],
    ["Chamados", o.chamadosDesde ? "Os chamados do período, com colunas legíveis e filtros" : "Todos os chamados, com colunas legíveis e filtros"],
    ...(o.atividades ? [["Atividades", "Tudo o que aconteceu com os chamados no período"], ["Tempo real", "Cada trecho de trabalho, com início, fim e duração"]] : []),
    ...(o.brutos ? [["Dados - …", "Tabelas completas do banco (cópia de segurança)"]] : [])]
    .forEach(([a, b]) => { const r = rs.addRow([a, ...Array(nP).fill(""), b]); r.getCell(nP + 2).font = { color: { argb: COR.cinza } }; });
  for (let j = 2; j <= nP + 1; j++) {
    const c = pR.getCell(j); if (c.value != null) c.font = { bold: true, color: { argb: c.value >= 0.9 ? COR.bom : c.value < 0.7 ? COR.ruim : COR.tinta } };
    ocR.getCell(j).font = { bold: true };
  }

  // ---------- Produtividade por dia ----------
  const linhasDia = [];
  for (let i = 0; i < o.diasDia; i++) {
    const k = somaDias(hoje, -i), x = dia[k], u = util(k);
    if (!valeK(k)) break;
    if (!u && !x?.min && !x?.concl) continue;
    const w = new Date(k + "T12:00:00Z").getUTCDay();
    const cap = u ? capDia : 0, cp = (x?.bom || 0) + (x?.ruim || 0);
    linhasDia.push({
      data: dataDe(k), sem: DIAS[w], sit: ferMap[k] ? `${ferMap[k].tipo === "folga" ? "Folga" : "Feriado"}: ${ferMap[k].descricao}` : u ? "Dia útil" : "Fim de semana",
      cap: minParaDia(cap), min: minParaDia(x?.min || 0), ocup: cap ? (x?.min || 0) / cap : null,
      ini: x?.ini ? hm(x.ini) : "", fim: x?.fim ? hm(x.fim) : "", tarefas: x?.tarefas.size || 0,
      novos: x?.novos || 0, concl: x?.concl || 0, bom: x?.bom || 0, ruim: x?.ruim || 0, pct: cp ? x.bom / cp : null,
      medTrab: x?.trabConcl.length ? minParaDia(x.trabConcl.reduce((s, v) => s + v, 0) / x.trabConcl.length) : null, depois: x?.depois || 0,
    });
  }
  const wd = tabela(wb.addWorksheet("Produtividade por dia", { properties: { tabColor: { argb: COR.barra } } }), [
    { t: "Data", k: "data", w: 12, fmt: "dd/mm/yyyy" }, { t: "Dia", k: "sem", w: 10 }, { t: "Situação", k: "sit", w: 22 },
    { t: "Horas disponíveis", k: "cap", w: 12, fmt: "[h]:mm" }, { t: "Horas trabalhadas", k: "min", w: 12, fmt: "[h]:mm" }, { t: "Ocupação", k: "ocup", w: 14, fmt: "0%" },
    { t: "Começou", k: "ini", w: 9 }, { t: "Terminou", k: "fim", w: 9 }, { t: "Tarefas trabalhadas", k: "tarefas", w: 11 },
    { t: "Chamados novos", k: "novos", w: 10 }, { t: "Concluídos", k: "concl", w: 11 }, { t: "Dentro do prazo", k: "bom", w: 10 }, { t: "Fora do prazo", k: "ruim", w: 10 },
    { t: "% no prazo", k: "pct", w: 10, fmt: "0%" }, { t: "Tempo trabalhado por concluído", k: "medTrab", w: 14, fmt: "[h]:mm" }, { t: "Atividades lançadas depois", k: "depois", w: 12 },
  ], linhasDia, { travaColuna: 1 });
  if (linhasDia.length) { const n = linhasDia.length + 1; barra(wd, `F2:F${n}`); barra(wd, `E2:E${n}`, "FF7A3FE0"); semaforoPct(wd, `N2:N${n}`);
    wd.addConditionalFormatting({ ref: `M2:M${n}`, rules: [{ type: "cellIs", operator: "greaterThan", formulae: [0], style: { font: { color: { argb: COR.ruim }, bold: true } } }] }); }

  // ---------- Produtividade por semana ----------
  const linhasSem = [], primeiroDia = Object.keys(dia).sort()[0] || hoje;
  for (let i = 0; i < o.semanas; i++) {
    const k0 = somaDias(segunda(hoje), -7 * i);
    if (k0 < segunda(primeiroDia) || (iniK && somaDias(k0, 6) < iniK)) break;                 // não lista semanas antes do primeiro registro
    let min = 0, cap = 0, concl = 0, bom = 0, ruim = 0, novos = 0, dt = 0; const tarefas = new Set();
    for (let j = 0; j < 7; j++) { const k = somaDias(k0, j), x = dia[k]; if (!valeK(k)) continue; if (util(k)) cap += capDia; if (!x) continue; min += x.min; concl += x.concl; bom += x.bom; ruim += x.ruim; novos += x.novos; if (x.min) dt++; x.tarefas.forEach((t) => tarefas.add(t)); }
    linhasSem.push({ sit: k0 === segunda(hoje) ? "Em andamento" : "Fechada", ini: dataDe(k0), fim: dataDe(somaDias(k0, 4)), cap: minParaDia(cap), min: minParaDia(min), ocup: cap ? min / cap : null, dt, media: dt ? minParaDia(min / dt) : null,
      tarefas: tarefas.size, novos, concl, bom, ruim, pct: bom + ruim ? bom / (bom + ruim) : null });
  }
  const wsem = tabela(wb.addWorksheet("Produtividade por semana", { properties: { tabColor: { argb: COR.barra } } }), [
    { t: "Semana (segunda)", k: "ini", w: 13, fmt: "dd/mm/yyyy" }, { t: "Até (sexta)", k: "fim", w: 12, fmt: "dd/mm/yyyy" }, { t: "Situação", k: "sit", w: 13 },
    { t: "Horas disponíveis", k: "cap", w: 12, fmt: "[h]:mm" }, { t: "Horas trabalhadas", k: "min", w: 12, fmt: "[h]:mm" }, { t: "Ocupação", k: "ocup", w: 14, fmt: "0%" },
    { t: "Dias com trabalho", k: "dt", w: 10 }, { t: "Média por dia trabalhado", k: "media", w: 12, fmt: "[h]:mm" }, { t: "Tarefas trabalhadas", k: "tarefas", w: 11 },
    { t: "Chamados novos", k: "novos", w: 10 }, { t: "Concluídos", k: "concl", w: 11 }, { t: "Dentro do prazo", k: "bom", w: 10 }, { t: "Fora do prazo", k: "ruim", w: 10 }, { t: "% no prazo", k: "pct", w: 10, fmt: "0%" },
  ], linhasSem);
  if (linhasSem.length) { const n = linhasSem.length + 1; barra(wsem, `F2:F${n}`); barra(wsem, `E2:E${n}`, "FF7A3FE0"); semaforoPct(wsem, `N2:N${n}`); }

  // ---------- Produtividade por mês ----------
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const linhasMes = [], mes0 = (iniK && iniK > primeiroDia ? iniK : primeiroDia).slice(0, 7);
  for (let m = hoje.slice(0, 7); m >= mes0; ) {
    let min = 0, cap = 0, concl = 0, bom = 0, ruim = 0, novos = 0, dt = 0; const tarefas = new Set();
    for (let k = m + "-01"; k.slice(0, 7) === m && k <= hoje; k = somaDias(k, 1)) {
      if (!valeK(k)) continue; const x = dia[k]; if (util(k)) cap += capDia; if (!x) continue;
      min += x.min; concl += x.concl; bom += x.bom; ruim += x.ruim; novos += x.novos; if (x.min) dt++; x.tarefas.forEach((t) => tarefas.add(t));
    }
    const sems = new Set(); for (let k = m + "-01"; k.slice(0, 7) === m && k <= hoje; k = somaDias(k, 1)) if (valeK(k) && util(k)) sems.add(segunda(k));
    linhasMes.push({ mes: `${MESES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`, sit: m === hoje.slice(0, 7) ? "Em andamento" : "Fechado", cap: minParaDia(cap), min: minParaDia(min), ocup: cap ? min / cap : null,
      dt, media: dt ? minParaDia(min / dt) : null, mediaSem: sems.size ? minParaDia(min / sems.size) : null, tarefas: tarefas.size, novos, concl, bom, ruim, pct: bom + ruim ? bom / (bom + ruim) : null });
    const [a, b] = m.split("-").map(Number); m = b === 1 ? `${a - 1}-12` : `${a}-${String(b - 1).padStart(2, "0")}`;
  }
  const wmes = tabela(wb.addWorksheet("Produtividade por mês", { properties: { tabColor: { argb: COR.barra } } }), [
    { t: "Mês", k: "mes", w: 18 }, { t: "Situação", k: "sit", w: 13 }, { t: "Horas disponíveis", k: "cap", w: 12, fmt: "[h]:mm" }, { t: "Horas trabalhadas", k: "min", w: 12, fmt: "[h]:mm" },
    { t: "Ocupação", k: "ocup", w: 14, fmt: "0%" }, { t: "Dias com trabalho", k: "dt", w: 10 }, { t: "Média por dia trabalhado", k: "media", w: 12, fmt: "[h]:mm" },
    { t: "Média por semana", k: "mediaSem", w: 12, fmt: "[h]:mm" }, { t: "Tarefas trabalhadas", k: "tarefas", w: 11 },
    { t: "Chamados novos", k: "novos", w: 10 }, { t: "Concluídos", k: "concl", w: 11 }, { t: "Dentro do prazo", k: "bom", w: 10 }, { t: "Fora do prazo", k: "ruim", w: 10 }, { t: "% no prazo", k: "pct", w: 10, fmt: "0%" },
  ], linhasMes);
  if (linhasMes.length) { const n = linhasMes.length + 1; barra(wmes, `E2:E${n}`); barra(wmes, `D2:D${n}`, "FF7A3FE0"); semaforoPct(wmes, `N2:N${n}`); }

  // ---------- Por tipo e por setor (90 dias) ----------
  const ini90 = Math.max(agoraMs - o.diasGrupo * 864e5, iniMs), em90 = (v) => v && ms(v) >= ini90;
  const minPorChamado = {};
  for (const s of sessoes) { if (!em90(s.inicio)) continue; const a = ms(s.inicio), b = s.fim ? ms(s.fim) : agoraMs; minPorChamado[s.chamado_id] = (minPorChamado[s.chamado_id] || 0) + Math.max(0, b - a) / 60000; }
  const agrupa = (chaveFn, nomeFn) => {
    const g = {};
    for (const c of trabalho) {
      const k = chaveFn(c), x = (g[k] ||= { nome: nomeFn(c), abertos: 0, concl: 0, bom: 0, cp: 0, canc: 0, min: 0, tempos: [], notas: [] });
      if (em90(c.criado_em) && !c.registrado_depois) x.abertos++;
      if (c.status === "cancelado" && em90(c.cancelado_em || c.atualizado_em)) x.canc++;
      if (c.status === "concluido" && em90(c.concluido_em) && !c.registrado_depois) {
        x.concl++; x.tempos.push(ms(c.concluido_em) - ms(c.criado_em)); if (c.avaliacao_nota) x.notas.push(c.avaliacao_nota);
        if (c.prazo_em) { x.cp++; if (ms(c.concluido_em) <= ms(c.prazo_em)) x.bom++; }
      }
      x.min += minPorChamado[c.id] || 0;
    }
    return Object.values(g).filter((x) => x.abertos || x.concl || x.min).sort((a, b) => b.abertos + b.concl - (a.abertos + a.concl)).map((x) => ({
      nome: x.nome, abertos: x.abertos, concl: x.concl, canc: x.canc, pct: x.cp ? x.bom / x.cp : null, min: minParaDia(x.min),
      porCh: x.concl ? minParaDia(x.min / Math.max(1, x.concl)) : null, med: x.tempos.length ? mediana(x.tempos) / 864e5 : null, nota: x.notas.length ? x.notas.reduce((s, v) => s + v, 0) / x.notas.length : null }));
  };
  const colsGrupo = (primeira) => [{ t: primeira, k: "nome", w: 20 }, { t: "Abertos", k: "abertos", w: 10 }, { t: "Concluídos", k: "concl", w: 11 }, { t: "Cancelados", k: "canc", w: 11 },
    { t: "% no prazo", k: "pct", w: 10, fmt: "0%" }, { t: "Horas trabalhadas", k: "min", w: 12, fmt: "[h]:mm" }, { t: "Horas por concluído", k: "porCh", w: 12, fmt: "[h]:mm" },
    { t: "Da abertura à conclusão (mediana)", k: "med", w: 16, fmt: "[h]:mm" }, { t: "Nota média", k: "nota", w: 10, fmt: "0.0" }];
  const porTipo = agrupa((c) => c.tipo, (c) => TIPOS[c.tipo] || c.tipo);
  const wt = tabela(wb.addWorksheet("Por tipo"), colsGrupo("Tipo"), porTipo);
  if (porTipo.length) { barra(wt, `B2:B${porTipo.length + 1}`); semaforoPct(wt, `E2:E${porTipo.length + 1}`); }
  const porSetor = agrupa((c) => c.cargo || "Sem setor", (c) => c.cargo || "Sem setor");
  const wsg = tabela(wb.addWorksheet("Por setor"), colsGrupo("Setor de quem pediu"), porSetor);
  if (porSetor.length) { barra(wsg, `B2:B${porSetor.length + 1}`); semaforoPct(wsg, `E2:E${porSetor.length + 1}`); }

  // ---------- Chamados (detalhado) ----------
  const desdeCh = o.chamadosDesde || iniK ? Math.max(o.chamadosDesde ? ms(o.chamadosDesde) : -Infinity, iniMs) : null;
  const linhasCh = chamados.filter((c) => !desdeCh || [c.criado_em, c.concluido_em, c.atualizado_em, c.cancelado_em].some((v) => v && ms(v) >= desdeCh)).sort((a, b) => ms(b.criado_em) - ms(a.criado_em)).map((c) => {
    const sp = situacaoPrazo(c), fimRef = c.status === "concluido" ? ms(c.concluido_em) : agoraMs;
    return { id: c.id, criado: brt(c.criado_em), nome: c.nome || "", setor: c.cargo || "", tipo: c.tipo === "outros" && c.tipo_outro ? c.tipo_outro : TIPOS[c.tipo] || c.tipo,
      urg: URG[c.importancia]?.[0] || c.importancia, status: STATUS[c.status] || c.status, obs: c.observacoes || "",
      ag: brt(c.agendado_para), dur: c.duracao_min ? minParaDia(c.duracao_min) : null, trab: c.trabalhado_min ? minParaDia(c.trabalhado_min) : null,
      inic: brt(c.iniciado_em), concl: brt(c.concluido_em), prazo: brt(c.prazo_em), sp,
      atraso: c.prazo_em && !c.compromisso && !c.registrado_depois && fimRef > ms(c.prazo_em) && c.status !== "cancelado" ? (fimRef - ms(c.prazo_em)) / 864e5 : null,
      ate: c.status === "concluido" && c.concluido_em ? (ms(c.concluido_em) - ms(c.criado_em)) / 864e5 : null,
      rep: REP[c.repeticao] || "", comp: c.compromisso ? "Sim" : "", depois: c.registrado_depois ? "Sim" : "",
      devol: c.devolutiva || "", nota: c.avaliacao_nota || null, coment: c.avaliacao_comentario || "",
      canc: c.cancelado_motivo ? MOTIVOS[c.cancelado_motivo] + (c.cancelado_detalhe ? ": " + c.cancelado_detalhe : "") : "" };
  });
  const wc = tabela(wb.addWorksheet("Chamados"), [
    { t: "Nº", k: "id", w: 7 }, { t: "Aberto em", k: "criado", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Pedido por", k: "nome", w: 18 }, { t: "Setor", k: "setor", w: 13 },
    { t: "Tipo", k: "tipo", w: 13 }, { t: "Urgência", k: "urg", w: 10 }, { t: "Status", k: "status", w: 13 }, { t: "Observações", k: "obs", w: 40 },
    { t: "Agendado para", k: "ag", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Duração prevista", k: "dur", w: 10, fmt: "[h]:mm" }, { t: "Tempo trabalhado", k: "trab", w: 11, fmt: "[h]:mm" },
    { t: "Iniciado em", k: "inic", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Concluído em", k: "concl", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Prazo", k: "prazo", w: 16, fmt: "dd/mm/yyyy hh:mm" },
    { t: "Situação do prazo", k: "sp", w: 19 }, { t: "Atraso", k: "atraso", w: 10, fmt: "[h]:mm" }, { t: "Da abertura à conclusão", k: "ate", w: 13, fmt: "[h]:mm" },
    { t: "Repete", k: "rep", w: 13 }, { t: "Compromisso", k: "comp", w: 11 }, { t: "Lançado depois", k: "depois", w: 10 },
    { t: "Devolutiva", k: "devol", w: 32 }, { t: "Nota", k: "nota", w: 7 }, { t: "Comentário da avaliação", k: "coment", w: 28 }, { t: "Motivo do cancelamento", k: "canc", w: 24 },
  ], linhasCh, { travaColuna: 1 });
  linhasCh.forEach((l, i) => {
    const r = wc.getRow(i + 2), cor = Object.values(URG).find((u) => u[0] === l.urg)?.[1];
    if (cor) { r.getCell("urg").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + cor } }; r.getCell("urg").font = { bold: true, color: { argb: "FFFFFFFF" } }; }
    const spc = r.getCell("sp");
    if (l.sp === "Fora do prazo" || l.sp === "Atrasado (em aberto)") spc.font = { bold: true, color: { argb: COR.ruim } };
    else if (l.sp === "Dentro do prazo") spc.font = { color: { argb: COR.bom } };
    r.getCell("obs").alignment = { wrapText: false };
  });

  // ---------- atividades e tempo real, legíveis (para compartilhar) ----------
  if (o.atividades) {
    const desdeA = Math.max(o.chamadosDesde ? ms(o.chamadosDesde) : 0, iniMs);
    const tituloDe = (c) => (c?.observacoes ? String(c.observacoes).split("\n")[0].slice(0, 120) : c ? TIPOS[c.tipo] || c.tipo : "");
    const evs = eventos.filter((e) => ms(e.criado_em) >= desdeA).sort((a, b) => ms(a.criado_em) - ms(b.criado_em))
      .map((e) => ({ quando: brt(e.criado_em), ch: e.chamado_id, tarefa: tituloDe(porId[e.chamado_id]), acao: EVENTOS[e.acao] || e.acao, det: e.detalhe || "", por: e.feito_por || "" }));
    tabela(wb.addWorksheet("Atividades"), [{ t: "Data e hora", k: "quando", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Chamado", k: "ch", w: 9 }, { t: "Tarefa", k: "tarefa", w: 36 },
      { t: "Atividade", k: "acao", w: 16 }, { t: "Detalhe", k: "det", w: 50 }, { t: "Por", k: "por", w: 18 }], evs);
    const ses = sessoes.filter((x) => ms(x.inicio) >= desdeA).sort((a, b) => ms(a.inicio) - ms(b.inicio)).map((x) => {
      const c = porId[x.chamado_id], b = x.fim ? ms(x.fim) : agoraMs;
      return { ch: x.chamado_id, tarefa: tituloDe(c), nome: c?.nome || "", ini: brt(x.inicio), fim: x.fim ? brt(x.fim) : "Em andamento", dur: minParaDia((b - ms(x.inicio)) / 60000), manual: x.manual ? "Sim" : "" };
    });
    const wr = tabela(wb.addWorksheet("Tempo real"), [{ t: "Chamado", k: "ch", w: 9 }, { t: "Tarefa", k: "tarefa", w: 36 }, { t: "Pedido por", k: "nome", w: 18 },
      { t: "Início", k: "ini", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Fim", k: "fim", w: 16, fmt: "dd/mm/yyyy hh:mm" }, { t: "Duração", k: "dur", w: 10, fmt: "[h]:mm" }, { t: "Ajustado à mão", k: "manual", w: 12 }], ses);
    if (ses.length) barra(wr, `F2:F${ses.length + 1}`, "FF7A3FE0");
  }

  // ---------- dados brutos (cópia de segurança) ----------
  if (o.brutos) {
  const datas = new Set(["criado_em", "atualizado_em", "agendado_para", "iniciado_em", "concluido_em", "cancelado_em", "avaliado_em", "prazo_em", "repeticao_ate", "inicio", "fim", "decidido_em", "novo_agendado_para", "lembrete_para"]);
  for (const [nome, linhas] of [["Dados - Chamados", chamados], ["Dados - Histórico", eventos], ["Dados - Tempo real", sessoes], ["Dados - Sugestões", sugestoes],
    ["Dados - Anexos", anexos], ["Dados - Pessoas", perfis], ["Dados - Feriados e folgas", feriados]]) {
    const ws = wb.addWorksheet(nome, { properties: { tabColor: { argb: "FF9AA1AB" } } });
    const cols = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
    if (!cols.length) { ws.addRow(["(vazio)"]); continue; }
    tabela(ws, cols.map((k) => ({ t: k, k, w: datas.has(k) ? 17 : Math.min(40, Math.max(10, k.length + 2)), fmt: datas.has(k) ? "dd/mm/yyyy hh:mm" : undefined })),
      linhas.map((l) => Object.fromEntries(cols.map((k) => { const v = l[k]; return [k, datas.has(k) ? brt(v) : Array.isArray(v) ? v.join(",") : v && typeof v === "object" ? JSON.stringify(v) : v]; }))));
  }
  }
  return await wb.xlsx.writeBuffer();
}
