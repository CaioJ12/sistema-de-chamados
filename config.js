// Chave pública (anon): pode ficar no navegador. A segurança vem das regras RLS do banco.
// ⚙️ Configuração
// Com "demo: true" o site roda sozinho no navegador, com dados fictícios (é assim no GitHub Pages).
// Para usar de verdade: crie seu projeto no Supabase (veja o README), troque "demo" para false
// e preencha a URL e a chave pública (anon) do SEU projeto. A chave anon pode ficar no navegador:
// quem protege os dados são as regras de acesso (RLS) do banco.
window.CHAMADOS_CONFIG = {
  demo: true,
  url: "https://SEU-PROJETO.supabase.co",
  anonKey: "SUA-CHAVE-ANON",
};

window.CH = {
  importancia: {
    baixa:   { nome: "Baixa",   cor: "#1f9d55", nivel: 1 },
    media:   { nome: "Média",   cor: "#e0a100", nivel: 2 },
    alta:    { nome: "Alta",    cor: "#ea6a0c", nivel: 3 },
    urgente: { nome: "Urgente", cor: "#d92d20", nivel: 4 },
  },
  tipo: {
    pagamento: { nome: "Pagamento",  cor: "#7a3fe0", icone: "💸" },
    a_receber: { nome: "A receber",  cor: "#0f9488", icone: "💰" },
    cadastrar: { nome: "Cadastrar",  cor: "#2563eb", icone: "📝" },
    ligar:     { nome: "Ligar para", cor: "#d6336c", icone: "📞" },
    procurar:  { nome: "Procurar",   cor: "#0b87b0", icone: "🔎" },
    nfe:       { nome: "NFe",        cor: "#a8590b", icone: "🧾" },
    outros:    { nome: "Outros",     cor: "#566170", icone: "📌" },
  },
  status: {
    aberto:       { nome: "Aberto",       cor: "#2563eb" },
    em_andamento: { nome: "Em andamento", cor: "#7a3fe0" },
    pausado:      { nome: "Pausado",      cor: "#c98a00" },
    concluido:    { nome: "Concluído",    cor: "#1f9d55" },
    cancelado:    { nome: "Cancelado",    cor: "#6b7280" },
  },
  cargos: ["Diretoria", "Gerência", "Liderança", "Comercial", "Operacional", "Auxiliar", "T.I", "Jurídico", "Financeiro"],
  cargosAgenda: ["Diretoria", "Gerência"], // veem a agenda (só leitura) e abrem chamados
  opcoesCargo(atual) { return '<option value="">Escolha o cargo</option>' + CH.cargos.map((c) => `<option ${c === atual ? "selected" : ""}>${c}</option>`).join(""); },
  estrelas(n) { return "★".repeat(n) + "☆".repeat(5 - n); },
  diasSemana: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
  fmt(d) {
    if (!d) return "";
    return new Date(d).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
  },
  fmtCurto(d) {
    if (!d) return "";
    const x = new Date(d), hoje = new Date(), am = new Date(); am.setDate(am.getDate() + 1);
    const hora = x.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (x.toDateString() === hoje.toDateString()) return "Hoje, " + hora;
    if (x.toDateString() === am.toDateString()) return "Amanhã, " + hora;
    return x.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "") + ", " + hora;
  },
  repeticaoTexto(c) {
    const t = CH._repTexto(c);
    return t && c.repeticao_ate ? t + " até " + new Date(c.repeticao_ate).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : t;
  },
  _repTexto(c) {
    if (!c.repeticao || c.repeticao === "nenhuma") return "";
    if (c.repeticao === "diaria") return "Todo dia";
    if (c.repeticao === "semanal") return "Toda " + (c.repeticao_dias || []).map((d) => CH.diasSemana[d]).join(", ");
    if (c.repeticao === "mensal") return "Todo dia " + (c.repeticao_dia_mes || "") + " do mês";
    return "";
  },
  esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  },
};
