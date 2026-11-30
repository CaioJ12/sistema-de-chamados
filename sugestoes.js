/* ================= Sugestões de mudança na agenda =================
   Diretoria/Gerência sugerem (na ficha ou arrastando um bloco); o administrador aceita ou recusa. */

S.sugestoes = [];
const ehGestao = () => !ehAdmin() && podeVerAgenda();

async function carregarSugestoes() {
  if (!S.me || !podeVerAgenda()) { S.sugestoes = []; return; }
  const q = sb.from("sugestoes").select("*").order("criado_em", { ascending: false });
  const { data, error } = ehAdmin() ? await q.eq("status", "pendente") : await q.eq("autor_id", S.me.id).limit(30);
  S.sugestoes = error ? [] : data || [];
  const nb = $("nav")?.querySelector('[data-v="agenda"]');
  if (nb) {
    const n = ehAdmin() ? S.sugestoes.filter((s) => s.status === "pendente").length : 0;
    nb.innerHTML = "Agenda" + (n ? ` <span class="nbadge" title="${n} sugest${n > 1 ? "ões" : "ão"} para decidir">${n}</span>` : "");
  }
}
const sugestoesPendentesDe = (id) => S.sugestoes.filter((s) => s.chamado_id === id && s.status === "pendente");

function textoMudancas(s, c) {
  const p = [];
  if (s.novo_agendado_para) p.push(`horário <b>${esc(CH.fmtCurto(s.novo_agendado_para))}</b>${c?.agendado_para ? ` <span class="was">(era ${esc(CH.fmtCurto(c.agendado_para))})</span>` : ""}`);
  if (s.nova_importancia) p.push(`importância <b>${CH.importancia[s.nova_importancia].nome}</b>${c ? ` <span class="was">(era ${CH.importancia[c.importancia].nome})</span>` : ""}`);
  if (s.nova_duracao_min) p.push(`duração <b>${duracao(s.nova_duracao_min * 60000)}</b>${c ? ` <span class="was">(era ${duracao((c.duracao_min || 30) * 60000)})</span>` : ""}`);
  return p.join(", ") || "só um comentário";
}
const statusSug = { pendente: ["Aguardando", "#e0a100"], aceita: ["Aceita", "#1f9d55"], recusada: ["Recusada", "#d92d20"] };

function cartaoSugestao(s, { comBotoes, comChamado }) {
  const c = S.chamados.find((x) => x.id === s.chamado_id);
  const titulo = c ? (c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c)) : "";
  return `<div class="sug" data-sug="${s.id}">
    <div class="sug-h"><b>${esc(s.autor_nome)}</b>${s.autor_cargo ? `<span class="was">, ${esc(s.autor_cargo)}</span>` : ""}
      ${comBotoes ? "" : `<span class="pill" style="--c:${statusSug[s.status][1]};margin-left:auto">${statusSug[s.status][0]}</span>`}</div>
    ${comChamado && c ? `<button type="button" class="sug-ch" data-abrir="${c.id}">#${c.id} ${esc(titulo)}</button>` : ""}
    <p>Sugere ${textoMudancas(s, c)}.</p>
    ${s.comentario ? `<p class="sug-com">“${esc(s.comentario)}”</p>` : ""}
    ${s.resposta ? `<p class="sug-resp">Resposta: ${esc(s.resposta)}</p>` : ""}
    <small class="was num">${CH.fmt(s.criado_em)}</small>
    ${comBotoes ? `<div class="sug-acts"><button type="button" class="btn sm" data-decidir="aceitar">Aceitar</button><button type="button" class="btn quiet sm" data-decidir="recusar">Recusar</button></div>` : ""}
  </div>`;
}

// bloco no topo da fila lateral da agenda
function painelSugestoes() {
  if (ehAdmin()) {
    const l = S.sugestoes.filter((s) => s.status === "pendente");
    if (!l.length) return "";
    return `<div class="sug-box"><div class="tray-h"><b>Sugestões da gestão</b><small>${l.length} para decidir</small></div>
      ${agruparSugestoes(l, true)}</div>`;
  }
  if (ehGestao()) {
    return `<div class="sug-box"><div class="tray-h"><b>Minhas sugestões</b><small>${S.sugestoes.length || "Nenhuma"}</small></div>
      <p class="tray-tip">Clique num bloco para sugerir uma mudança, ou use “Reorganizar agenda” para mexer em vários blocos e enviar tudo de uma vez.</p>
      ${agruparSugestoes(S.sugestoes.slice(0, 30), false)}</div>`;
  }
  return "";
}

// seção na ficha do chamado
function secaoSugestoes(c, admin) {
  if (admin) {
    const l = sugestoesPendentesDe(c.id);
    return l.length ? `<div class="sec"><b>Sugestões pendentes</b>${l.map((s) => cartaoSugestao(s, { comBotoes: true })).join("")}</div>` : "";
  }
  if (!ehGestao()) return "";
  const minhas = S.sugestoes.filter((s) => s.chamado_id === c.id);
  const durs = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480];
  return `
    ${minhas.length ? `<div class="sec"><b>Suas sugestões neste chamado</b>${minhas.map((s) => cartaoSugestao(s, { comBotoes: false })).join("")}</div>` : ""}
    ${ativo(c) ? `
    <form class="sec sug-form" id="fSug" novalidate>
      <b>Sugerir mudança</b>
      <p class="was" style="margin:0 0 12px;font-size:.9rem">O administrador recebe a sugestão e decide se aceita. Mude só o que quiser.</p>
      <label class="field"><span>Novo dia e hora</span><input class="input" type="datetime-local" id="sgQuando" value="${localInput(c.agendado_para)}" /></label>
      <div class="row2">
        <label class="field"><span>Importância</span><select class="input" id="sgImp">${Object.entries(CH.importancia).map(([k, i]) => `<option value="${k}" ${k === c.importancia ? "selected" : ""}>${i.nome}</option>`).join("")}</select></label>
        <label class="field"><span>Duração</span><select class="input" id="sgDur">${durs.concat([c.duracao_min || 30]).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b)
          .map((v) => `<option value="${v}" ${v === (c.duracao_min || 30) ? "selected" : ""}>${duracao(v * 60000)}</option>`).join("")}</select></label>
      </div>
      <label class="field"><span>Comentário <small>(por que mudar)</small></span><textarea class="input" id="sgCom" maxlength="1000" style="min-height:80px"></textarea></label>
      <button class="btn" id="sgEnviar">Enviar sugestão</button>
      <div id="sgMsg" role="alert"></div>
    </form>` : ""}`;
}

function ligarSugestoes(c, admin) {
  const f = $("fSug");
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const quando = $("sgQuando").value ? new Date($("sgQuando").value).toISOString() : null;
    const mudouQuando = quando && (!c.agendado_para || new Date(quando).getTime() !== new Date(c.agendado_para).getTime());
    const p = {
      p_chamado_id: c.id,
      p_novo_agendado_para: mudouQuando ? quando : null,
      p_nova_importancia: $("sgImp").value !== c.importancia ? $("sgImp").value : null,
      p_nova_duracao_min: +$("sgDur").value !== (c.duracao_min || 30) ? +$("sgDur").value : null,
      p_comentario: $("sgCom").value.trim() || null,
    };
    if (!p.p_novo_agendado_para && !p.p_nova_importancia && !p.p_nova_duracao_min && !p.p_comentario)
      return ($("sgMsg").innerHTML = `<div class="alert err">Mude algum campo ou escreva um comentário.</div>`);
    $("sgEnviar").disabled = true;
    const { error } = await sb.rpc("sugerir_mudanca", p);
    $("sgEnviar").disabled = false;
    if (error) return ($("sgMsg").innerHTML = `<div class="alert err">${esc(error.message)}</div>`);
    toast("Sugestão enviada ao administrador");
    await carregarPainel();
    abrirFicha(S.chamados.find((x) => x.id === c.id), false);
  };
}

async function decidir(id, aceitar) {
  let resposta = null;
  if (!aceitar) { resposta = prompt("Recusar a sugestão. Quer deixar uma resposta para quem sugeriu? (opcional)"); if (resposta === null) return; }
  const { error } = await sb.rpc("decidir_sugestao", { p_id: id, p_aceitar: aceitar, p_resposta: resposta || null });
  if (error) return toast("Não salvou: " + error.message);
  toast(aceitar ? "Sugestão aceita e aplicada" : "Sugestão recusada");
  const aberta = document.querySelector(".sheet [data-sug]") ? S.sugestoes.find((s) => s.id === id)?.chamado_id : null;
  await carregarPainel();
  if (aberta) abrirFicha(S.chamados.find((x) => x.id === aberta), true);
}

document.addEventListener("click", (e) => {
  const d = e.target.closest("[data-decidir]");
  if (d) { decidir(+d.closest("[data-sug]").dataset.sug, d.dataset.decidir === "aceitar"); return; }
  const a = e.target.closest("[data-abrir]");
  if (a) { const c = S.chamados.find((x) => x.id === +a.dataset.abrir); if (c) abrirFicha(c, ehAdmin()); }
});

// gestão arrastou um bloco: vira sugestão de novo horário
async function sugerirPorArraste(c, novaData) {
  const com = prompt(`Sugerir mudar #${c.id} para ${CH.fmt(novaData)}?\n\nSe quiser, explique o motivo (opcional):`);
  if (com === null) return;
  const { error } = await sb.rpc("sugerir_mudanca", { p_chamado_id: c.id, p_novo_agendado_para: novaData, p_comentario: com.trim() || null });
  if (error) return toast(error.message);
  toast("Sugestão enviada ao administrador");
  carregarPainel();
}
