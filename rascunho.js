/* ================= Reorganizar a agenda de uma vez (rascunho) e pré-visualizar propostas =================
   S.sobre guarda mudanças só na tela: no rascunho da gestão ou na pré-visualização do administrador. */

S.sobre = null;
const CAMPOS_SOBRE = ["agendado_para", "duracao_min", "importancia", "auto_agendado"];
const mesmoValor = (k, a, b) => (k === "agendado_para" ? +new Date(a || 0) === +new Date(b || 0) : a === b);

function iniciarSobre(modo, lote = null) { S.sobre = { modo, lote, orig: new Map(), novos: new Map(), alterados: new Set() }; }
function aplicarLocal(c, campos) {
  const so = S.sobre;
  if (!so.orig.has(c.id)) so.orig.set(c.id, Object.fromEntries(CAMPOS_SOBRE.map((k) => [k, c[k]])));
  Object.assign(c, campos);
  so.novos.set(c.id, { ...(so.novos.get(c.id) || {}), ...campos });
  const o = so.orig.get(c.id);
  if (["agendado_para", "duracao_min", "importancia"].every((k) => mesmoValor(k, c[k], o[k]))) so.alterados.delete(c.id);
  else so.alterados.add(c.id);
}
// depois de recarregar os dados do banco, reaplica o rascunho por cima
function reaplicarSobre() {
  if (!S.sobre) return;
  const novos = S.sobre.novos;
  S.sobre.orig = new Map(); S.sobre.novos = new Map(); S.sobre.alterados = new Set();
  for (const [id, campos] of novos) { const c = S.chamados.find((x) => x.id === id); if (c) aplicarLocal(c, campos); }
}
function encerrarSobre() {
  if (!S.sobre) return;
  for (const [id, o] of S.sobre.orig) { const c = S.chamados.find((x) => x.id === id); if (c) Object.assign(c, o); }
  S.sobre = null;
  renderAgenda();
}
function sairSobre() {
  if (S.sobre?.modo === "rascunho" && S.sobre.alterados.size && !confirm("Descartar a reorganização que você ainda não enviou?")) return false;
  encerrarSobre();
  return true;
}

function iniciarRascunho() {
  iniciarSobre("rascunho");
  renderAgenda();
  toast("Modo rascunho: arraste os blocos à vontade");
}

function renderBanner() {
  const el = $("agBanner"); if (!el) return;
  const so = S.sobre;
  if (!so) { el.innerHTML = ""; return; }
  const n = so.alterados.size;
  if (so.modo === "rascunho") {
    el.innerHTML = `
      <div class="ag-banner draft">
        <div class="tx"><b>Reorganizando a agenda</b><span>Arraste e estique os blocos como quiser. Nada muda até o administrador aceitar.</span></div>
        <div class="acts">
          <button class="btn quiet sm" id="bnOrg">Organizar por relevância</button>
          <button class="btn quiet sm" id="bnDesc">Descartar</button>
          <button class="btn emph" id="bnEnviar" ${n ? "" : "disabled"}>Enviar proposta${n ? ` (${n} mudança${n > 1 ? "s" : ""})` : ""}</button>
        </div>
      </div>`;
    $("bnDesc").onclick = () => { if (sairSobre()) toast("Rascunho descartado"); };
    $("bnOrg").onclick = () => {
      const { plano } = planejar(S.chamados);
      plano.forEach(({ c, quando }) => aplicarLocal(c, { agendado_para: quando.toISOString(), auto_agendado: true }));
      renderAgenda();
      toast(plano.length ? `${plano.length} bloco${plano.length > 1 ? "s" : ""} reorganizado${plano.length > 1 ? "s" : ""} no rascunho` : "Nada para reorganizar");
    };
    $("bnEnviar").onclick = enviarProposta;
  } else {
    const l = S.sugestoes.filter((s) => s.lote === so.lote && s.status === "pendente");
    const s0 = l[0] || {};
    el.innerHTML = `
      <div class="ag-banner preview">
        <div class="tx"><b>Pré-visualização: proposta de ${esc(s0.autor_nome || "")}${s0.autor_cargo ? `, ${esc(s0.autor_cargo)}` : ""}</b>
          <span>${l.length} mudança${l.length > 1 ? "s" : ""} destacada${l.length > 1 ? "s" : ""} na agenda.${s0.comentario ? ` “${esc(s0.comentario)}”` : ""}</span></div>
        <div class="acts">
          <button class="btn quiet sm" id="bnFechar">Fechar</button>
          <button class="btn quiet sm" id="bnRecusar">Recusar</button>
          <button class="btn emph" id="bnAceitar">Aceitar tudo</button>
        </div>
      </div>`;
    $("bnFechar").onclick = () => encerrarSobre();
    $("bnRecusar").onclick = () => decidirLote(so.lote, false);
    $("bnAceitar").onclick = () => decidirLote(so.lote, true);
  }
}

async function enviarProposta() {
  const so = S.sobre; if (!so?.alterados.size) return;
  const itens = [...so.alterados].map((id) => {
    const c = S.chamados.find((x) => x.id === id), o = so.orig.get(id), it = { chamado_id: id };
    if (!mesmoValor("agendado_para", c.agendado_para, o.agendado_para)) it.agendado_para = c.agendado_para;
    if (c.duracao_min !== o.duracao_min) it.duracao_min = c.duracao_min;
    if (c.importancia !== o.importancia) it.importancia = c.importancia;
    return it;
  });
  const com = prompt(`Enviar ${itens.length} mudança${itens.length > 1 ? "s" : ""} ao administrador?\n\nSe quiser, explique a reorganização (opcional):`);
  if (com === null) return;
  $("bnEnviar").disabled = true;
  const { error } = await sb.rpc("sugerir_lote", { p_itens: itens, p_comentario: com.trim() || null });
  if (error) { $("bnEnviar").disabled = false; return toast(error.message); }
  encerrarSobre();
  toast("Proposta enviada ao administrador");
  carregarPainel();
}

function verProposta(lote) {
  if (S.sobre) encerrarSobre();
  const l = S.sugestoes.filter((s) => s.lote === lote && s.status === "pendente");
  if (!l.length) return toast("Esta proposta já foi decidida");
  iniciarSobre("previa", lote);
  for (const s of l) {
    const c = S.chamados.find((x) => x.id === s.chamado_id); if (!c) continue;
    const campos = {};
    if (s.novo_agendado_para) campos.agendado_para = s.novo_agendado_para;
    if (s.nova_duracao_min) campos.duracao_min = s.nova_duracao_min;
    if (s.nova_importancia) campos.importancia = s.nova_importancia;
    aplicarLocal(c, campos);
  }
  const primeira = l.map((s) => s.novo_agendado_para).filter(Boolean).sort()[0];
  if (primeira) AG.ref = new Date(primeira);
  fecharFicha();
  if (S.view !== "agenda") ir("agenda"); else renderAgenda();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function decidirLote(lote, aceitar) {
  let resposta = null;
  if (!aceitar) { resposta = prompt("Recusar a proposta inteira. Quer deixar uma resposta? (opcional)"); if (resposta === null) return; }
  const { data, error } = await sb.rpc("decidir_lote", { p_lote: lote, p_aceitar: aceitar, p_resposta: resposta || null });
  if (error) return toast("Não salvou: " + error.message);
  if (S.sobre?.lote === lote) encerrarSobre();
  toast(aceitar ? `Proposta aceita: ${data} mudança${data > 1 ? "s" : ""} aplicada${data > 1 ? "s" : ""}` : "Proposta recusada");
  carregarPainel();
}

function cartaoLote(grupo, comBotoes) {
  const s0 = grupo[0];
  const linhas = grupo.map((s) => {
    const c = S.chamados.find((x) => x.id === s.chamado_id);
    const t = c ? (c.observacoes ? c.observacoes.split("\n")[0] : tipoNome(c)) : "#" + s.chamado_id;
    const orig = S.sobre?.orig.get(s.chamado_id) || c || {};
    const p = [];
    if (s.novo_agendado_para) p.push(`${orig.agendado_para ? esc(CH.fmtCurto(orig.agendado_para)) + " → " : ""}<b>${esc(CH.fmtCurto(s.novo_agendado_para))}</b>`);
    if (s.nova_duracao_min) p.push(`<b>${duracao(s.nova_duracao_min * 60000)}</b>`);
    if (s.nova_importancia) p.push(`<b>${CH.importancia[s.nova_importancia].nome}</b>`);
    return `<li><span class="num">#${s.chamado_id}</span> ${esc(t)}: ${p.join(", ")}</li>`;
  }).join("");
  return `<div class="sug lote" data-lote-id="${s0.lote}">
    <div class="sug-h"><b>${esc(s0.autor_nome)}</b>${s0.autor_cargo ? `<span class="was">, ${esc(s0.autor_cargo)}</span>` : ""}
      ${comBotoes ? "" : `<span class="pill" style="--c:${statusSug[s0.status][1]};margin-left:auto">${statusSug[s0.status][0]}</span>`}</div>
    <p>Propôs reorganizar a agenda: <b>${grupo.length} mudança${grupo.length > 1 ? "s" : ""}</b>.</p>
    ${s0.comentario ? `<p class="sug-com">“${esc(s0.comentario)}”</p>` : ""}
    <ul class="lote-list">${linhas}</ul>
    ${s0.resposta ? `<p class="sug-resp">Resposta: ${esc(s0.resposta)}</p>` : ""}
    <small class="was num">${CH.fmt(s0.criado_em)}</small>
    ${comBotoes ? `<div class="sug-acts"><button type="button" class="btn quiet sm" data-lote-acao="ver">Ver na agenda</button><button type="button" class="btn sm" data-lote-acao="aceitar">Aceitar tudo</button><button type="button" class="btn quiet sm" data-lote-acao="recusar">Recusar</button></div>` : ""}
  </div>`;
}
// as sugestões de uma mesma proposta viram um cartão só
function agruparSugestoes(lista, comBotoes) {
  const vistos = new Set(), out = [];
  for (const s of lista) {
    if (!s.lote) { out.push(cartaoSugestao(s, { comBotoes, comChamado: true })); continue; }
    if (vistos.has(s.lote)) continue;
    vistos.add(s.lote);
    out.push(cartaoLote(lista.filter((x) => x.lote === s.lote), comBotoes));
  }
  return out.join("");
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lote-acao]"); if (!b) return;
  const lote = b.closest("[data-lote-id]").dataset.loteId;
  if (b.dataset.loteAcao === "ver") verProposta(lote);
  else decidirLote(lote, b.dataset.loteAcao === "aceitar");
});
