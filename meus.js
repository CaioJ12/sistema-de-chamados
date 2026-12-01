/* ================= Meus chamados: a pessoa vê os próprios chamados em aberto e pode cancelar com motivo ================= */
const MOTIVOS_CANCEL = { ja_resolvido: "Já resolvido", obsoleto: "Obsoleto", outro: "Outro" };

async function viewMeus() {
  $("view").innerHTML = `
  <div class="page-h"><div><h1>Meus chamados</h1><p>Os que você abriu. Se não precisar mais de algum em aberto, cancele informando o motivo. Quando um for concluído, a devolutiva aparece aqui.</p></div></div>
  <div class="meus" id="meusLista"><div class="empty">Carregando…</div></div>`;
  const [{ data, error }, { data: enc }] = await Promise.all([sb.rpc("meus_chamados_abertos"), sb.rpc("meus_chamados_encerrados")]);
  if (S.view !== "meus") return;
  if (error) return ($("meusLista").innerHTML = `<div class="empty">${esc(error.message)}</div>`);
  const encerrados = (enc || []).length ? `
    <h2 class="enc-titulo">Encerrados nos últimos 60 dias</h2>
    ${enc.map((c) => {
      const t = CH.tipo[c.tipo], ok = c.status === "concluido";
      return `<article class="meu enc ${ok ? "" : "canc"}" style="--c:${t.cor}">
        <div class="meu-h">
          <span class="tag-mini">${t.icone} ${esc(c.tipo === "outros" && c.tipo_outro ? c.tipo_outro : t.nome)}</span>
          <span class="num" style="color:var(--muted)">#${c.id}</span>
          <span class="meu-imp" style="color:${ok ? "var(--ok)" : "var(--muted)"}">${ok ? "✅ Concluído" : "✖ Cancelado"}</span>
        </div>
        <p class="meu-obs">${c.observacoes ? esc(c.observacoes) : `<span style="color:var(--muted)">Sem observações</span>`}</p>
        ${ok
          ? (c.devolutiva ? `<div class="devol"><b>Devolutiva</b>${esc(c.devolutiva)}</div>` : "") + blocoAvaliacao(c)
          : `<div class="devol"><b>Motivo</b>${esc(MOTIVOS_CANCEL[c.cancelado_motivo] || "Cancelado pelo responsável")}${c.cancelado_detalhe ? ": " + esc(c.cancelado_detalhe) : ""}${c.cancelado_por ? ` <span style="color:var(--muted)">(por ${esc(c.cancelado_por)})</span>` : ""}</div>`}
        <div class="meu-f" style="margin-top:10px"><small class="num">Aberto em ${CH.fmt(c.criado_em)}, ${ok ? "concluído" : "cancelado"} em ${CH.fmt(c.encerrado_em)}</small></div>
      </article>`;
    }).join("")}` : "";
  if (!data.length) {
    $("meusLista").innerHTML = `<div class="empty"><b>Nenhum chamado em aberto</b>Quando um chamado for concluído ou cancelado, ele aparece em “Encerrados”.<br><button class="btn sm" style="margin-top:12px" id="mNovo">Abrir um chamado</button></div>` + encerrados;
    $("mNovo").onclick = () => ir("novo");
    return;
  }
  $("meusLista").innerHTML = data.map((c) => {
    const t = CH.tipo[c.tipo];
    return `<article class="meu" data-id="${c.id}" data-rep="${c.repeticao && c.repeticao !== "nenhuma" ? 1 : ""}" style="--c:${t.cor}">
      <div class="meu-h">
        <span class="tag-mini">${t.icone} ${esc(c.tipo === "outros" && c.tipo_outro ? c.tipo_outro : t.nome)}</span>
        <span class="num" style="color:var(--muted)">#${c.id}</span>
        <span class="meu-imp">${meter(c.importancia)} ${CH.importancia[c.importancia].nome}</span>
      </div>
      <p class="meu-obs">${c.observacoes ? esc(c.observacoes) : `<span style="color:var(--muted)">Sem observações</span>`}</p>
      <div class="meu-f"><small class="num">Aberto em ${CH.fmt(c.criado_em)}</small>
        <button class="btn danger sm" data-cancelar>Cancelar chamado</button></div>
      <div class="meu-anx" data-meu-anx="${c.id}"></div>
      <div class="cancel-box hidden"></div>
    </article>`;
  }).join("") + encerrados;
  document.querySelectorAll("[data-meu-anx]").forEach((el) => montarAnexos(el, +el.dataset.meuAnx, { podeAdicionar: true, podeRemover: false }));
}

document.addEventListener("click", async (e) => {
  if (S.view !== "meus") return;
  const art = e.target.closest(".meu"); if (!art) return;
  const box = art.querySelector(".cancel-box");
  if (e.target.closest("[data-cancelar]")) {
    document.querySelectorAll(".cancel-box").forEach((b) => { if (b !== box) { b.classList.add("hidden"); b.innerHTML = ""; } });
    box.classList.remove("hidden");
    box.innerHTML = `
      <b>Por que cancelar?</b>
      <div class="rep-pick" style="margin:10px 0">
        ${Object.entries(MOTIVOS_CANCEL).map(([k, n]) => `<label><input type="radio" name="mot-${art.dataset.id}" value="${k}"><span>${n}</span></label>`).join("")}
      </div>
      <textarea class="input" maxlength="500" placeholder="Explique em poucas palavras (obrigatório se escolher Outro)" style="min-height:70px"></textarea>
      ${art.dataset.rep ? `<div class="serie-pick" style="margin-top:10px"><b>Este chamado se repete.</b>
        <div class="rep-pick" style="margin:8px 0 0">
          <label><input type="radio" name="serie-${art.dataset.id}" value="esta" checked><span>Só esta vez</span></label>
          <label><input type="radio" name="serie-${art.dataset.id}" value="serie"><span>Encerrar a repetição</span></label>
        </div></div>` : ""}
      <div class="inline" style="margin-top:10px">
        <button class="btn danger" data-confirmar style="background:var(--err);color:#fff;border-color:var(--err)">Confirmar cancelamento</button>
        <button class="btn quiet" data-voltar>Voltar</button>
      </div>
      <div class="cmsg" role="alert"></div>`;
    box.querySelector('input[name^="mot-"]').focus();
    return;
  }
  if (e.target.closest("[data-voltar]")) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  const conf = e.target.closest("[data-confirmar]");
  if (conf) {
    const motivo = box.querySelector('input[name^="mot-"]:checked')?.value, detalhe = box.querySelector("textarea").value.trim();
    const encerrar = box.querySelector('input[name^="serie-"]:checked')?.value === "serie";
    const erro = (t) => (box.querySelector(".cmsg").innerHTML = `<div class="alert err">${esc(t)}</div>`);
    if (!motivo) return erro("Escolha o motivo do cancelamento.");
    if (motivo === "outro" && !detalhe) return erro("Escreva o motivo do cancelamento.");
    conf.disabled = true;
    const { error } = await sb.rpc("cancelar_chamado", { p_id: +art.dataset.id, p_motivo: motivo, p_detalhe: detalhe || null, p_encerrar_serie: encerrar });
    conf.disabled = false;
    if (error) return erro(error.message);
    toast(`Chamado #${art.dataset.id} cancelado`);
    viewMeus();
  }
});

/* ---------- avaliação do atendimento ---------- */
function blocoAvaliacao(c, editando = false) {
  if (c.avaliacao_nota && !editando) return `
    <div class="aval feita" data-id="${c.id}" data-nota="${c.avaliacao_nota}" data-com="${esc(c.avaliacao_comentario || "")}">
      <b>Sua avaliação</b> <span class="stars-ro" aria-label="${c.avaliacao_nota} de 5">${CH.estrelas(c.avaliacao_nota)}</span>
      ${c.avaliacao_comentario ? `<p>“${esc(c.avaliacao_comentario)}”</p>` : ""}
      <button class="link" data-reavaliar style="font-size:.86rem">Mudar avaliação</button>
    </div>`;
  const n = c.avaliacao_nota || 0;
  return `
    <div class="aval" data-id="${c.id}" data-nota="${n}">
      <b>Como foi o atendimento?</b>
      <div class="stars" role="radiogroup" aria-label="Nota de 1 a 5">
        ${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="${i === n}" aria-label="${i} estrela${i > 1 ? "s" : ""}" data-estrela="${i}" class="${i <= n ? "on" : ""}">★</button>`).join("")}
        <span class="stars-txt">${["", "Ruim", "Fraco", "Ok", "Bom", "Ótimo"][n] || ""}</span>
      </div>
      <textarea class="input" maxlength="500" placeholder="Quer comentar? (opcional)" style="min-height:60px">${esc(c.avaliacao_comentario || "")}</textarea>
      <div class="inline" style="margin-top:8px"><button class="btn sm" data-avaliar>Enviar avaliação</button></div>
      <div class="amsg" role="alert"></div>
    </div>`;
}
document.addEventListener("click", async (e) => {
  if (S.view !== "meus") return;
  const av = e.target.closest(".aval"); if (!av) return;
  const st = e.target.closest("[data-estrela]");
  if (st) {
    const n = +st.dataset.estrela; av.dataset.nota = n;
    av.querySelectorAll("[data-estrela]").forEach((b) => { b.classList.toggle("on", +b.dataset.estrela <= n); b.setAttribute("aria-checked", +b.dataset.estrela === n); });
    av.querySelector(".stars-txt").textContent = ["", "Ruim", "Fraco", "Ok", "Bom", "Ótimo"][n];
    return;
  }
  if (e.target.closest("[data-reavaliar]")) {
    const tmp = document.createElement("div");
    tmp.innerHTML = blocoAvaliacao({ id: +av.dataset.id, avaliacao_nota: +av.dataset.nota, avaliacao_comentario: av.dataset.com }, true);
    av.replaceWith(tmp.firstElementChild);
    return;
  }
  const btn = e.target.closest("[data-avaliar]");
  if (btn) {
    const nota = +av.dataset.nota;
    if (!nota) return (av.querySelector(".amsg").innerHTML = '<div class="alert err">Escolha de 1 a 5 estrelas.</div>');
    btn.disabled = true;
    const { error } = await sb.rpc("avaliar_chamado", { p_id: +av.dataset.id, p_nota: nota, p_comentario: av.querySelector("textarea").value.trim() || null });
    btn.disabled = false;
    if (error) return (av.querySelector(".amsg").innerHTML = `<div class="alert err">${esc(error.message)}</div>`);
    toast("Obrigado pela avaliação!");
    viewMeus();
  }
});
