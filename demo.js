/* =====================================================================
   MODO DEMONSTRAÇÃO
   Um "banco de mentira" que roda inteiro no navegador, com dados fictícios.
   Ele imita só o pedaço do Supabase que o site usa (tabelas, funções RPC,
   login e arquivos), para que dê para navegar no GitHub Pages sem servidor.
   Nada aqui é enviado para lugar nenhum: recarregou a página, tudo volta ao início.
   ===================================================================== */
(function () {
  if (!window.CHAMADOS_CONFIG || !window.CHAMADOS_CONFIG.demo) return;

  // horário de trabalho da demonstração (muda em Minha conta → Horário de trabalho)
  let TZ_ALMOCO = [11 * 60 + 40, 12 * 60 + 40], INI = 7 * 60 + 30, FIM = 17 * 60 + 8;
  const hhmmss = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
  const emMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
  const agora = () => new Date();
  const iso = (d) => new Date(d).toISOString();
  const chaveDia = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const minDia = (d) => d.getHours() * 60 + d.getMinutes();
  const noDia = (dia, min) => new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), Math.floor(min / 60), min % 60);
  const peso = { urgente: 4, alta: 3, media: 2, baixa: 1 };
  const PRAZO_H = { urgente: 2, alta: 24, media: 72, baixa: 168 };
  // prazo: tarefas que se repetem e datas escolhidas por quem pediu contam do horário marcado; a fila conta da abertura
  const prazoDe = (c) => {
    if (c.compromisso || c.registrado_depois) return null;
    const base = c.agendado_para && (c.repeticao !== "nenhuma" || c.origem_id || !c.auto_agendado)
      ? Math.max(new Date(c.criado_em).getTime(), new Date(c.agendado_para).getTime()) : new Date(c.criado_em).getTime();
    // soma minutos a partir de um horário sem contar o almoço daquele dia
    const semAlmoco = (ms, min) => {
      const t = new Date(ms), m0 = t.getHours() * 60 + t.getMinutes(), alm = TZ_ALMOCO[1] - TZ_ALMOCO[0];
      return ms + (min + (m0 < TZ_ALMOCO[0] && m0 + min > TZ_ALMOCO[0] ? alm : 0)) * 60000;
    };
    const h = PRAZO_H[c.importancia];
    const janela = h <= 8 ? semAlmoco(base, h * 60) : base + h * 3600e3;
    // nunca antes de dar tempo de fazer a tarefa
    return iso(Math.max(janela, semAlmoco(base, Math.max(0, c.duracao_min || 0))));
  };
  let seq = 200, seqEv = 1000, seqSes = 1;

  /* ---------------- dados fictícios ---------------- */
  const PESSOAS = [
    { id: "u-ana", nome: "Ana Ribeiro", cargo: "Financeiro", email: "ana@exemplo.com", papel: "admin", situacao: "ativo", criado_em: iso(Date.now() - 40 * 864e5) },
    { id: "u-bruno", nome: "Bruno Costa", cargo: "Gerência", email: "bruno@exemplo.com", papel: "solicitante", situacao: "ativo", criado_em: iso(Date.now() - 39 * 864e5) },
    { id: "u-carla", nome: "Carla Mendes", cargo: "Comercial", email: "carla@exemplo.com", papel: "solicitante", situacao: "ativo", criado_em: iso(Date.now() - 30 * 864e5) },
    { id: "u-diego", nome: "Diego Alves", cargo: "Operacional", email: "diego@exemplo.com", papel: "solicitante", situacao: "ativo", criado_em: iso(Date.now() - 20 * 864e5) },
    { id: "u-elisa", nome: "Elisa Rocha", cargo: "Jurídico", email: "elisa@exemplo.com", papel: "solicitante", situacao: "ativo", criado_em: iso(Date.now() - 10 * 864e5) },
  ];
  const pessoa = (id) => PESSOAS.find((p) => p.id === id);

  const FERIADOS = [
    ["2026-12-25", "Natal"], ["2027-01-01", "Confraternização Universal"], ["2027-02-08", "Carnaval"], ["2027-02-09", "Carnaval"],
    ["2027-03-26", "Sexta-feira Santa"], ["2027-04-21", "Tiradentes"], ["2027-05-01", "Dia do Trabalho"], ["2027-05-27", "Corpus Christi"],
    ["2027-09-07", "Independência"], ["2027-10-12", "Nossa Senhora Aparecida"], ["2027-11-02", "Finados"], ["2027-11-15", "Proclamação da República"],
    ["2027-11-20", "Consciência Negra"], ["2027-12-25", "Natal"],
  ].map(([data, descricao]) => ({ data, descricao, tipo: "feriado", criado_em: iso(Date.now()) }));

  const DB = { perfis: PESSOAS, chamados: [], chamado_eventos: [], chamado_sessoes: [], sugestoes: [], dias_sem_expediente: FERIADOS, chamado_anexos: [], push_inscricoes: [] };
  const ehDiaUtil = (d) => d.getDay() >= 1 && d.getDay() <= 5 && !DB.dias_sem_expediente.some((f) => f.data === chaveDia(d));

  // segunda-feira da semana atual (no fim de semana, a próxima)
  const hoje = agora();
  const seg = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - ((hoje.getDay() + 6) % 7) + (hoje.getDay() === 6 || hoje.getDay() === 0 ? 7 : 0));
  const quando = (d, h, m) => new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + d, h, m);

  const evento = (chamado_id, acao, detalhe, feito_por, em = agora()) =>
    DB.chamado_eventos.push({ id: seqEv++, chamado_id, acao, detalhe, feito_por, criado_em: iso(em) });

  const MODELOS = [
    [0, 8, 0, 30, "pagamento", "urgente", "Pagar boleto da energia (vence hoje)", "u-carla", "Boleto pago, comprovante enviado no seu e-mail."],
    [0, 9, 0, 60, "nfe", "alta", "Emitir NFe do pedido 4471 (Mercado Bom Preço)", "u-carla", "NFe 1.284 emitida e enviada ao cliente."],
    [0, 10, 30, 45, "ligar", "media", "Ligar para o contador sobre a guia do DAS", "u-diego"],
    [0, 14, 0, 30, "a_receber", "media", "Cobrar cliente Silva & Filhos (fatura 0932)", "u-carla", null, { repeticao: "semanal", repeticao_dias: [1, 3] }],
    [1, 8, 0, 90, "cadastrar", "baixa", "Cadastrar 3 fornecedores novos de embalagem", "u-diego"],
    [1, 11, 0, 90, "procurar", "alta", "Achar o contrato de aluguel de 2024 para o jurídico", "u-elisa", "Contrato digitalizado e anexado."],
    [1, 14, 30, 30, "ligar", "urgente", "Retornar ligação do banco sobre a TED", "u-bruno"],
    [2, 9, 0, 60, "pagamento", "media", "Conferir e pagar freelancers da semana", "u-ana"],
    [2, 13, 0, 45, "nfe", "media", "Conferir notas fiscais de entrada do mês", "u-carla"],
    [3, 7, 30, 30, "a_receber", "baixa", "Enviar extrato para o cliente Andrade", "u-carla"],
    [3, 10, 0, 120, "outros", "alta", "Separar documentos para a auditoria", "u-bruno", null, { tipo_outro: "Auditoria" }],
    [4, 8, 30, 60, "pagamento", "alta", "Pagar impostos do mês (DARF e DAS)", "u-ana", null, { repeticao: "mensal", repeticao_dia_mes: 20 }],
    [4, 15, 0, 30, "ligar", "baixa", "Confirmar entrega com a transportadora", "u-diego"],
  ];
  const agoraMs = Date.now();
  let rodandoUm = false;
  for (const [d, h, m, dur, tipo, imp, obs, quem, devol, extra] of MODELOS) {
    const ini = quando(d, h, m), fimMs = ini.getTime() + (dur + (ini.getHours() < 12 && h * 60 + m + dur > TZ_ALMOCO[0] ? 60 : 0)) * 60000;
    const p = pessoa(quem), id = seq++;
    const c = {
      id, nome: p.nome, cargo: p.cargo, criado_por: p.id, contato: null, importancia: imp, tipo, tipo_outro: null, observacoes: obs,
      agendado_para: iso(ini), status: "aberto", nota_admin: null, criado_em: iso(ini.getTime() - Math.min(48, PRAZO_H[imp] * 0.5) * 3600e3), atualizado_em: iso(ini), concluido_em: null,
      repeticao: "nenhuma", repeticao_dias: null, repeticao_dia_mes: null, repeticao_ate: null, origem_id: null, iniciado_em: null,
      duracao_min: dur, auto_agendado: true, trabalhado_min: 0, cancelado_motivo: null, cancelado_detalhe: null, cancelado_por: null, cancelado_em: null,
      devolutiva: null, avaliacao_nota: null, avaliacao_comentario: null, avaliado_em: null, compromisso: false, ...(extra || {}),
    };
    c.prazo_em = prazoDe(c);
    evento(id, "aberto", "Agendado para " + ini.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), p.nome, new Date(c.criado_em));
    if (fimMs < agoraMs) {
      const real = Math.round(dur * (0.7 + ((id * 37) % 50) / 100));
      const a = new Date(ini.getTime() + 3 * 60000), b = new Date(a.getTime() + real * 60000);
      Object.assign(c, { status: "concluido", iniciado_em: iso(a), concluido_em: iso(b), trabalhado_min: real, devolutiva: devol || null });
      DB.chamado_sessoes.push({ id: seqSes++, chamado_id: id, inicio: iso(a), fim: iso(b) });
      evento(id, "iniciado", "Iniciado às " + a.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), "Ana Ribeiro", a);
      evento(id, "finalizado", `Finalizado às ${b.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}, levou ${real} min`, "Ana Ribeiro", b);
      if (devol) evento(id, "devolutiva", devol, "Ana Ribeiro", b);
      if (id % 2 === 0) Object.assign(c, { avaliacao_nota: 5, avaliacao_comentario: "Rápido e bem explicado.", avaliado_em: iso(b.getTime() + 3600e3) });
    } else if (ini.getTime() <= agoraMs && !rodandoUm) {
      rodandoUm = true;
      Object.assign(c, { status: "em_andamento", iniciado_em: iso(ini) });
      DB.chamado_sessoes.push({ id: seqSes++, chamado_id: id, inicio: iso(ini), fim: null });
      evento(id, "iniciado", "Iniciado às " + ini.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), "Ana Ribeiro", ini);
    }
    DB.chamados.push(c);
  }
  // um na fila sem horário e um cancelado por quem pediu
  DB.chamados.push({ ...DB.chamados[0], id: seq++, nome: "Diego Alves", cargo: "Operacional", criado_por: "u-diego", tipo: "cadastrar", importancia: "baixa",
    observacoes: "Cadastrar a nova conta bancária no sistema", agendado_para: null, status: "aberto", iniciado_em: null, concluido_em: null, trabalhado_min: 0,
    devolutiva: null, avaliacao_nota: null, auto_agendado: false, criado_em: iso(agoraMs - 3600e3), duracao_min: 30 });
  DB.chamados.push({ ...DB.chamados[0], id: seq++, nome: "Carla Mendes", cargo: "Comercial", criado_por: "u-carla", tipo: "ligar", importancia: "media",
    observacoes: "Ligar para cliente sobre orçamento antigo", agendado_para: iso(quando(2, 16, 0)), status: "cancelado", iniciado_em: null, concluido_em: null,
    trabalhado_min: 0, devolutiva: null, avaliacao_nota: null, cancelado_motivo: "ja_resolvido", cancelado_detalhe: "O cliente respondeu por e-mail.",
    cancelado_por: "Carla Mendes", cancelado_em: iso(agoraMs - 5 * 3600e3) });
  DB.chamados.slice(-2).forEach((c) => { c.compromisso = false; c.registrado_depois = false; c.prazo_em = prazoDe(c); });

  // uma atividade lançada depois de feita ("editada manualmente"): fica listrada na agenda
  function lancarManual(descricao, tipo, tipoOutro, a, b, quem = "Ana Ribeiro") {
    const id = seq++, min = Math.max(1, Math.round((b - a) / 60000)), lancada = new Date(Math.min(Date.now(), b.getTime() + 2 * 3600e3));
    DB.chamados.push({ ...DB.chamados[0], id, nome: quem, cargo: "Financeiro", criado_por: "u-ana", tipo, tipo_outro: tipoOutro, importancia: "media",
      observacoes: descricao, agendado_para: iso(a), duracao_min: Math.min(600, Math.max(5, min)), status: "concluido", iniciado_em: iso(a), concluido_em: iso(b),
      trabalhado_min: min, registrado_depois: true, compromisso: false, prazo_em: null, devolutiva: null, avaliacao_nota: null, avaliacao_comentario: null, auto_agendado: false,
      repeticao: "nenhuma", criado_em: iso(lancada), atualizado_em: iso(lancada) });
    DB.chamado_sessoes.push({ id: seqSes++, chamado_id: id, inicio: iso(a), fim: iso(b), manual: true });
    const hm = (x) => x.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    evento(id, "manual", `Inserida depois: atividade feita em ${a.toLocaleDateString("pt-BR")} das ${hm(a)} às ${hm(b)} (${min} min), lançada em ${lancada.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`, quem, lancada);
    return id;
  }
  {
    // início do dia útil mais recente que já passou das 07:55 (de preferência nesta semana, para aparecer na agenda)
    let dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    if (new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 7, 55) > agora()) dia.setDate(dia.getDate() - 1);
    while (!ehDiaUtil(dia)) dia.setDate(dia.getDate() - 1);
    lancarManual("Limpei e organizei o escritório", "outros", "Limpeza", noDia(dia, 7 * 60 + 30), noDia(dia, 7 * 60 + 55));
  }

  // um compromisso semanal (bloqueia o horário), um chamado com prazo estourado
  {
    const ini = quando(2, 15, 0);
    DB.chamados.push({ ...DB.chamados[0], id: seq++, nome: "Ana Ribeiro", cargo: "Financeiro", criado_por: "u-ana", tipo: "outros", tipo_outro: "Compromisso",
      importancia: "media", observacoes: "Reunião semanal com o contador", agendado_para: iso(ini), duracao_min: 60, status: ini < agora() ? "concluido" : "aberto",
      compromisso: true, prazo_em: null, repeticao: "semanal", repeticao_dias: [ini.getDay()], iniciado_em: null, concluido_em: ini < agora() ? iso(ini.getTime() + 3600e3) : null,
      trabalhado_min: 0, devolutiva: null, avaliacao_nota: null, registrado_depois: false, auto_agendado: false, criado_em: iso(agora() - 10 * 864e5) });
    const atrasado = DB.chamados.find((c) => c.status === "aberto" && !c.compromisso && c.agendado_para && new Date(c.agendado_para) > agora());
    if (atrasado) { atrasado.importancia = "urgente"; atrasado.criado_em = iso(Date.now() - 5 * 3600e3); atrasado.prazo_em = iso(Date.now() - 3 * 3600e3); }
  }

  // a Gerência propôs reorganizar dois chamados futuros
  const futuros = DB.chamados.filter((c) => c.status === "aberto" && !c.compromisso && c.agendado_para && new Date(c.agendado_para) > agora()).slice(-2);
  const lote = "lote-demo";
  for (const c of futuros) {
    DB.sugestoes.push({ id: seq++, chamado_id: c.id, autor_id: "u-bruno", autor_nome: "Bruno Costa", autor_cargo: "Gerência", novo_agendado_para: iso(new Date(c.agendado_para).getTime() - 60 * 60000),
      nova_importancia: null, nova_duracao_min: null, comentario: "Adiantar para liberar o fim do dia.", status: "pendente", resposta: null, criado_em: iso(agoraMs - 1800e3), decidido_em: null, lote });
  }

  /* ---------------- quem está "logado" ---------------- */
  const D = { eu: "u-ana", logado: true };
  const eu = () => pessoa(D.eu);
  const ehAdm = () => eu()?.papel === "admin";
  const vêAgenda = () => ehAdm() || ["Diretoria", "Gerência"].includes(eu()?.cargo);

  /* ---------------- agenda: horários livres ---------------- */
  const seg2 = (ini, dur) => { const f = ini + dur; return ini < TZ_ALMOCO[0] && f > TZ_ALMOCO[0] ? [[ini, TZ_ALMOCO[0]], [TZ_ALMOCO[1], TZ_ALMOCO[1] + f - TZ_ALMOCO[0]]] : [[ini, f]]; };
  const ocupados = (ignorar) => DB.chamados.filter((c) => ["aberto", "em_andamento", "pausado"].includes(c.status) && c.agendado_para && c.id !== ignorar)
    .flatMap((c) => { const d = new Date(c.agendado_para), dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      return (c.compromisso ? [[minDia(d), minDia(d) + c.duracao_min]] : seg2(minDia(d), c.duracao_min)).map(([a, b]) => ({ c, a: noDia(dia, a).getTime(), b: noDia(dia, b).getTime() })); });
  function proximoLivre(desde, dur, ignorar) {
    const ocp = ocupados(ignorar), d0 = new Date(Math.max(new Date(desde).getTime(), Date.now()));
    for (let k = 0; k < 60; k++) {
      const dia = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + k);
      if (!ehDiaUtil(dia)) continue;
      let t = k === 0 ? Math.max(INI, Math.ceil(minDia(d0) / 5) * 5) : INI;
      while (t < FIM) {
        if (t >= TZ_ALMOCO[0] && t < TZ_ALMOCO[1]) t = TZ_ALMOCO[1];
        const sg = seg2(t, dur);
        if (sg[sg.length - 1][1] > FIM) break;
        let mx = null;
        for (const [a, b] of sg) for (const o of ocp) if (o.a < noDia(dia, b).getTime() && o.b > noDia(dia, a).getTime()) mx = Math.max(mx ?? 0, o.b);
        if (mx == null) return iso(noDia(dia, t));
        t = Math.ceil(minDia(new Date(mx)) / 5) * 5;
      }
    }
    return null;
  }

  /* ---------------- "gatilhos" do banco ---------------- */
  // cancelado só esta vez: cria a próxima vez da tarefa que se repete (como o gatilho do banco)
  function continuarSerie(c) {
    if (c.repeticao === "nenhuma") return;
    if (c.serie_encerrada) { evento(c.id, "recorrencia", "Repetição encerrada junto com o cancelamento", "sistema"); return; }
    const base = new Date(c.agendado_para || agora()), agoraD = agora(); let d = new Date(base);
    for (let i = 0; i < 60; i++) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, base.getHours(), base.getMinutes());
      const ok = c.repeticao === "diaria" || (c.repeticao === "semanal" && (c.repeticao_dias || []).includes(d.getDay())) || (c.repeticao === "mensal" && d.getDate() === c.repeticao_dia_mes);
      if (ok && ehDiaUtil(d) && d > agoraD) break;
    }
    if (c.repeticao_ate && d > new Date(c.repeticao_ate)) return;
    const n = { ...c, id: seq++, status: "aberto", agendado_para: iso(d), iniciado_em: null, concluido_em: null, trabalhado_min: 0, devolutiva: null, avaliacao_nota: null,
      cancelado_motivo: null, cancelado_detalhe: null, cancelado_por: null, cancelado_em: null, serie_encerrada: false, origem_id: c.origem_id || c.id, criado_em: iso(agoraD) };
    n.prazo_em = prazoDe(n);
    DB.chamados.push(n);
    evento(c.id, "recorrencia", "Cancelada só esta vez; a repetição continua em #" + n.id, "sistema");
  }

  function aplicar(c, campos) {
    const old = { ...c }, quem = eu()?.nome || "sistema", agoraD = agora();
    Object.assign(c, campos); c.atualizado_em = iso(agoraD);
    const hm = agoraD.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (campos.status && campos.status !== old.status) {
      if (old.status === "em_andamento" && old.iniciado_em) {
        c.trabalhado_min = (old.trabalhado_min || 0) + Math.max(1, Math.ceil((agoraD - new Date(old.iniciado_em)) / 60000));
        const s = DB.chamado_sessoes.find((x) => x.chamado_id === c.id && !x.fim); if (s) s.fim = iso(agoraD);
      }
      if (c.status === "em_andamento") {
        c.iniciado_em = iso(agoraD); c.concluido_em = null;
        DB.chamado_sessoes.push({ id: seqSes++, chamado_id: c.id, inicio: iso(agoraD), fim: null });
        evento(c.id, "iniciado", (old.status === "pausado" ? "Retomado às " : "Iniciado às ") + hm, quem);
      } else if (c.status === "pausado") evento(c.id, "pausado", "Pausado às " + hm, quem);
      else if (c.status === "cancelado" && old.status !== "cancelado") continuarSerie(c);
      else if (c.status === "concluido") {
        c.concluido_em = iso(agoraD);
        evento(c.id, "finalizado", `Finalizado às ${hm}${c.trabalhado_min ? ", levou " + c.trabalhado_min + " min" : ""}`, quem);
        if (c.repeticao !== "nenhuma") {
          const base = new Date(old.agendado_para || agoraD); let d = new Date(base);
          for (let i = 0; i < 60; i++) {
            d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, base.getHours(), base.getMinutes());
            const ok = c.repeticao === "diaria" || (c.repeticao === "semanal" && (c.repeticao_dias || []).includes(d.getDay())) || (c.repeticao === "mensal" && d.getDate() === c.repeticao_dia_mes);
            if (ok && ehDiaUtil(d) && d > agoraD) break;
          }
          DB.chamados.push({ ...c, id: seq++, status: "aberto", agendado_para: iso(d), iniciado_em: null, concluido_em: null, trabalhado_min: 0, devolutiva: null, avaliacao_nota: null, origem_id: c.origem_id || c.id, criado_em: iso(agoraD) });
        }
      } else { if (c.status === "aberto") c.iniciado_em = null; c.concluido_em = null; evento(c.id, "status", `${old.status} → ${c.status}`, quem); }
    }
    if ("agendado_para" in campos && campos.agendado_para !== old.agendado_para)
      evento(c.id, "agenda", campos.agendado_para ? "Agendado para " + new Date(campos.agendado_para).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Voltou para a fila", quem);
    if (!campos.importancia && c.status === "aberto" && old.prazo_em && new Date(old.prazo_em) > Date.now()
        && ((("agendado_para" in campos) && campos.agendado_para !== old.agendado_para) || (("duracao_min" in campos) && campos.duracao_min !== old.duracao_min))) c.prazo_em = prazoDe(c);
    if (campos.importancia && campos.importancia !== old.importancia) { c.prazo_em = prazoDe(c); evento(c.id, "importancia", `${old.importancia} → ${campos.importancia}`, quem); }
    if ("nota_admin" in campos && campos.nota_admin !== old.nota_admin) evento(c.id, "nota", campos.nota_admin || "", quem);
    if (campos.devolutiva && campos.devolutiva !== old.devolutiva) evento(c.id, "devolutiva", campos.devolutiva, quem);
  }

  /* ---------------- consultas: from("tabela") ---------------- */
  function visivel(tabela, linhas) {
    if (["chamados", "chamado_eventos", "chamado_sessoes"].includes(tabela) && !vêAgenda()) return [];
    if (tabela === "perfis" && !ehAdm()) return linhas.filter((p) => p.id === D.eu);
    if (tabela === "sugestoes" && !ehAdm()) return linhas.filter((s) => s.autor_id === D.eu);
    if (tabela === "chamado_anexos") return linhas.filter((a) => vêAgenda() || DB.chamados.find((c) => c.id === a.chamado_id)?.criado_por === D.eu);
    return linhas;
  }
  class Consulta {
    constructor(t) { this.t = t; this.f = []; this.op = "select"; this.ord = []; this.lim = null; this.um = false; }
    select() { return this; } or() { return this; }
    order(c, o = {}) { this.ord.push([c, o.ascending !== false]); return this; }
    limit(n) { this.lim = n; return this; }
    eq(c, v) { this.f.push((r) => String(r[c]) === String(v)); return this; }
    in(c, a) { this.f.push((r) => a.map(String).includes(String(r[c]))); return this; }
    gte(c, v) { this.f.push((r) => r[c] != null && r[c] >= v); return this; }
    lt(c, v) { this.f.push((r) => r[c] != null && r[c] < v); return this; }
    maybeSingle() { this.um = true; return this; } single() { this.um = true; return this; }
    update(o) { this.op = "update"; this.dados = o; return this; }
    delete() { this.op = "delete"; return this; }
    insert(o) { this.op = "insert"; this.dados = o; return this; }
    upsert(o) { this.op = "upsert"; this.dados = o; return this; }
    then(ok) { try { ok(this.exec()); } catch (e) { ok({ data: null, error: { message: e.message } }); } }
    exec() {
      const tab = DB[this.t] || (DB[this.t] = []);
      const alvo = tab.filter((r) => this.f.every((f) => f(r)));
      if (this.op === "update") {
        if (this.t === "chamados" && !ehAdm()) throw new Error("Apenas o administrador altera chamados.");
        for (const r of alvo) this.t === "chamados" ? aplicar(r, this.dados) : Object.assign(r, this.dados);
        return { data: null, error: null };
      }
      if (this.op === "delete") { for (const r of alvo) tab.splice(tab.indexOf(r), 1); return { data: null, error: null }; }
      if (this.op === "insert" || this.op === "upsert") {
        for (const linha of [].concat(this.dados)) {
          const i = this.t === "dias_sem_expediente" ? tab.findIndex((x) => x.data === linha.data) : -1;
          if (i >= 0) tab[i] = { ...tab[i], ...linha }; else tab.push({ criado_em: iso(agora()), ...linha });
        }
        return { data: null, error: null };
      }
      let r = visivel(this.t, alvo).map((x) => ({ ...x }));
      for (const [c, asc] of this.ord.slice().reverse()) r.sort((a, b) => ((a[c] ?? "") > (b[c] ?? "") ? 1 : (a[c] ?? "") < (b[c] ?? "") ? -1 : 0) * (asc ? 1 : -1));
      if (this.lim) r = r.slice(0, this.lim);
      return { data: this.um ? r[0] ?? null : r, error: null };
    }
  }

  /* ---------------- funções do banco: rpc("nome") ---------------- */
  const erro = (m) => ({ data: null, error: { message: m } });
  const ch = (id) => DB.chamados.find((c) => c.id === +id);
  const RPC = {
    existe_admin: () => true,
    is_admin: () => ehAdm(),
    abrir_chamado(p) {
      const me = eu(), dur = Math.min(600, Math.max(5, p.p_duracao_min || 30));
      let ag = p.p_agendado_para, modo = "marcado", auto = false, realocados = 0;
      if (!ag) { modo = "fila"; ag = proximoLivre(agora(), dur); auto = !!ag; }
      else {
        const d = new Date(ag);
        if (!ehDiaUtil(d)) {
          if (p.p_ao_conflito !== "proximo") return { conflito: true, motivo: "sem_expediente", descricao: DB.dias_sem_expediente.find((f) => f.data === chaveDia(d))?.descricao || "Fim de semana", sugestao: proximoLivre(d, dur) };
          modo = "proximo"; ag = proximoLivre(d, dur); auto = true;
        } else if (minDia(d) < INI || minDia(d) >= FIM || (minDia(d) >= TZ_ALMOCO[0] && minDia(d) < TZ_ALMOCO[1])) {
          const hm2 = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
          if (p.p_ao_conflito !== "proximo") return { conflito: true, motivo: "fora_expediente", sugestao: proximoLivre(d, dur),
            descricao: `O horário de trabalho é das ${hm2(INI)} às ${hm2(FIM)}, com almoço das ${hm2(TZ_ALMOCO[0])} às ${hm2(TZ_ALMOCO[1])}.` };
          modo = "proximo"; ag = proximoLivre(d, dur); auto = true;
        } else {
          const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
          const meus = seg2(minDia(d), dur).map(([a, b]) => [noDia(dia, a).getTime(), noDia(dia, b).getTime()]);
          const conf = [...new Set(ocupados().filter((o) => meus.some(([a, b]) => o.a < b && o.b > a)).map((o) => o.c))];
          if (conf.length) {
            const toma = conf.every((c) => c.status === "aberto" && c.repeticao === "nenhuma" && !c.compromisso && peso[c.importancia] < peso[p.p_importancia]);
            if (toma) modo = "tomou";
            else if (p.p_ao_conflito === "proximo") { modo = "proximo"; ag = proximoLivre(d, dur); auto = true; }
            else return { conflito: true, sugestao: proximoLivre(d, dur) };
            if (toma) {
              const novoId = seq;
              for (const c of conf) {
                const desde = Math.max(Date.now(), meus[meus.length - 1][1], new Date(c.agendado_para).getTime());
                const nova = proximoLivre(new Date(desde), c.duracao_min, c.id);
                if (nova && c.prazo_em && c.agendado_para && new Date(nova) > new Date(c.agendado_para))
                  c.prazo_em = iso(new Date(c.prazo_em).getTime() + (new Date(nova) - new Date(c.agendado_para)));
                Object.assign(c, { agendado_para: nova, auto_agendado: true });
                evento(c.id, "agenda", `Remanejado: o chamado #${novoId} é mais urgente e ficou com o horário`, "sistema");
                realocados++;
              }
            }
          }
        }
      }
      const c = { ...DB.chamados[0], id: seq++, nome: me.nome, cargo: me.cargo, criado_por: me.id, importancia: p.p_importancia, tipo: p.p_tipo,
        tipo_outro: p.p_tipo_outro || null, observacoes: (p.p_observacoes || "").trim() || null, agendado_para: ag, auto_agendado: auto, status: "aberto",
        repeticao: p.p_repeticao || "nenhuma", repeticao_dias: p.p_repeticao_dias, repeticao_dia_mes: p.p_repeticao_dia_mes, repeticao_ate: p.p_repeticao_ate || null,
        duracao_min: dur, criado_em: iso(agora()), atualizado_em: iso(agora()), iniciado_em: null, concluido_em: null, trabalhado_min: 0, nota_admin: null,
        devolutiva: null, avaliacao_nota: null, avaliacao_comentario: null, cancelado_motivo: null, origem_id: null, compromisso: false, registrado_depois: false };
      c.prazo_em = prazoDe(c);
      DB.chamados.push(c);
      evento(c.id, "aberto", ag ? "Agendado para " + new Date(ag).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Entrou na fila", me.nome);
      return { id: c.id, agendado_para: ag, modo, realocados };
    },
    meus_chamados_abertos: () => DB.chamados.filter((c) => c.criado_por === D.eu && ["aberto", "em_andamento", "pausado"].includes(c.status))
      .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1)),
    meus_chamados_encerrados: () => DB.chamados.filter((c) => c.criado_por === D.eu && ["concluido", "cancelado"].includes(c.status))
      .map((c) => ({ ...c, encerrado_em: c.concluido_em || c.cancelado_em || c.atualizado_em })).sort((a, b) => (a.encerrado_em < b.encerrado_em ? 1 : -1)),
    cancelar_chamado(p) {
      const c = ch(p.p_id);
      if (!c || (c.criado_por !== D.eu && !ehAdm())) throw new Error("Chamado não encontrado.");
      if (!["aberto", "em_andamento", "pausado"].includes(c.status)) throw new Error("Este chamado já foi encerrado.");
      if (p.p_motivo === "outro" && !p.p_detalhe) throw new Error("Escreva o motivo do cancelamento.");
      Object.assign(c, { status: "cancelado", cancelado_motivo: p.p_motivo, cancelado_detalhe: p.p_detalhe, cancelado_por: eu().nome, cancelado_em: iso(agora()), serie_encerrada: !!p.p_encerrar_serie });
      continuarSerie(c);
      evento(c.id, "cancelado", "Cancelado: " + ({ ja_resolvido: "Já resolvido", obsoleto: "Obsoleto", outro: "Outro" })[p.p_motivo] + (p.p_detalhe ? ` (${p.p_detalhe})` : ""), eu().nome);
    },
    avaliar_chamado(p) {
      const c = ch(p.p_id);
      if (!c || c.criado_por !== D.eu) throw new Error("Chamado não encontrado.");
      if (c.status !== "concluido") throw new Error("Só dá para avaliar chamados concluídos.");
      Object.assign(c, { avaliacao_nota: p.p_nota, avaliacao_comentario: p.p_comentario, avaliado_em: iso(agora()) });
      evento(c.id, "avaliacao", "★".repeat(p.p_nota) + "☆".repeat(5 - p.p_nota) + (p.p_comentario ? ` “${p.p_comentario}”` : ""), eu().nome);
    },
    sugerir_mudanca(p) {
      if (!vêAgenda()) throw new Error("Você não tem acesso à agenda.");
      const me = eu(), id = seq++;
      DB.sugestoes.push({ id, chamado_id: p.p_chamado_id, autor_id: me.id, autor_nome: me.nome, autor_cargo: me.cargo, novo_agendado_para: p.p_novo_agendado_para || null,
        nova_importancia: p.p_nova_importancia || null, nova_duracao_min: p.p_nova_duracao_min || null, comentario: p.p_comentario || null, status: "pendente", criado_em: iso(agora()), lote: null });
      evento(p.p_chamado_id, "sugestao", "Sugeriu uma mudança" + (p.p_comentario ? ` (${p.p_comentario})` : ""), me.nome);
      return id;
    },
    sugerir_lote(p) {
      if (!vêAgenda()) throw new Error("Você não tem acesso à agenda.");
      const me = eu(), l = "lote-" + seq++;
      for (const it of p.p_itens) {
        DB.sugestoes.push({ id: seq++, chamado_id: it.chamado_id, autor_id: me.id, autor_nome: me.nome, autor_cargo: me.cargo, novo_agendado_para: it.agendado_para || null,
          nova_importancia: it.importancia || null, nova_duracao_min: it.duracao_min || null, comentario: p.p_comentario || null, status: "pendente", criado_em: iso(agora()), lote: l });
        evento(it.chamado_id, "sugestao", "Sugeriu na reorganização da agenda", me.nome);
      }
      return l;
    },
    decidir_sugestao(p) {
      if (!ehAdm()) throw new Error("Apenas o administrador decide sugestões.");
      const s = DB.sugestoes.find((x) => x.id === p.p_id);
      if (!s || s.status !== "pendente") throw new Error("Esta sugestão já foi decidida.");
      const c = ch(s.chamado_id);
      if (p.p_aceitar && c) {
        const campos = {};
        if (s.novo_agendado_para) Object.assign(campos, { agendado_para: s.novo_agendado_para, auto_agendado: false });
        if (s.nova_importancia) campos.importancia = s.nova_importancia;
        if (s.nova_duracao_min) campos.duracao_min = s.nova_duracao_min;
        aplicar(c, campos);
      }
      Object.assign(s, { status: p.p_aceitar ? "aceita" : "recusada", resposta: p.p_resposta || null, decidido_em: iso(agora()) });
      evento(s.chamado_id, "sugestao", `Sugestão de ${s.autor_nome} ${p.p_aceitar ? "aceita" : "recusada"}`, eu().nome);
    },
    decidir_lote(p) {
      const ids = DB.sugestoes.filter((s) => s.lote === p.p_lote && s.status === "pendente").map((s) => s.id);
      if (!ids.length) throw new Error("Esta proposta já foi decidida.");
      ids.forEach((id) => RPC.decidir_sugestao({ p_id: id, p_aceitar: p.p_aceitar, p_resposta: p.p_resposta }));
      return ids.length;
    },
    registrar_anexo(p) {
      const id = +p.p_caminho.split("/")[0];
      DB.chamado_anexos.push({ id: seq++, chamado_id: id, caminho: p.p_caminho, nome: p.p_nome, tipo: p.p_tipo, tamanho: p.p_tamanho, enviado_por: eu().nome, criado_em: iso(agora()) });
      evento(id, "anexo", "Anexou " + p.p_nome, eu().nome);
    },
    registrar_atividade_feita(p) {
      if (!ehAdm()) throw new Error("Apenas o administrador registra atividades.");
      const a = new Date(p.p_inicio), b = new Date(p.p_fim);
      if (!(p.p_descricao || "").trim()) throw new Error("Escreva o que foi feito.");
      if (b <= a) throw new Error("O horário de fim precisa ser depois do início.");
      if (b > new Date(Date.now() + 5 * 60000)) throw new Error("Só dá para registrar atividades que já aconteceram.");
      if (b - a > 12 * 3600e3) throw new Error("Uma atividade pode ter no máximo 12 horas.");
      return lancarManual(p.p_descricao.trim(), p.p_tipo, p.p_tipo_outro || null, a, b, eu().nome);
    },
    criar_compromisso(p) {
      if (!ehAdm()) throw new Error("Apenas o administrador bloqueia horários.");
      const a = new Date(p.p_inicio), b = new Date(p.p_fim);
      if (!(p.p_descricao || "").trim()) throw new Error("Escreva o que é o compromisso.");
      if (b <= a) throw new Error("O horário de fim precisa ser depois do início.");
      const me = eu(), id = seq++, dur = Math.round((b - a) / 60000);
      DB.chamados.push({ ...DB.chamados[0], id, nome: me.nome, cargo: me.cargo, criado_por: me.id, tipo: "outros", tipo_outro: "Compromisso", importancia: "media",
        observacoes: p.p_descricao.trim(), agendado_para: iso(a), duracao_min: dur, status: "aberto", compromisso: true, prazo_em: null, auto_agendado: false,
        repeticao: p.p_repeticao || "nenhuma", repeticao_dias: p.p_repeticao === "semanal" ? [a.getDay()] : null, repeticao_dia_mes: p.p_repeticao === "mensal" ? a.getDate() : null,
        iniciado_em: null, concluido_em: null, trabalhado_min: 0, devolutiva: null, avaliacao_nota: null, registrado_depois: false, criado_em: iso(agora()), atualizado_em: iso(agora()) });
      evento(id, "aberto", "Horário bloqueado", me.nome);
      let n = 0;
      for (const o of ocupados(id)) {
        const c = o.c;
        if (c.status !== "aberto" || c.repeticao !== "nenhuma" || c.compromisso || !(o.a < b.getTime() && o.b > a.getTime())) continue;
        c.agendado_para = proximoLivre(b, c.duracao_min, c.id); c.auto_agendado = true;
        evento(c.id, "agenda", `Remanejado: horário bloqueado para "${p.p_descricao.trim()}"`, "sistema"); n++;
      }
      return { id, remanejados: n };
    },
    ajustar_sessao(p) {
      if (!ehAdm()) throw new Error("Apenas o administrador ajusta horários.");
      const s = DB.chamado_sessoes.find((x) => x.id === p.p_sessao_id); if (!s) throw new Error("Trecho não encontrado.");
      const c = ch(s.chamado_id), antes = `${new Date(s.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}–${s.fim ? new Date(s.fim).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "em andamento"}`;
      if (p.p_fim && new Date(p.p_fim) <= new Date(p.p_inicio)) throw new Error("O fim precisa ser depois do início.");
      const estavaAberto = !s.fim;
      Object.assign(s, { inicio: p.p_inicio, fim: p.p_fim || null, manual: true });
      if (estavaAberto && p.p_fim) { c.status = p.p_concluir ? "concluido" : "pausado"; if (p.p_concluir) c.concluido_em = p.p_fim; }
      c.trabalhado_min = DB.chamado_sessoes.filter((x) => x.chamado_id === c.id && x.fim).reduce((t, x) => t + Math.max(1, Math.round((new Date(x.fim) - new Date(x.inicio)) / 60000)), 0);
      if (c.status === "em_andamento") c.iniciado_em = s.inicio;
      const hm = (x) => (x ? new Date(x).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "em andamento");
      evento(c.id, "manual", `Horário real ajustado: ${antes} → ${hm(p.p_inicio)}–${hm(p.p_fim)}${p.p_concluir ? " (encerrado)" : ""}`, eu().nome);
    },
    jornada: () => [{ ini: hhmmss(INI), fim: hhmmss(FIM), almoco_ini: hhmmss(TZ_ALMOCO[0]), almoco_fim: hhmmss(TZ_ALMOCO[1]) }],
    salvar_jornada(p) {
      if (!ehAdm()) throw new Error("Apenas o administrador muda o horário de trabalho.");
      const [a, b, c, d] = [p.p_ini, p.p_almoco_ini, p.p_almoco_fim, p.p_fim].map(emMin);
      if (!(a < b && b < c && c < d)) throw new Error("A ordem precisa ser: início do expediente, início do almoço, fim do almoço, fim do expediente.");
      if (c - b > 180) throw new Error("O almoço pode ter no máximo 3 horas.");
      if (d > 20 * 60 + 30 || a < 6 * 60) throw new Error("O expediente precisa ficar entre 06:00 e 20:30.");
      INI = a; FIM = d; TZ_ALMOCO = [b, c];
    },
    salvar_inscricao: () => null,
    remover_inscricao: () => null,
  };

  /* ---------------- arquivos (anexos) ---------------- */
  const ARQ = new Map();
  const COPIAS = [{ name: "copia-exemplo-semanal.xlsx", metadata: { size: 58012 } }];
  const storage = {
    from: (bucket) => bucket === "backups" ? ({
      list: async () => ({ data: COPIAS, error: null }),
      createSignedUrl: async () => erro("Na demonstração as cópias de segurança são só um exemplo: não há arquivo para baixar."),
    }) : ({
      upload: async (caminho, arquivo) => { ARQ.set(caminho, URL.createObjectURL(arquivo)); return { data: { path: caminho }, error: null }; },
      createSignedUrl: async (caminho) => (ARQ.has(caminho) ? { data: { signedUrl: ARQ.get(caminho) }, error: null } : erro("Na demonstração, só os arquivos enviados nesta visita podem ser abertos.")),
      remove: async (lista) => { lista.forEach((c) => ARQ.delete(c)); return { data: null, error: null }; },
    }),
  };

  /* ---------------- o "cliente" que o site usa no lugar do Supabase ---------------- */
  window.criarClienteDemo = () => ({
    from: (t) => new Consulta(t),
    rpc: async (nome, p = {}) => {
      if (!RPC[nome]) return erro(`Função ${nome} não existe na demonstração.`);
      try { return { data: RPC[nome](p), error: null }; } catch (e) { return erro(e.message); }
    },
    auth: {
      getSession: async () => {
        // espera todos os arquivos da página carregarem (no Supabase real isso acontece naturalmente pela rede)
        if (document.readyState === "loading") await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
        return { data: { session: D.logado ? { user: { id: D.eu }, access_token: "demo" } : null } };
      },
      signInWithPassword: async () => { D.logado = true; return { data: {}, error: null }; },
      signUp: async () => ({ data: {}, error: null }),
      signOut: async () => { D.logado = false; return { error: null }; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      updateUser: async () => ({ data: {}, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
    },
    functions: {
      invoke: async (_nome, { body }) => {
        if (body?.acao === "criar") {
          if (PESSOAS.some((p) => p.email === body.email)) return { data: null, error: { message: "Já existe uma conta com este e-mail.", context: { json: async () => ({ error: "Já existe uma conta com este e-mail." }) } } };
          PESSOAS.push({ id: "u-" + seq++, nome: body.nome, cargo: body.cargo || null, email: body.email, papel: body.papel, situacao: "ativo", criado_em: iso(agora()) });
        }
        return { data: { ok: true }, error: null };
      },
    },
    storage,
  });

  /* ---------------- faixa "ver como" ---------------- */
  const PAPEIS = [["u-ana", "Administradora", "Ana Ribeiro, Financeiro: controla a agenda"], ["u-bruno", "Gerência", "Bruno Costa: vê a agenda e sugere mudanças"], ["u-carla", "Comercial", "Carla Mendes: só abre e acompanha os próprios chamados"]];
  function faixa() {
    const el = document.createElement("div");
    el.className = "demo-faixa";
    el.innerHTML = `<span><b>Demonstração</b> com dados fictícios. Ver como:</span>
      ${PAPEIS.map(([id, n, t]) => `<button type="button" data-ver="${id}" title="${t}" aria-pressed="${id === D.eu}">${n}</button>`).join("")}`;
    el.onclick = async (e) => {
      const b = e.target.closest("[data-ver]"); if (!b) return;
      // S (estado do site) é um "const" do app.js: visível por nome, mas não em window
      if (typeof S !== "undefined") { S.sobre = null; S.me = null; }
      D.eu = b.dataset.ver; D.logado = true;
      el.querySelectorAll("[data-ver]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      window.fecharFicha?.();
      await window.entrar?.();
    };
    document.body.appendChild(el);
    const css = document.createElement("style");
    css.textContent = `
      .demo-faixa { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 50; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center;
        background: #15181e; color: #f3f5f8; padding: 8px 10px 8px 14px; border-radius: 999px; box-shadow: 0 10px 30px rgba(0,0,0,.25); font-size: .86rem; max-width: calc(100% - 24px); }
      .demo-faixa button { background: rgba(255,255,255,.1); color: #fff; border: 0; border-radius: 999px; padding: 6px 12px; font: inherit; font-weight: 600; cursor: pointer; }
      .demo-faixa button[aria-pressed="true"] { background: #fff; color: #15181e; }
      main { padding-bottom: 110px !important; }
      @media (min-width: 900px) { .demo-faixa { flex-wrap: nowrap; white-space: nowrap; } }
      @media (max-width: 560px) {
        .demo-faixa { width: calc(100% - 16px); border-radius: 16px; bottom: 8px; gap: 4px; padding: 8px; flex-wrap: wrap; }
        .demo-faixa > span { flex-basis: 100%; text-align: center; font-size: .78rem; }
        .demo-faixa button { flex: 1; padding: 7px 4px; font-size: .8rem; }
      }`;
    document.head.appendChild(css);
  }
  document.addEventListener("DOMContentLoaded", faixa);
})();
