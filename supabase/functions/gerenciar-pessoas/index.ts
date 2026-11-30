// Função "gerenciar-pessoas": o administrador cadastra pessoas e troca senhas
// sem que ninguém precise confirmar e-mail. Só aceita pedidos de administradores ativos.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // quem está chamando precisa ser administrador ativo
  const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: ehAdmin, error: e1 } = await comoUsuario.rpc("is_admin");
  if (e1 || !ehAdmin) return json({ error: "Apenas administradores podem fazer isso." }, 403);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }

  if (body.acao === "criar") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const senha = String(body.senha ?? "");
    const nome = String(body.nome ?? "").trim();
    const cargo = String(body.cargo ?? "").trim();
    const papel = body.papel === "admin" ? "admin" : "solicitante";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "E-mail inválido." }, 400);
    if (senha.length < 8) return json({ error: "A senha precisa ter pelo menos 8 caracteres." }, 400);
    if (nome.length < 2) return json({ error: "Informe o nome." }, 400);

    const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome, cargo } });
    if (error) {
      const msg = /already been registered|already exists/i.test(error.message) ? "Já existe uma conta com este e-mail." : error.message;
      return json({ error: msg }, 400);
    }
    const { error: e2 } = await admin.from("perfis").update({ situacao: "ativo", papel, nome, cargo: cargo || null }).eq("id", data.user.id);
    if (e2) return json({ error: e2.message }, 500);
    return json({ ok: true, id: data.user.id });
  }

  if (body.acao === "senha") {
    const id = String(body.id ?? "");
    const senha = String(body.senha ?? "");
    if (senha.length < 8) return json({ error: "A senha precisa ter pelo menos 8 caracteres." }, 400);
    const { error } = await admin.auth.admin.updateUserById(id, { password: senha, email_confirm: true });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: "Ação desconhecida." }, 400);
});
