// Função "backup": gera um Excel com todo o histórico e guarda no bucket privado "backups".
// Chamada pelo banco toda sexta (com o segredo interno) ou pelo administrador logado (botão "Gerar cópia agora").
// Mantém as 12 cópias mais recentes. Com {"silencioso": true} não manda notificação (útil em testes).
// Variável opcional: SITE_URL (endereço do site, usado como "assunto" das notificações).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import ExcelJS from "npm:exceljs@4.4.0";
import { montarPlanilha } from "./planilha.js";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SITE = Deno.env.get("SITE_URL") ?? "https://example.com";
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MANTER = 12;

async function cfg(chave: string) {
  const { data } = await admin.from("config_privada").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? null;
}
// busca a tabela inteira, de 1000 em 1000
async function tudo(tabela: string, colunas = "*", ordem = "id") {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await admin.from(tabela).select(colunas).order(ordem).range(i, i + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
const br = (v: unknown) => (v ? new Date(String(v)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

async function avisarAdmins(titulo: string, corpo: string) {
  try {
    const pub = await cfg("vapid_publica"), priv = await cfg("vapid_privada");
    if (!pub || !priv) return;
    webpush.setVapidDetails(SITE, pub, priv);
    const { data: admins } = await admin.from("perfis").select("id").eq("papel", "admin").eq("situacao", "ativo");
    const { data: subs } = await admin.from("push_inscricoes").select("endpoint, p256dh, auth").in("user_id", (admins || []).map((a) => a.id));
    await Promise.all((subs || []).map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      JSON.stringify({ title: titulo, body: corpo, url: "./?backup=1", tag: "backup" }), { TTL: 86400 }).catch(() => {})));
  } catch (e) { console.error("aviso do backup", e); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* vazio */ }

  // quem pode pedir: o banco (segredo) ou um administrador logado
  let origem = "manual";
  const segredo = await cfg("segredo_avisos");
  if (segredo && req.headers.get("x-segredo") === segredo) origem = "semanal";
  else {
    const u = createClient(URL_SB, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: ehAdmin } = await u.rpc("is_admin");
    if (!ehAdmin) return json({ error: "Apenas administradores podem gerar cópias." }, 403);
  }

  try {
    const [chamados, eventos, sessoes, sugestoes, anexos, perfis, feriados] = await Promise.all([
      tudo("chamados"), tudo("chamado_eventos"), tudo("chamado_sessoes"), tudo("sugestoes"), tudo("chamado_anexos"),
      tudo("perfis", "nome, cargo, email, papel, situacao, criado_em", "nome"), tudo("dias_sem_expediente", "*", "data"),
    ]);
    // planilha com análise (resumo, produtividade por dia e por semana, por tipo, por setor, chamados) + dados brutos
    const { data: jor } = await admin.rpc("jornada");
    const agora = new Date();
    const bin = new Uint8Array(await montarPlanilha(ExcelJS, { chamados, eventos, sessoes, sugestoes, anexos, perfis, feriados,
      jornada: Array.isArray(jor) ? jor[0] : jor, agora, origem }));
    const brt = new Date(agora.getTime() - 3 * 3600e3).toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
    const nome = `copia-${brt}${origem === "manual" ? "-manual" : ""}.xlsx`;
    const up = await admin.storage.from("backups").upload(nome, new Uint8Array(bin),
      { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true });
    if (up.error) throw new Error(up.error.message);

    // mantém só as mais recentes
    const { data: lista } = await admin.storage.from("backups").list("", { limit: 200, sortBy: { column: "name", order: "desc" } });
    const sobra = (lista || []).filter((f) => f.name.endsWith(".xlsx")).slice(MANTER).map((f) => f.name);
    if (sobra.length) await admin.storage.from("backups").remove(sobra);

    if (origem === "semanal" && !body.silencioso) await avisarAdmins("💾 Cópia de segurança da semana pronta", `${chamados.length} chamados salvos. Toque para baixar.`);
    return json({ ok: true, arquivo: nome, chamados: chamados.length });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
