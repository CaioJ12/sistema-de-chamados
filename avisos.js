/* ================= Avisos de novo chamado (notificação no celular/computador) ================= */
const URL_AVISOS = CHAMADOS_CONFIG.url + "/functions/v1/avisos";
const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const suportaPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function b64uParaBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function registroSW() { return navigator.serviceWorker.register("./sw.js"); }
async function inscricaoAtual() {
  if (!suportaPush) return null;
  const reg = await navigator.serviceWorker.getRegistration("./");
  return reg ? reg.pushManager.getSubscription() : null;
}
function nomeAparelho() {
  const ua = navigator.userAgent;
  const so = /android/i.test(ua) ? "Android" : ehIOS ? "iPhone/iPad" : /windows/i.test(ua) ? "Windows" : /mac/i.test(ua) ? "Mac" : "Computador";
  const nav = /edg/i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Navegador";
  return `${nav} no ${so}`;
}

async function ativarAvisos() {
  if (ehIOS && !instalado) throw new Error("No iPhone, primeiro adicione o site à Tela de Início (botão Compartilhar → “Adicionar à Tela de Início”) e abra por lá.");
  if (!suportaPush) throw new Error("Este navegador não aceita notificações. Use Chrome, Edge, Firefox ou Safari atualizado.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("As notificações foram bloqueadas. Libere nas configurações do navegador para este site e tente de novo.");
  const reg = await registroSW();
  await navigator.serviceWorker.ready;
  const { publicKey } = await fetch(URL_AVISOS + "?acao=chave").then((r) => r.json());
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uParaBytes(publicKey) });
  const j = sub.toJSON();
  const { error } = await sb.rpc("salvar_inscricao", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_aparelho: nomeAparelho() });
  if (error) throw new Error(error.message);
}
async function desativarAvisos() {
  const sub = await inscricaoAtual();
  if (sub) { await sb.rpc("remover_inscricao", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
}
async function testarAvisos() {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(URL_AVISOS, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token, apikey: CHAMADOS_CONFIG.anonKey },
    body: JSON.stringify({ acao: "teste" }),
  }).then((x) => x.json());
  if (r.error) throw new Error(r.error);
  return r;
}

// seção em "Minha conta" (só para administradores, que são quem recebe os avisos)
async function montarSecaoAvisos() {
  const box = $("avisosBox"); if (!box) return;
  if (CHAMADOS_CONFIG.demo) {
    box.innerHTML = `<h2>Avisos no celular</h2><p style="color:var(--muted);margin:0">Na versão instalada, cada pessoa ativa aqui as notificações do aparelho (novo chamado, cancelamento, conclusão com devolutiva, avaliação). Na demonstração elas ficam desligadas, porque não há servidor.</p>`;
    return;
  }
  const sub = await inscricaoAtual().catch(() => null);
  const { data: meus } = await sb.from("push_inscricoes").select("aparelho, criado_em").order("criado_em");
  const msg = (t, ok) => ($("avMsg").innerHTML = `<div class="alert ${ok ? "ok" : "err"}">${esc(t)}</div>`);
  box.innerHTML = `
    <h2>Avisos no celular</h2>
    <p class="was" style="margin:-6px 0 14px;color:var(--muted);font-size:.92rem">${ehAdmin() ? "Receba uma notificação na hora em que alguém abrir ou cancelar um chamado." : "Receba uma notificação quando o seu chamado for concluído, com a devolutiva."} Funciona mesmo com o site fechado. Ative em cada aparelho que quiser usar.</p>
    ${sub ? `<div class="alert ok" style="margin:0 0 12px">Ativo neste aparelho (${esc(nomeAparelho())}).</div>`
          : ehIOS && !instalado ? `<div class="alert err" style="margin:0 0 12px">No iPhone: toque em Compartilhar → “Adicionar à Tela de Início”, abra o Chamados pelo ícone e volte aqui.</div>` : ""}
    <div class="inline">
      ${sub ? `<button class="btn" id="avTestar">Enviar aviso de teste</button><button class="btn quiet" id="avDesativar">Desativar neste aparelho</button>`
            : `<button class="btn" id="avAtivar">Ativar avisos neste aparelho</button>`}
    </div>
    <div id="avMsg" role="alert"></div>
    ${meus?.length ? `<p style="margin:14px 0 4px;font-weight:600;font-size:.9rem">Aparelhos ativados</p>
      <ul style="margin:0;padding-left:18px;color:var(--ink-2);font-size:.9rem">${meus.map((m) => `<li>${esc(m.aparelho || "Aparelho")} <span style="color:var(--muted)">desde ${new Date(m.criado_em).toLocaleDateString("pt-BR")}</span></li>`).join("")}</ul>` : ""}`;
  if ($("avAtivar")) $("avAtivar").onclick = async () => {
    $("avAtivar").disabled = true;
    try { await ativarAvisos(); toast("Avisos ativados neste aparelho"); await montarSecaoAvisos(); }
    catch (e) { msg(e.message); $("avAtivar").disabled = false; }
  };
  if ($("avTestar")) $("avTestar").onclick = async () => {
    $("avTestar").disabled = true;
    try { const r = await testarAvisos(); msg(`Aviso de teste enviado para ${r.enviados} aparelho${r.enviados === 1 ? "" : "s"}.`, true); }
    catch (e) { msg(e.message); }
    $("avTestar").disabled = false;
  };
  if ($("avDesativar")) $("avDesativar").onclick = async () => { await desativarAvisos(); toast("Avisos desativados neste aparelho"); montarSecaoAvisos(); };
}

// mantém o service worker atualizado para quem já ativou
if (suportaPush) navigator.serviceWorker.getRegistration("./").then((r) => r && r.update()).catch(() => {});
