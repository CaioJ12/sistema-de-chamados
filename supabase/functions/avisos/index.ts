// Função "avisos": envia notificações (Web Push) para os aparelhos inscritos.
//  "chave"        → devolve a chave pública para o navegador se inscrever
//  "novo"         → avisa os administradores de um chamado novo          (chamada pelo banco)
//  "cancelado"    → avisa os administradores de um cancelamento          (chamada pelo banco)
//  "avaliacao"    → avisa os administradores de uma avaliação            (chamada pelo banco)
//  "devolutiva"   → avisa quem pediu que o chamado foi concluído/cancelado (chamada pelo banco)
//  "lembrete"     → 10 min antes de uma tarefa ou compromisso           (chamada pelo banco)
//  "prazo"        → prazo de um chamado vence em 30 min                  (chamada pelo banco)
//  "resumo"       → resumo do dia às 07:30                                (chamada pelo banco)
//  "teste"        → a pessoa logada manda um aviso de teste para si mesma
// As chaves VAPID são geradas na primeira execução e guardadas em config_privada.
// Variável opcional: SITE_URL (endereço do site, usado como "assunto" das notificações).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SITE = Deno.env.get("SITE_URL") ?? "https://example.com";
const admin = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function cfg(chave: string): Promise<string | null> {
  const { data } = await admin.from("config_privada").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? null;
}
async function prepararVapid(): Promise<string> {
  let pub = await cfg("vapid_publica"), priv = await cfg("vapid_privada");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("config_privada").upsert([{ chave: "vapid_publica", valor: k.publicKey }, { chave: "vapid_privada", valor: k.privateKey }]);
    pub = await cfg("vapid_publica"); priv = await cfg("vapid_privada");
  }
  webpush.setVapidDetails(SITE, pub!, priv!);
  return pub!;
}

type Insc = { id: number; endpoint: string; p256dh: string; auth: string };
async function enviar(lista: Insc[], payload: Record<string, unknown>, urgente = false) {
  let ok = 0, removidos = 0;
  await Promise.all(lista.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
        { TTL: 86400, urgency: urgente ? "high" : "normal" });
      ok++;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) { await admin.from("push_inscricoes").delete().eq("id", s.id); removidos++; } // aparelho saiu
      else console.error("falha ao enviar", st, (e as Error).message);
    }
  }));
  return { enviados: ok, removidos };
}
async function inscricoesDe(ids: string[]): Promise<Insc[]> {
  if (!ids.length) return [];
  const { data } = await admin.from("push_inscricoes").select("id, endpoint, p256dh, auth").in("user_id", ids);
  return data || [];
}
async function inscricoesDosAdmins(): Promise<Insc[]> {
  const { data: admins } = await admin.from("perfis").select("id").eq("papel", "admin").eq("situacao", "ativo");
  return inscricoesDe((admins || []).map((a) => a.id));
}

const TIPOS: Record<string, string> = { pagamento: "Pagamento", a_receber: "A receber", cadastrar: "Cadastrar", ligar: "Ligar para", procurar: "Procurar", nfe: "NFe", outros: "Outros" };
const IMP: Record<string, string> = { baixa: "🟢", media: "🟡", alta: "🟠", urgente: "🔴" };
const MOTIVOS: Record<string, string> = { ja_resolvido: "Já resolvido", obsoleto: "Obsoleto", outro: "Outro" };
const hora = (d: string) => new Date(d).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const titulo = (c: Record<string, unknown>) => (c.observacoes ? String(c.observacoes).split("\n")[0].slice(0, 80) : (c.tipo === "outros" && c.tipo_outro ? String(c.tipo_outro) : TIPOS[String(c.tipo)] ?? ""));

// Resumo do dia: o que está marcado para hoje (fuso de Brasília), prazos que vencem e fila
async function resumoDoDia() {
  const brt = new Date(Date.now() - 3 * 3600e3);
  const d0 = new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 3, 0)), d1 = new Date(d0.getTime() + 864e5);
  const { data: hoje } = await admin.from("chamados").select("*").in("status", ["aberto", "em_andamento", "pausado"])
    .gte("agendado_para", d0.toISOString()).lt("agendado_para", d1.toISOString()).order("agendado_para");
  const { count: fila } = await admin.from("chamados").select("id", { count: "exact", head: true }).eq("status", "aberto").is("agendado_para", null);
  const { count: prazos } = await admin.from("chamados").select("id", { count: "exact", head: true }).in("status", ["aberto", "em_andamento", "pausado"]).lt("prazo_em", d1.toISOString());
  const lista = hoje || [];
  const tarefas = lista.filter((c) => !c.compromisso), comp = lista.filter((c) => c.compromisso);
  const urg = tarefas.filter((c) => c.importancia === "urgente").length;
  const title = lista.length
    ? `☀️ Hoje: ${tarefas.length} tarefa${tarefas.length === 1 ? "" : "s"}${urg ? `, ${urg} urgente${urg > 1 ? "s" : ""}` : ""}${comp.length ? ` e ${comp.length} compromisso${comp.length > 1 ? "s" : ""}` : ""}`
    : "☀️ Hoje a agenda está livre";
  const linhas = [];
  if (lista[0]) linhas.push(`Primeira: ${hora(lista[0].agendado_para)} ${titulo(lista[0])}`);
  if (prazos) linhas.push(`${prazos} prazo${prazos > 1 ? "s" : ""} vence${prazos > 1 ? "m" : ""} até o fim do dia`);
  if (fila) linhas.push(`${fila} na fila sem horário`);
  return enviar(await inscricoesDosAdmins(), { title, body: linhas.join("\n") || "Bom trabalho!", url: "./", tag: "resumo-do-dia" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let body: Record<string, unknown> = {};
  if (req.method === "POST") { try { body = await req.json(); } catch { /* vazio */ } }
  const acao = (body.acao as string) || new URL(req.url).searchParams.get("acao") || "";

  try {
    if (acao === "chave") return json({ publicKey: await prepararVapid() });

    if (["novo", "cancelado", "devolutiva", "avaliacao", "lembrete", "prazo", "resumo"].includes(acao)) {
      // só o banco conhece este segredo
      const segredo = await cfg("segredo_avisos");
      if (!segredo || req.headers.get("x-segredo") !== segredo) return json({ error: "não autorizado" }, 401);
      await prepararVapid();
      if (acao === "resumo") return json(await resumoDoDia());
      const { data: c } = await admin.from("chamados").select("*").eq("id", body.id).maybeSingle();
      if (!c) return json({ error: "chamado não encontrado" }, 404);
      const tipo = c.tipo === "outros" && c.tipo_outro ? c.tipo_outro : TIPOS[c.tipo] ?? c.tipo;
      const obs = c.observacoes ? String(c.observacoes).split("\n")[0].slice(0, 90) : "";

      if (acao === "devolutiva") {
        if (!c.criado_por) return json({ enviados: 0 });
        const subs = await inscricoesDe([c.criado_por]);
        if (!subs.length) return json({ enviados: 0 });
        const concluido = c.status === "concluido";
        const texto = concluido
          ? (c.devolutiva ? "Devolutiva: " + String(c.devolutiva).slice(0, 160) + "\nToque para avaliar o atendimento." : "Concluído. Toque para avaliar o atendimento.")
          : `Motivo: ${MOTIVOS[c.cancelado_motivo] ?? "cancelado pelo responsável"}${c.cancelado_detalhe ? " (" + String(c.cancelado_detalhe).slice(0, 120) + ")" : ""}`;
        return json(await enviar(subs, {
          title: `${concluido ? "✅ Seu chamado foi concluído" : "✖ Seu chamado foi cancelado"}: #${c.id}, ${tipo}`,
          body: `${obs ? obs + "\n" : ""}${texto}`, url: "./?meus=1", tag: `meu-chamado-${c.id}`,
        }));
      }

      const subs = await inscricoesDosAdmins();
      if (!subs.length) return json({ enviados: 0 });

      if (acao === "lembrete") {
        const fim = new Date(new Date(c.agendado_para).getTime() + (c.duracao_min || 30) * 60000).toISOString();
        return json(await enviar(subs, {
          title: c.compromisso ? `📌 Em 10 min: ${titulo(c)}` : `⏰ Em 10 min: ${titulo(c)}`,
          body: `${hora(c.agendado_para)}–${hora(fim)}${c.compromisso ? ", compromisso" : `, ${tipo}. De ${c.nome}`}`,
          url: `./?chamado=${c.id}`, tag: `lembrete-${c.id}`,
        }));
      }

      if (acao === "prazo") {
        const venceu = new Date(c.prazo_em) <= new Date();
        return json(await enviar(subs, {
          title: `⏱ ${venceu ? "Prazo vencido" : "Prazo vence às " + hora(c.prazo_em)}: #${c.id}`,
          body: `${titulo(c)}\n${IMP[c.importancia] ?? ""} ${c.importancia}, de ${c.nome}`,
          url: `./?chamado=${c.id}`, tag: `prazo-${c.id}`,
        }, true));
      }

      if (acao === "avaliacao") {
        const n = Number(c.avaliacao_nota) || 0;
        return json(await enviar(subs, {
          title: `${"★".repeat(n)}${"☆".repeat(5 - n)} ${c.nome} avaliou o chamado #${c.id}`,
          body: `${tipo}${obs ? ": " + obs : ""}${c.avaliacao_comentario ? "\n“" + String(c.avaliacao_comentario).slice(0, 160) + "”" : ""}`,
          url: `./?chamado=${c.id}`, tag: `avaliacao-${c.id}`,
        }, n <= 2));
      }

      if (acao === "cancelado") {
        return json(await enviar(subs, {
          title: `✖ Chamado #${c.id} cancelado, ${tipo}`,
          body: `${obs ? obs + "\n" : ""}Por ${c.cancelado_por ?? c.nome}: ${MOTIVOS[c.cancelado_motivo] ?? "sem motivo"}${c.cancelado_detalhe ? " (" + String(c.cancelado_detalhe).slice(0, 120) + ")" : ""}`,
          url: `./?chamado=${c.id}`, tag: `chamado-${c.id}`,
        }));
      }

      const quando = c.agendado_para
        ? new Date(c.agendado_para).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
        : "na fila";
      return json(await enviar(subs, {
        title: `${IMP[c.importancia] ?? ""} ${c.importancia === "urgente" ? "Urgente: novo" : "Novo"} chamado #${c.id}, ${tipo}`.trim(),
        body: `${obs ? obs + "\n" : ""}De ${c.nome}${c.cargo ? " (" + c.cargo + ")" : ""}. Agenda: ${quando}`,
        url: `./?chamado=${c.id}`, tag: `chamado-${c.id}`,
      }, c.importancia === "urgente"));
    }

    if (acao === "teste") {
      const u = createClient(URL_SB, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
      const { data: { user } } = await u.auth.getUser();
      if (!user) return json({ error: "Entre na sua conta." }, 401);
      await prepararVapid();
      const { data: subs } = await admin.from("push_inscricoes").select("id, endpoint, p256dh, auth").eq("user_id", user.id);
      if (!subs?.length) return json({ error: "Nenhum aparelho ativado." }, 400);
      return json(await enviar(subs, { title: "🔔 Aviso de teste", body: "Os avisos estão funcionando neste aparelho.", url: "./", tag: "teste" }));
    }

    return json({ error: "ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
