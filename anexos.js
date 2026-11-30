/* ================= Anexos dos chamados (boleto, NFe, prints...) =================
   Arquivos privados: só quem abriu o chamado, o administrador e Diretoria/Gerência conseguem abrir. */
const ANEXO_MAX_MB = 10, ANEXO_MAX_QTD = 5;
const ACEITOS = ".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,.gif,.xml,.txt,.csv,.xlsx,.xls,.docx,.doc";
const MIME_POR_EXT = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic", heif: "image/heif", gif: "image/gif",
  xml: "application/xml", txt: "text/plain", csv: "text/csv", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
};
const extDe = (n) => (n.split(".").pop() || "").toLowerCase();
const iconeAnexo = (n) => ({ pdf: "📄", xml: "🧾", png: "🖼", jpg: "🖼", jpeg: "🖼", webp: "🖼", heic: "🖼", heif: "🖼", gif: "🖼", xlsx: "📊", xls: "📊", csv: "📊", docx: "📝", doc: "📝" })[extDe(n)] || "📎";
const tamanhoTxt = (b) => (b >= 1048576 ? (b / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");

function validarArquivo(f) {
  if (!MIME_POR_EXT[extDe(f.name)]) return `“${f.name}”: tipo não aceito. Envie PDF, imagem, XML, planilha ou documento.`;
  if (f.size > ANEXO_MAX_MB * 1048576) return `“${f.name}” tem ${tamanhoTxt(f.size)}; o limite é ${ANEXO_MAX_MB} MB.`;
  return null;
}
async function enviarArquivo(chamadoId, f) {
  const seguro = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-80);
  const caminho = `${chamadoId}/${crypto.randomUUID().slice(0, 8)}-${seguro}`;
  const tipo = MIME_POR_EXT[extDe(f.name)] || f.type;
  const up = await sb.storage.from("anexos").upload(caminho, f, { contentType: tipo, upsert: false });
  if (up.error) throw new Error(`“${f.name}”: ${up.error.message}`);
  const { error } = await sb.rpc("registrar_anexo", { p_caminho: caminho, p_nome: f.name, p_tipo: tipo, p_tamanho: f.size });
  if (error) throw new Error(`“${f.name}”: ${error.message}`);
}
async function abrirAnexo(caminho) {
  const janela = window.open("", "_blank");
  const { data, error } = await sb.storage.from("anexos").createSignedUrl(caminho, 300);
  if (error) { janela?.close(); return toast("Não abriu: " + error.message); }
  if (janela) janela.location = data.signedUrl; else location.href = data.signedUrl;
}

/* ---------- escolha de arquivos no Novo chamado ---------- */
S.novosAnexos = [];
function campoAnexos() {
  S.novosAnexos = [];
  return `
    <div class="field group">
      <span>Anexos <small>(opcional: boleto, NFe, print, foto… até ${ANEXO_MAX_QTD} arquivos de ${ANEXO_MAX_MB} MB)</small></span>
      <label class="drop" id="anxDrop">
        <input type="file" id="anxInput" multiple accept="${ACEITOS}" />
        <span>📎 <b>Escolher arquivos</b> ou arraste aqui</span>
      </label>
      <div class="anx-lista" id="anxLista"></div>
      <div id="anxMsg" role="alert"></div>
    </div>`;
}
function ligarCampoAnexos() {
  const inp = $("anxInput"); if (!inp) return;
  const adicionar = (files) => {
    $("anxMsg").innerHTML = "";
    for (const f of files) {
      const e = validarArquivo(f);
      if (e) { $("anxMsg").innerHTML = `<div class="alert err">${esc(e)}</div>`; continue; }
      if (S.novosAnexos.length >= ANEXO_MAX_QTD) { $("anxMsg").innerHTML = `<div class="alert err">No máximo ${ANEXO_MAX_QTD} arquivos.</div>`; break; }
      S.novosAnexos.push(f);
    }
    desenhar();
  };
  const desenhar = () => {
    $("anxLista").innerHTML = S.novosAnexos.map((f, i) =>
      `<div class="anx"><span>${iconeAnexo(f.name)}</span><span class="nm">${esc(f.name)}</span><small>${tamanhoTxt(f.size)}</small><button type="button" class="link" data-anx-rm="${i}" aria-label="Remover ${esc(f.name)}">Remover</button></div>`).join("");
  };
  inp.onchange = () => { adicionar([...inp.files]); inp.value = ""; };
  $("anxLista").onclick = (e) => { const b = e.target.closest("[data-anx-rm]"); if (b) { S.novosAnexos.splice(+b.dataset.anxRm, 1); desenhar(); } };
  const drop = $("anxDrop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => adicionar([...e.dataTransfer.files]));
}
// depois que o chamado é criado
async function enviarAnexosNovos(chamadoId, aoProgredir) {
  const lista = S.novosAnexos.slice(), erros = [];
  for (let i = 0; i < lista.length; i++) {
    aoProgredir?.(i + 1, lista.length);
    try { await enviarArquivo(chamadoId, lista[i]); } catch (e) { erros.push(e.message); }
  }
  S.novosAnexos = [];
  return { enviados: lista.length - erros.length, erros };
}

/* ---------- lista de anexos (ficha do chamado e Meus chamados) ---------- */
async function listaAnexosHTML(chamadoId, { podeAdicionar, podeRemover }) {
  const { data } = await sb.from("chamado_anexos").select("*").eq("chamado_id", chamadoId).order("criado_em");
  const itens = (data || []).map((a) => `
    <div class="anx">
      <span>${iconeAnexo(a.nome)}</span>
      <button type="button" class="link nm" data-anx-abrir="${esc(a.caminho)}">${esc(a.nome)}</button>
      <small>${a.tamanho ? tamanhoTxt(a.tamanho) + ", " : ""}${esc(a.enviado_por || "")}</small>
      ${podeRemover ? `<button type="button" class="link" data-anx-del="${a.id}" data-anx-cam="${esc(a.caminho)}" style="color:var(--err)">Remover</button>` : ""}
    </div>`).join("");
  return `<div class="anx-lista">${itens || '<small style="color:var(--muted)">Nenhum anexo.</small>'}</div>
    ${podeAdicionar ? `<label class="btn quiet sm anx-add">📎 Adicionar anexo<input type="file" multiple accept="${ACEITOS}" data-anx-add="${chamadoId}" hidden /></label>` : ""}
    <div class="anx-msg" role="alert"></div>`;
}
async function montarAnexos(el, chamadoId, opts) {
  if (!el) return;
  el.innerHTML = await listaAnexosHTML(chamadoId, opts);
  el.dataset.chamado = chamadoId;
  el._opts = opts;
}
document.addEventListener("click", async (e) => {
  const ab = e.target.closest("[data-anx-abrir]");
  if (ab) { e.preventDefault(); return abrirAnexo(ab.dataset.anxAbrir); }
  const del = e.target.closest("[data-anx-del]");
  if (del) {
    if (!confirm("Remover este anexo? O arquivo será apagado.")) return;
    await sb.storage.from("anexos").remove([del.dataset.anxCam]);
    const { error } = await sb.from("chamado_anexos").delete().eq("id", +del.dataset.anxDel);
    if (error) return toast("Não removeu: " + error.message);
    const box = del.closest("[data-chamado]"); toast("Anexo removido");
    if (box) montarAnexos(box, +box.dataset.chamado, box._opts);
  }
});
document.addEventListener("change", async (e) => {
  const inp = e.target.closest("[data-anx-add]"); if (!inp) return;
  const box = inp.closest("[data-chamado]"), msg = box?.querySelector(".anx-msg");
  const files = [...inp.files]; inp.value = "";
  const erros = [];
  for (const f of files.slice(0, ANEXO_MAX_QTD)) {
    const v = validarArquivo(f); if (v) { erros.push(v); continue; }
    try { if (msg) msg.innerHTML = `<small style="color:var(--muted)">Enviando ${esc(f.name)}…</small>`; await enviarArquivo(+inp.dataset.anxAdd, f); }
    catch (err) { erros.push(err.message); }
  }
  if (box) await montarAnexos(box, +box.dataset.chamado, box._opts);
  const m = box?.querySelector(".anx-msg");
  if (m && erros.length) m.innerHTML = `<div class="alert err">${erros.map(esc).join("<br>")}</div>`;
  else toast("Anexo enviado");
});
