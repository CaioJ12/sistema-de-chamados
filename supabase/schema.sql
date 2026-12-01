-- =====================================================================
--  Sistema de Chamados — esquema completo do banco (Supabase / Postgres)
--
--  Como usar: no painel do Supabase, abra "SQL Editor", cole este arquivo
--  inteiro e clique em "Run". Depois siga o passo 4 do README
--  (ajustar "url_avisos" e publicar as funções).
--
--  Fuso horário de trabalho: America/Sao_Paulo.
--  Expediente padrão: 07:30–17:08, almoço 11:40–12:40, seg a sex.
--  (O administrador muda o horário em Minha conta → Horário de trabalho.)
-- =====================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

-- Pessoas que usam o sistema (1 linha por conta do Supabase Auth)
create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 120),
  cargo text check (cargo is null or cargo in ('Diretoria','Gerência','Liderança','Comercial','Operacional','Auxiliar','T.I','Jurídico','Financeiro')),
  email text,
  papel text not null default 'solicitante' check (papel in ('solicitante','admin')),
  situacao text not null default 'pendente' check (situacao in ('pendente','ativo','bloqueado')),
  -- horário de trabalho (Minha conta). Hoje a agenda usa o do administrador mais antigo
  expediente_ini time not null default '07:30',
  expediente_fim time not null default '17:08',
  almoco_ini time not null default '11:40',
  almoco_fim time not null default '12:40',
  criado_em timestamptz not null default now()
);

-- Os chamados (pedidos de tarefa)
create table public.chamados (
  id bigint generated always as identity primary key,
  nome text not null check (char_length(nome) between 2 and 120),   -- quem pediu (cópia do perfil)
  cargo text,
  criado_por uuid references public.perfis(id) on delete set null,
  contato text check (char_length(contato) <= 120),
  importancia text not null check (importancia in ('baixa','media','alta','urgente')),
  tipo text not null check (tipo in ('pagamento','a_receber','cadastrar','ligar','procurar','nfe','outros')),
  tipo_outro text check (char_length(tipo_outro) <= 80),
  observacoes text check (char_length(observacoes) <= 4000),
  -- agenda
  agendado_para timestamptz,
  duracao_min smallint not null default 30 check (duracao_min between 5 and 600),
  auto_agendado boolean not null default false,       -- posicionado pelo sistema (pode ser reorganizado)
  -- repetição
  repeticao text not null default 'nenhuma' check (repeticao in ('nenhuma','diaria','semanal','mensal')),
  repeticao_dias smallint[] check (repeticao_dias <@ array[0,1,2,3,4,5,6]::smallint[]),
  repeticao_dia_mes smallint check (repeticao_dia_mes between 1 and 31),
  repeticao_ate timestamptz,
  origem_id bigint references public.chamados(id) on delete set null,
  -- andamento
  status text not null default 'aberto' check (status in ('aberto','em_andamento','pausado','concluido','cancelado')),
  iniciado_em timestamptz,
  concluido_em timestamptz,
  trabalhado_min int not null default 0,
  nota_admin text check (char_length(nota_admin) <= 4000),  -- anotação privada do administrador
  -- encerramento
  devolutiva text check (char_length(devolutiva) <= 1000),
  cancelado_motivo text check (cancelado_motivo in ('ja_resolvido','obsoleto','outro')),
  cancelado_detalhe text check (char_length(cancelado_detalhe) <= 500),
  cancelado_por text,
  cancelado_em timestamptz,
  avaliacao_nota smallint check (avaliacao_nota between 1 and 5),
  avaliacao_comentario text check (char_length(avaliacao_comentario) <= 500),
  avaliado_em timestamptz,
  registrado_depois boolean not null default false,  -- atividade lançada depois de feita (aparece listrada)
  compromisso boolean not null default false,        -- horário bloqueado (reunião, banco...): não é remanejado
  prazo_em timestamptz,                              -- prazo pela urgência (tabela prazos)
  prazo_alertado boolean not null default false,
  prazo_conta_agenda boolean,                        -- fixado na abertura: o prazo conta do horário marcado (e não da abertura)
  hora_serie time,                                   -- horário fixo das tarefas que se repetem (remanejos de um dia não mudam as próximas)
  serie_encerrada boolean not null default false,    -- cancelado com "encerrar a repetição" (senão a repetição continua)
  lembrete_para timestamptz,                         -- horário para o qual o lembrete de 10 min já foi enviado
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Linha do tempo de cada chamado (histórico)
create table public.chamado_eventos (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados(id) on delete cascade,
  acao text not null,
  detalhe text,
  feito_por text,
  criado_em timestamptz not null default now()
);

-- Trechos reais de trabalho (de Iniciar/Retomar até Pausar/Finalizar)
create table public.chamado_sessoes (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados(id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz,
  manual boolean not null default false,             -- trecho informado à mão, não cronometrado
  check (fim is null or fim >= inicio)
);

-- Anexos (o arquivo fica no Storage, aqui ficam os dados dele)
create table public.chamado_anexos (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados(id) on delete cascade,
  caminho text not null unique,
  nome text not null check (char_length(nome) <= 200),
  tipo text,
  tamanho int,
  enviado_por text,
  criado_em timestamptz not null default now()
);

-- Sugestões de mudança feitas pela Diretoria/Gerência
create table public.sugestoes (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados(id) on delete cascade,
  autor_id uuid references public.perfis(id) on delete set null,
  autor_nome text not null,
  autor_cargo text,
  novo_agendado_para timestamptz,
  nova_importancia text check (nova_importancia in ('baixa','media','alta','urgente')),
  nova_duracao_min smallint check (nova_duracao_min between 5 and 600),
  comentario text check (char_length(comentario) <= 1000),
  lote uuid,                                   -- várias sugestões enviadas juntas (reorganização do dia)
  status text not null default 'pendente' check (status in ('pendente','aceita','recusada')),
  resposta text check (char_length(resposta) <= 1000),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  check (novo_agendado_para is not null or nova_importancia is not null or nova_duracao_min is not null or nullif(btrim(comentario), '') is not null)
);

-- Feriados e folgas
create table public.dias_sem_expediente (
  data date primary key,
  descricao text not null check (char_length(descricao) between 2 and 80),
  tipo text not null default 'feriado' check (tipo in ('feriado','folga')),
  criado_em timestamptz not null default now()
);

-- Aparelhos que recebem notificações (Web Push)
create table public.push_inscricoes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.perfis(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now()
);

-- Prazo de atendimento por urgência, em horas corridas desde a abertura
create table public.prazos (importancia text primary key check (importancia in ('baixa','media','alta','urgente')), horas int not null check (horas between 1 and 2000));

-- Configurações que só o servidor lê (endereço das funções, chaves de notificação, segredo interno)
create table public.config_privada (chave text primary key, valor text not null);

-- Trava simples contra excesso de chamados por minuto
create table public.abertura_limite (janela timestamptz primary key, total int not null default 0);

create index chamados_status_idx on public.chamados (status, agendado_para, criado_em);
create index chamados_criado_por_idx on public.chamados (criado_por);
create index chamado_eventos_chamado_idx on public.chamado_eventos (chamado_id, criado_em);
create index chamado_sessoes_chamado_idx on public.chamado_sessoes (chamado_id);
create index chamado_sessoes_inicio_idx on public.chamado_sessoes (inicio);
create unique index chamado_sessoes_uma_aberta on public.chamado_sessoes (chamado_id) where fim is null;
create index chamado_anexos_chamado_idx on public.chamado_anexos (chamado_id);
create index sugestoes_chamado_idx on public.sugestoes (chamado_id);
create index sugestoes_autor_idx on public.sugestoes (autor_id);
create index sugestoes_status_idx on public.sugestoes (status, criado_em);
create index sugestoes_lote_idx on public.sugestoes (lote);
create index push_inscricoes_user_idx on public.push_inscricoes (user_id);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES DE APOIO (permissões e calendário)
-- ---------------------------------------------------------------------

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.papel = 'admin' and p.situacao = 'ativo') $$;

-- Administrador, Diretoria e Gerência veem a agenda
create or replace function public.pode_ver_agenda() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.situacao = 'ativo'
                     and (p.papel = 'admin' or p.cargo in ('Diretoria','Gerência'))) $$;

create or replace function public.existe_admin() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.perfis where papel = 'admin') $$;

-- Horário de trabalho que a agenda usa: o da conta dona da agenda (o administrador mais antigo)
create or replace function public.jornada()
returns table (ini time, fim time, almoco_ini time, almoco_fim time)
language sql stable security definer set search_path = ''
as $$
  select * from (
    select p.expediente_ini, p.expediente_fim, p.almoco_ini, p.almoco_fim from public.perfis p
    where p.papel = 'admin' and p.situacao = 'ativo' order by p.criado_em limit 1
  ) x
  union all
  select time '07:30', time '17:08', time '11:40', time '12:40'
  where not exists (select 1 from public.perfis where papel = 'admin' and situacao = 'ativo')
$$;

create or replace function public.salvar_jornada(p_ini time, p_fim time, p_almoco_ini time, p_almoco_fim time)
returns void language plpgsql security definer set search_path = ''
as $$
declare dono uuid := (select id from public.perfis where papel = 'admin' and situacao = 'ativo' order by criado_em limit 1);
begin
  if not public.is_admin() then raise exception 'Apenas o administrador muda o horário de trabalho.'; end if;
  if p_ini is null or p_fim is null or p_almoco_ini is null or p_almoco_fim is null then raise exception 'Preencha os quatro horários.'; end if;
  if not (p_ini < p_almoco_ini and p_almoco_ini < p_almoco_fim and p_almoco_fim < p_fim) then
    raise exception 'A ordem precisa ser: início do expediente, início do almoço, fim do almoço, fim do expediente.';
  end if;
  if p_almoco_fim - p_almoco_ini > interval '3 hours' then raise exception 'O almoço pode ter no máximo 3 horas.'; end if;
  if p_fim - p_ini < interval '2 hours' then raise exception 'O expediente precisa ter pelo menos 2 horas.'; end if;
  if p_fim > time '20:30' or p_ini < time '06:00' then raise exception 'O expediente precisa ficar entre 06:00 e 20:30.'; end if;
  update public.perfis set expediente_ini = p_ini, expediente_fim = p_fim, almoco_ini = p_almoco_ini, almoco_fim = p_almoco_fim where id = dono;
end $$;

-- Dia de trabalho = seg a sex e fora da lista de feriados/folgas
create or replace function public.dia_util(p_dia date) returns boolean language sql stable security definer set search_path = ''
as $$ select extract(isodow from p_dia) <= 5 and not exists (select 1 from public.dias_sem_expediente d where d.data = p_dia) $$;

create or replace function public.arred5(p timestamptz) returns timestamptz language sql immutable set search_path = ''
as $$ select to_timestamp(ceil(extract(epoch from p) / 300) * 300) $$;

create or replace function public.texto_duracao(p_min int) returns text language sql immutable set search_path = ''
as $$ select case when p_min < 60 then greatest(p_min, 1) || ' min'
                  else (p_min / 60) || ' h ' || lpad((p_min % 60)::text, 2, '0') || ' min' end $$;

create or replace function public.id_da_pasta(p_nome text) returns bigint language sql immutable set search_path = ''
as $$ select case when split_part(p_nome, '/', 1) ~ '^[0-9]{1,18}$' then split_part(p_nome, '/', 1)::bigint end $$;

create or replace function public.pode_ver_anexo(p_chamado_id bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select public.pode_ver_agenda() or exists (select 1 from public.chamados c where c.id = p_chamado_id and c.criado_por = auth.uid()) $$;

create or replace function public.pode_anexar(p_chamado_id bigint) returns boolean language sql stable security definer set search_path = ''
as $$ select (public.is_admin() or exists (select 1 from public.chamados c where c.id = p_chamado_id and c.criado_por = auth.uid()
                                             and c.status in ('aberto','em_andamento','pausado')))
         and (select count(*) from public.chamado_anexos a where a.chamado_id = p_chamado_id) < 10 $$;

-- Endereço da função "avisos" (preencha no passo 4 do README)
create or replace function public.url_avisos() returns text language sql stable security definer set search_path = ''
as $$ select valor from public.config_privada where chave = 'url_avisos' $$;

-- Dispara a função de avisos sem travar quem está usando o sistema
create or replace function public.disparar_aviso(p_acao text, p_id bigint) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.url_avisos() is null then return; end if;
  perform net.http_post(
    url := public.url_avisos(),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', (select valor from public.config_privada where chave = 'segredo_avisos')),
    body := jsonb_build_object('acao', p_acao, 'id', p_id));
end $$;

-- ---------------------------------------------------------------------
-- 3. AGENDA: almoço, horários ocupados e próximo horário livre
-- ---------------------------------------------------------------------

-- Partes reais de uma atividade: se cruza o almoço, pausa às 11:40 e continua às 12:40
-- Trechos de uma tarefa: divide no almoço e no fim do expediente (continua no próximo dia útil)
create or replace function public.segmentos(p_ini timestamptz, p_dur int)
returns table (ini timestamptz, fim timestamptz) language plpgsql stable set search_path = ''
as $$
declare
  tz text := 'America/Sao_Paulo'; j record; t timestamp; d date; e timestamp; leva int; n int := 0;
  resta int := greatest(coalesce(p_dur, 0), 0);
begin
  select * into j from public.jornada();
  t := p_ini at time zone tz; d := t::date;
  if resta = 0 then ini := p_ini; fim := p_ini; return next; return; end if;
  loop
    n := n + 1; exit when n > 60;
    if t::time < j.almoco_ini then e := d + j.almoco_ini;          -- manhã: vai até o almoço
    elsif t::time < j.fim then e := d + j.fim;                      -- tarde: vai até o fim do expediente
    else e := t + make_interval(mins => resta);                     -- marcado à mão depois do expediente: não divide
    end if;
    leva := least(resta, ceil(extract(epoch from (e - t)) / 60)::int);
    if leva > 0 then
      ini := t at time zone tz; fim := (t + make_interval(mins => leva)) at time zone tz; return next;
      resta := resta - leva;
    end if;
    exit when resta <= 0;
    if e = d + j.almoco_ini then t := d + j.almoco_fim;
    else
      d := d + 1;
      while not public.dia_util(d) loop d := d + 1; end loop;
      t := d + j.ini;
    end if;
  end loop;
end $$;

-- Próxima vez de uma tarefa que se repete ("todo dia" = todo dia útil; feriado empurra para o próximo dia útil)
create or replace function public.proxima_ocorrencia(p_base timestamptz, p_rep text, p_dias smallint[], p_dia_mes smallint)
returns timestamptz language plpgsql stable set search_path = ''
as $$
declare
  tz text := 'America/Sao_Paulo';
  base_local timestamp := (coalesce(p_base, now()) at time zone tz);
  hora time := base_local::time;
  d date := base_local::date;
  dias smallint[] := coalesce(nullif(p_dias, '{}'), array[extract(dow from base_local)::smallint]);
  dm int := coalesce(p_dia_mes, extract(day from base_local)::int);
  ultimo int; alvo date; cand timestamptz; i int := 0;
begin
  if p_rep is null or p_rep = 'nenhuma' then return null; end if;
  loop
    i := i + 1; d := d + 1;
    exit when i > 800;
    ultimo := extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int;
    if (p_rep = 'diaria' and public.dia_util(d))
       or (p_rep = 'semanal' and extract(dow from d)::smallint = any(dias))
       or (p_rep = 'mensal' and extract(day from d)::int = least(dm, ultimo)) then
      alvo := d;
      while not public.dia_util(alvo) loop alvo := alvo + 1; end loop;
      cand := (alvo + hora) at time zone tz;
      if cand > now() and cand > coalesce(p_base, now()) then return cand; end if;
    end if;
  end loop;
  return null;
end $$;

-- Tudo que ocupa a agenda num intervalo (inclui as próximas vezes das tarefas que se repetem)
create or replace function public.ocupacoes(p_desde timestamptz, p_ate timestamptz, p_ignorar bigint default null)
returns table (id bigint, ini timestamptz, fim timestamptz, peso int, movel boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare r record; t timestamptz; i int; s record;
begin
  for r in
    select c.* from public.chamados c
    where c.status in ('aberto', 'em_andamento', 'pausado') and (p_ignorar is null or c.id <> p_ignorar)
      and (c.agendado_para is not null or (c.status = 'em_andamento' and c.iniciado_em is not null))
  loop
    t := case when r.status = 'em_andamento' and r.iniciado_em is not null then r.iniciado_em else r.agendado_para end;
    id := r.id;
    peso := case r.importancia when 'urgente' then 4 when 'alta' then 3 when 'media' then 2 else 1 end;
    movel := r.status = 'aberto' and r.repeticao = 'nenhuma' and not r.compromisso;
    for s in select * from public.segmentos(t, r.duracao_min) where not r.compromisso union all select t, t + make_interval(mins => r.duracao_min) where r.compromisso loop
      if s.fim > p_desde and s.ini < p_ate then ini := s.ini; fim := s.fim; return next; end if;
    end loop;
    if r.repeticao <> 'nenhuma' and r.agendado_para is not null then
      t := case when r.hora_serie is null then r.agendado_para else ((r.agendado_para at time zone 'America/Sao_Paulo')::date + r.hora_serie) at time zone 'America/Sao_Paulo' end; i := 0; movel := false;
      loop
        i := i + 1; exit when i > 60;
        t := public.proxima_ocorrencia(t, r.repeticao, r.repeticao_dias, r.repeticao_dia_mes);
        exit when t is null or t >= p_ate or (r.repeticao_ate is not null and t > r.repeticao_ate);
        for s in select * from public.segmentos(t, r.duracao_min) where not r.compromisso union all select t, t + make_interval(mins => r.duracao_min) where r.compromisso loop
          if s.fim > p_desde then ini := s.ini; fim := s.fim; return next; end if;
        end loop;
      end loop;
    end if;
  end loop;
end $$;

-- Primeiro horário livre no expediente (pode começar antes do almoço e continuar depois)
create or replace function public.proximo_horario_livre(p_desde timestamptz, p_dur int, p_ignorar bigint default null)
returns timestamptz language plpgsql stable security definer set search_path = ''
as $$
declare
  tz text := 'America/Sao_Paulo';
  ini_arr timestamptz[]; fim_arr timestamptz[];
  inicio timestamptz := public.arred5(greatest(p_desde, now()));
  dia date := (inicio at time zone tz)::date;
  t timestamptz; dini timestamptz; dfim timestamptz; li timestamptz; lf timestamptz;
  mx timestamptz; s record; k int; i int; ok boolean; jj record;
begin
  select * into jj from public.jornada();
  select array_agg(o.ini), array_agg(o.fim) into ini_arr, fim_arr
  from public.ocupacoes(inicio, inicio + interval '70 days', p_ignorar) o;
  for k in 0..60 loop
    continue when not public.dia_util(dia + k);
    dini := ((dia + k) + jj.ini) at time zone tz;
    dfim := ((dia + k) + jj.fim) at time zone tz;
    li   := ((dia + k) + jj.almoco_ini) at time zone tz;
    lf   := ((dia + k) + jj.almoco_fim) at time zone tz;
    t := greatest(dini, inicio);
    loop
      if t >= li and t < lf then t := lf; end if;      -- não começa durante o almoço
      exit when t >= dfim;
      mx := null; ok := true;
      for s in select * from public.segmentos(t, p_dur) loop
        -- o que cabe num dia não fica partido entre dois dias; o que é maior que um dia pode
        if s.fim > dfim and p_dur <= extract(epoch from (jj.fim - jj.ini) - (jj.almoco_fim - jj.almoco_ini)) / 60 then ok := false; end if;
        for i in 1 .. coalesce(array_length(ini_arr, 1), 0) loop
          if ini_arr[i] < s.fim and fim_arr[i] > s.ini then mx := greatest(coalesce(mx, fim_arr[i]), fim_arr[i]); end if;
        end loop;
      end loop;
      exit when not ok and mx is null;                 -- não cabe mais neste dia
      if mx is null then return t; end if;
      t := public.arred5(mx);
    end loop;
  end loop;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 4. AÇÕES CHAMADAS PELO SITE (RPC)
-- ---------------------------------------------------------------------

-- Abrir chamado: nome/cargo vêm da conta; "pôr na fila" encaixa no horário livre;
-- horário ocupado: o mais urgente fica com ele, senão pergunta (resposta com "conflito")
create or replace function public.abrir_chamado(
  p_importancia text, p_tipo text,
  p_observacoes text default null, p_agendado_para timestamptz default null, p_tipo_outro text default null,
  p_repeticao text default 'nenhuma', p_repeticao_dias smallint[] default null, p_repeticao_dia_mes smallint default null,
  p_duracao_min smallint default 30, p_repeticao_ate timestamptz default null,
  p_ao_conflito text default 'perguntar'   -- 'perguntar' | 'proximo'
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  novo_id bigint; v_total int; eu public.perfis;
  v_ag timestamptz := p_agendado_para;
  v_dur int := least(greatest(coalesce(p_duracao_min, 30), 5), 600);
  v_peso int := case p_importancia when 'urgente' then 4 when 'alta' then 3 when 'media' then 2 else 1 end;
  v_auto boolean := false; v_modo text := 'marcado';
  v_conflitos bigint[]; v_pode_tomar boolean; v_qtd int;
  rid bigint; rdur int; nova timestamptz; v_realocados int := 0;
begin
  select * into eu from public.perfis where id = auth.uid();
  if eu.id is null or eu.situacao <> 'ativo' then raise exception 'Sua conta ainda não foi liberada pelo administrador.'; end if;

  insert into public.abertura_limite (janela, total) values (date_trunc('minute', now()), 1)
  on conflict (janela) do update set total = public.abertura_limite.total + 1 returning total into v_total;
  if v_total > 30 then raise exception 'Muitos chamados agora. Tente de novo em 1 minuto.'; end if;
  delete from public.abertura_limite where janela < now() - interval '1 hour';

  if p_agendado_para is not null and p_agendado_para < now() - interval '5 minutes' then raise exception 'Esse horário já passou. Escolha um horário a partir de agora.'; end if;
  p_repeticao := coalesce(p_repeticao, 'nenhuma');
  if p_repeticao <> 'nenhuma' and v_ag is null then
    v_ag := public.proxima_ocorrencia(((now() at time zone 'America/Sao_Paulo')::date - 1 + time '09:00') at time zone 'America/Sao_Paulo', p_repeticao, p_repeticao_dias, p_repeticao_dia_mes);
  end if;

  if v_ag is null then
    v_modo := 'fila';
    v_ag := public.proximo_horario_livre(now(), v_dur);
    v_auto := v_ag is not null;
  elsif not public.dia_util((v_ag at time zone 'America/Sao_Paulo')::date) then
    if p_ao_conflito = 'proximo' then
      v_modo := 'proximo'; v_ag := public.proximo_horario_livre(v_ag, v_dur); v_auto := true;
    else
      return jsonb_build_object('conflito', true, 'motivo', 'sem_expediente',
        'descricao', coalesce((select x.descricao from public.dias_sem_expediente x where x.data = (v_ag at time zone 'America/Sao_Paulo')::date), 'Fim de semana'),
        'sugestao', public.proximo_horario_livre(v_ag, v_dur));
    end if;
  elsif exists (select 1 from public.jornada() jx
                 where (v_ag at time zone 'America/Sao_Paulo')::time < jx.ini or (v_ag at time zone 'America/Sao_Paulo')::time >= jx.fim
                    or ((v_ag at time zone 'America/Sao_Paulo')::time >= jx.almoco_ini and (v_ag at time zone 'America/Sao_Paulo')::time < jx.almoco_fim)) then
    -- horário escolhido fora do expediente ou no almoço
    if p_ao_conflito = 'proximo' then
      v_modo := 'proximo'; v_ag := public.proximo_horario_livre(v_ag, v_dur); v_auto := true;
    else
      return jsonb_build_object('conflito', true, 'motivo', 'fora_expediente',
        'descricao', (select 'O horário de trabalho é das ' || to_char(jx.ini, 'HH24:MI') || ' às ' || to_char(jx.fim, 'HH24:MI')
                             || ', com almoço das ' || to_char(jx.almoco_ini, 'HH24:MI') || ' às ' || to_char(jx.almoco_fim, 'HH24:MI') || '.' from public.jornada() jx),
        'sugestao', public.proximo_horario_livre(v_ag, v_dur));
    end if;
  else
    select array_agg(distinct o.id), coalesce(bool_and(o.movel and o.peso < v_peso), false), count(*)
      into v_conflitos, v_pode_tomar, v_qtd
    from public.ocupacoes(v_ag, v_ag + interval '1 day') o
    where exists (select 1 from public.segmentos(v_ag, v_dur) s where o.ini < s.fim and o.fim > s.ini);
    if v_qtd > 0 then
      if v_pode_tomar then v_modo := 'tomou';
      elsif p_ao_conflito = 'proximo' then v_modo := 'proximo'; v_ag := public.proximo_horario_livre(v_ag, v_dur); v_auto := true;
      else return jsonb_build_object('conflito', true, 'sugestao', public.proximo_horario_livre(v_ag, v_dur));
      end if;
    end if;
  end if;

  insert into public.chamados (nome, cargo, criado_por, importancia, tipo, tipo_outro, observacoes, agendado_para, auto_agendado,
                               repeticao, repeticao_dias, repeticao_dia_mes, repeticao_ate, duracao_min)
  values (eu.nome, eu.cargo, eu.id, p_importancia, p_tipo, nullif(btrim(p_tipo_outro),''), nullif(btrim(p_observacoes),''), v_ag, v_auto,
          p_repeticao, case when p_repeticao = 'semanal' then p_repeticao_dias end, case when p_repeticao = 'mensal' then p_repeticao_dia_mes end,
          case when p_repeticao <> 'nenhuma' then p_repeticao_ate end, v_dur)
  returning id into novo_id;

  if v_modo = 'tomou' then
    foreach rid in array v_conflitos loop
      select duracao_min into rdur from public.chamados where id = rid;
      -- quem perde o horário procura vaga a partir do horário que tinha e leva o prazo junto
      nova := public.proximo_horario_livre(greatest(now(), (select x.agendado_para from public.chamados x where x.id = rid)), rdur, rid);
      update public.chamados set prazo_em = case when prazo_em is not null and agendado_para is not null and nova > agendado_para then prazo_em + (nova - agendado_para) else prazo_em end,
             prazo_alertado = case when prazo_em is not null and agendado_para is not null and nova > agendado_para then false else prazo_alertado end,
             agendado_para = nova, auto_agendado = true where id = rid;
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (rid, 'agenda', 'Remanejado: o chamado #' || novo_id || ' é mais urgente e ficou com o horário', 'sistema');
      v_realocados := v_realocados + 1;
    end loop;
  end if;
  return jsonb_build_object('id', novo_id, 'agendado_para', v_ag, 'modo', v_modo, 'realocados', v_realocados);
end $$;

-- Quem pediu vê os próprios chamados (sem agenda, horários nem andamento)
create or replace function public.meus_chamados_abertos()
returns table (id bigint, tipo text, tipo_outro text, importancia text, observacoes text, criado_em timestamptz, repeticao text)
language sql stable security definer set search_path = ''
as $$ select c.id, c.tipo, c.tipo_outro, c.importancia, c.observacoes, c.criado_em, c.repeticao from public.chamados c
      where c.criado_por = auth.uid() and c.status in ('aberto', 'em_andamento', 'pausado') order by c.criado_em desc $$;

create or replace function public.meus_chamados_encerrados()
returns table (id bigint, tipo text, tipo_outro text, importancia text, observacoes text, criado_em timestamptz,
               status text, encerrado_em timestamptz, devolutiva text, cancelado_motivo text, cancelado_detalhe text, cancelado_por text,
               avaliacao_nota smallint, avaliacao_comentario text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.tipo, c.tipo_outro, c.importancia, c.observacoes, c.criado_em,
         c.status, coalesce(c.concluido_em, c.cancelado_em, c.atualizado_em), c.devolutiva, c.cancelado_motivo, c.cancelado_detalhe, c.cancelado_por,
         c.avaliacao_nota, c.avaliacao_comentario
  from public.chamados c
  where c.criado_por = auth.uid() and c.status in ('concluido', 'cancelado')
    and coalesce(c.concluido_em, c.cancelado_em, c.atualizado_em) > now() - interval '60 days'
  order by coalesce(c.concluido_em, c.cancelado_em, c.atualizado_em) desc
$$;

-- p_encerrar_serie: numa tarefa que se repete, encerra a repetição; senão cancela só esta vez e a próxima é criada
create or replace function public.cancelar_chamado(p_id bigint, p_motivo text, p_detalhe text default null, p_encerrar_serie boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
declare ch public.chamados; eu public.perfis; nomes jsonb := '{"ja_resolvido":"Já resolvido","obsoleto":"Obsoleto","outro":"Outro"}';
begin
  select * into eu from public.perfis where id = auth.uid();
  if eu.id is null or eu.situacao <> 'ativo' then raise exception 'Entre na sua conta.'; end if;
  select * into ch from public.chamados where id = p_id for update;
  if ch.id is null or (ch.criado_por is distinct from eu.id and not public.is_admin()) then raise exception 'Chamado não encontrado.'; end if;
  if ch.status not in ('aberto', 'em_andamento', 'pausado') then raise exception 'Este chamado já foi encerrado.'; end if;
  if p_motivo not in ('ja_resolvido', 'obsoleto', 'outro') then raise exception 'Escolha o motivo do cancelamento.'; end if;
  if p_motivo = 'outro' and nullif(btrim(p_detalhe), '') is null then raise exception 'Escreva o motivo do cancelamento.'; end if;
  update public.chamados set status = 'cancelado', cancelado_motivo = p_motivo, cancelado_detalhe = nullif(btrim(p_detalhe), ''),
         cancelado_por = eu.nome, cancelado_em = now(), serie_encerrada = coalesce(p_encerrar_serie, false) where id = p_id;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
  values (p_id, 'cancelado', 'Cancelado: ' || (nomes->>p_motivo) || coalesce(' (' || left(nullif(btrim(p_detalhe), ''), 300) || ')', ''), eu.nome);
  perform public.disparar_aviso('cancelado', p_id);
end $$;

create or replace function public.avaliar_chamado(p_id bigint, p_nota smallint, p_comentario text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare ch public.chamados; eu public.perfis;
begin
  select * into eu from public.perfis where id = auth.uid();
  if eu.id is null or eu.situacao <> 'ativo' then raise exception 'Entre na sua conta.'; end if;
  select * into ch from public.chamados where id = p_id for update;
  if ch.id is null or ch.criado_por is distinct from eu.id then raise exception 'Chamado não encontrado.'; end if;
  if ch.status <> 'concluido' then raise exception 'Só dá para avaliar chamados concluídos.'; end if;
  if ch.concluido_em < now() - interval '60 days' then raise exception 'O prazo para avaliar este chamado terminou.'; end if;
  if p_nota is null or p_nota not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas.'; end if;
  update public.chamados set avaliacao_nota = p_nota, avaliacao_comentario = nullif(btrim(p_comentario), ''), avaliado_em = now() where id = p_id;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
  values (p_id, 'avaliacao', repeat('★', p_nota) || repeat('☆', 5 - p_nota) || coalesce(' “' || left(nullif(btrim(p_comentario), ''), 300) || '”', ''), eu.nome);
  perform public.disparar_aviso('avaliacao', p_id);
end $$;

-- Sugestões da Diretoria/Gerência (uma de cada vez)
create or replace function public.sugerir_mudanca(
  p_chamado_id bigint, p_novo_agendado_para timestamptz default null, p_nova_importancia text default null,
  p_nova_duracao_min smallint default null, p_comentario text default null
) returns bigint language plpgsql security definer set search_path = ''
as $$
declare eu public.perfis; ch public.chamados; novo bigint; partes text[] := '{}';
begin
  select * into eu from public.perfis where id = auth.uid();
  if eu.id is null or not public.pode_ver_agenda() then raise exception 'Você não tem acesso à agenda.'; end if;
  select * into ch from public.chamados where id = p_chamado_id;
  if ch.id is null then raise exception 'Chamado não encontrado.'; end if;
  if ch.status not in ('aberto','em_andamento','pausado') then raise exception 'Este chamado já foi encerrado.'; end if;
  if p_novo_agendado_para is null and p_nova_importancia is null and p_nova_duracao_min is null and nullif(btrim(p_comentario), '') is null then
    raise exception 'Escolha pelo menos uma mudança ou escreva um comentário.';
  end if;
  if (select count(*) from public.sugestoes where autor_id = eu.id and criado_em > now() - interval '1 minute') >= 10 then
    raise exception 'Muitas sugestões seguidas. Espere um minuto.';
  end if;
  insert into public.sugestoes (chamado_id, autor_id, autor_nome, autor_cargo, novo_agendado_para, nova_importancia, nova_duracao_min, comentario)
  values (ch.id, eu.id, eu.nome, eu.cargo, p_novo_agendado_para, p_nova_importancia, p_nova_duracao_min, nullif(btrim(p_comentario), ''))
  returning id into novo;
  if p_novo_agendado_para is not null then partes := partes || ('horário ' || to_char(p_novo_agendado_para at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')); end if;
  if p_nova_importancia is not null then partes := partes || ('importância ' || p_nova_importancia); end if;
  if p_nova_duracao_min is not null then partes := partes || ('duração ' || p_nova_duracao_min || ' min'); end if;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
  values (ch.id, 'sugestao', 'Sugeriu: ' || coalesce(nullif(array_to_string(partes, ', '), ''), 'comentário') || coalesce(' (' || left(nullif(btrim(p_comentario), ''), 200) || ')', ''), eu.nome);
  return novo;
end $$;

-- Reorganização do dia inteira numa proposta só: p_itens = [{chamado_id, agendado_para?, duracao_min?, importancia?}]
create or replace function public.sugerir_lote(p_itens jsonb, p_comentario text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  eu public.perfis; v_lote uuid := gen_random_uuid(); it jsonb; ch public.chamados;
  v_ag timestamptz; v_dur smallint; v_imp text; n int := 0; partes text[];
begin
  select * into eu from public.perfis where id = auth.uid();
  if eu.id is null or not public.pode_ver_agenda() then raise exception 'Você não tem acesso à agenda.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Nenhuma mudança na proposta.'; end if;
  if jsonb_array_length(p_itens) > 100 then raise exception 'Proposta grande demais (máximo 100 mudanças).'; end if;
  if (select count(distinct coalesce(lote::text, id::text)) from public.sugestoes where autor_id = eu.id and criado_em > now() - interval '1 minute') >= 5 then
    raise exception 'Muitas propostas seguidas. Espere um minuto.';
  end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    select * into ch from public.chamados where id = (it->>'chamado_id')::bigint;
    continue when ch.id is null or ch.status not in ('aberto', 'em_andamento', 'pausado');
    v_ag  := nullif(it->>'agendado_para', '')::timestamptz;
    v_dur := nullif(it->>'duracao_min', '')::smallint;
    v_imp := nullif(it->>'importancia', '');
    if v_ag is not distinct from ch.agendado_para then v_ag := null; end if;
    if v_dur is not distinct from ch.duracao_min then v_dur := null; end if;
    if v_imp is not distinct from ch.importancia then v_imp := null; end if;
    continue when v_ag is null and v_dur is null and v_imp is null;
    insert into public.sugestoes (chamado_id, autor_id, autor_nome, autor_cargo, novo_agendado_para, nova_importancia, nova_duracao_min, comentario, lote)
    values (ch.id, eu.id, eu.nome, eu.cargo, v_ag, v_imp, v_dur, nullif(btrim(p_comentario), ''), v_lote);
    partes := '{}';
    if v_ag is not null then partes := partes || ('horário ' || to_char(v_ag at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')); end if;
    if v_imp is not null then partes := partes || ('importância ' || v_imp); end if;
    if v_dur is not null then partes := partes || ('duração ' || v_dur || ' min'); end if;
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (ch.id, 'sugestao', 'Sugeriu na reorganização da agenda: ' || array_to_string(partes, ', '), eu.nome);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Nenhuma mudança na proposta.'; end if;
  return v_lote;
end $$;

-- O administrador aceita ou recusa
create or replace function public.decidir_sugestao(p_id bigint, p_aceitar boolean, p_resposta text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare s public.sugestoes; quem text;
begin
  if not public.is_admin() then raise exception 'Apenas o administrador decide sugestões.'; end if;
  select * into s from public.sugestoes where id = p_id for update;
  if s.id is null then raise exception 'Sugestão não encontrada.'; end if;
  if s.status <> 'pendente' then raise exception 'Esta sugestão já foi decidida.'; end if;
  quem := coalesce((select nome from public.perfis where id = auth.uid()), 'administrador');
  if p_aceitar then
    update public.chamados set
      agendado_para = coalesce(s.novo_agendado_para, agendado_para),
      auto_agendado = case when s.novo_agendado_para is not null then false else auto_agendado end,
      importancia = coalesce(s.nova_importancia, importancia),
      duracao_min = coalesce(s.nova_duracao_min, duracao_min)
    where id = s.chamado_id;
  end if;
  update public.sugestoes set status = case when p_aceitar then 'aceita' else 'recusada' end,
    resposta = nullif(btrim(p_resposta), ''), decidido_em = now() where id = p_id;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
  values (s.chamado_id, 'sugestao', 'Sugestão de ' || s.autor_nome || case when p_aceitar then ' aceita' else ' recusada' end
          || coalesce(': ' || left(nullif(btrim(p_resposta), ''), 200), ''), quem);
end $$;

create or replace function public.decidir_lote(p_lote uuid, p_aceitar boolean, p_resposta text default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare sid bigint; n int := 0;
begin
  if not public.is_admin() then raise exception 'Apenas o administrador decide sugestões.'; end if;
  for sid in select id from public.sugestoes where lote = p_lote and status = 'pendente' order by id loop
    perform public.decidir_sugestao(sid, p_aceitar, p_resposta);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Esta proposta já foi decidida.'; end if;
  return n;
end $$;

-- Anexos: registra depois que o arquivo foi enviado ao Storage
create or replace function public.registrar_anexo(p_caminho text, p_nome text, p_tipo text default null, p_tamanho int default null)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare cid bigint := public.id_da_pasta(p_caminho); novo bigint; quem text;
begin
  if cid is null or not public.pode_anexar(cid) then raise exception 'Você não pode anexar arquivos a este chamado.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'anexos' and o.name = p_caminho) then raise exception 'Arquivo não encontrado.'; end if;
  quem := coalesce((select nome from public.perfis where id = auth.uid()), 'sistema');
  insert into public.chamado_anexos (chamado_id, caminho, nome, tipo, tamanho, enviado_por)
  values (cid, p_caminho, left(p_nome, 200), p_tipo, p_tamanho, quem) returning id into novo;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (cid, 'anexo', 'Anexou ' || left(p_nome, 120), quem);
  return novo;
end $$;

-- O administrador lança uma atividade que já fez (fica listrada e marcada como editada manualmente)
create or replace function public.registrar_atividade_feita(
  p_descricao text, p_tipo text, p_inicio timestamptz, p_fim timestamptz,
  p_tipo_outro text default null, p_importancia text default 'media'
) returns bigint language plpgsql security definer set search_path = ''
as $$
declare eu public.perfis; v_min int; novo bigint;
begin
  if not public.is_admin() then raise exception 'Apenas o administrador registra atividades.'; end if;
  select * into eu from public.perfis where id = auth.uid();
  if nullif(btrim(p_descricao), '') is null then raise exception 'Escreva o que foi feito.'; end if;
  if p_inicio is null or p_fim is null or p_fim <= p_inicio then raise exception 'O horário de fim precisa ser depois do início.'; end if;
  if p_fim > now() + interval '5 minutes' then raise exception 'Só dá para registrar atividades que já aconteceram.'; end if;
  if p_fim - p_inicio > interval '12 hours' then raise exception 'Uma atividade pode ter no máximo 12 horas.'; end if;
  v_min := greatest(1, ceil(extract(epoch from p_fim - p_inicio) / 60))::int;
  insert into public.chamados (nome, cargo, criado_por, importancia, tipo, tipo_outro, observacoes, agendado_para, duracao_min,
                               status, iniciado_em, concluido_em, trabalhado_min, registrado_depois)
  values (eu.nome, eu.cargo, eu.id, coalesce(p_importancia, 'media'), p_tipo, nullif(btrim(p_tipo_outro), ''), btrim(p_descricao),
          p_inicio, least(600, greatest(5, v_min)), 'concluido', p_inicio, p_fim, v_min, true)
  returning id into novo;
  insert into public.chamado_sessoes (chamado_id, inicio, fim, manual) values (novo, p_inicio, p_fim, true);
  return novo;
end $$;

-- Notificações: o aparelho se inscreve / sai
create or replace function public.salvar_inscricao(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  insert into public.push_inscricoes (user_id, endpoint, p256dh, auth, aparelho)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_aparelho, 120))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, aparelho = excluded.aparelho, criado_em = now();
end $$;

create or replace function public.remover_inscricao(p_endpoint text) returns void language sql security definer set search_path = ''
as $$ delete from public.push_inscricoes where endpoint = p_endpoint and user_id = auth.uid() $$;

-- ---------------------------------------------------------------------
-- 5. GATILHOS (o que acontece sozinho)
-- ---------------------------------------------------------------------

-- Nova conta: a primeira vira administradora (já confirmada); as demais ficam pendentes
create or replace function public.antes_novo_usuario() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.perfis where papel = 'admin') then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end $$;

create or replace function public.depois_novo_usuario() returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  primeiro boolean := not exists (select 1 from public.perfis where papel = 'admin');
  v_cargo text := nullif(btrim(new.raw_user_meta_data->>'cargo'), '');
begin
  if v_cargo not in ('Diretoria','Gerência','Liderança','Comercial','Operacional','Auxiliar','T.I','Jurídico','Financeiro') then v_cargo := null; end if;
  insert into public.perfis (id, nome, cargo, email, papel, situacao)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1)), v_cargo, new.email,
          case when primeiro then 'admin' else 'solicitante' end,
          case when primeiro then 'ativo' else 'pendente' end);
  return new;
end $$;

create trigger chamados_antes_novo_usuario before insert on auth.users for each row execute function public.antes_novo_usuario();
create trigger chamados_depois_novo_usuario after insert on auth.users for each row execute function public.depois_novo_usuario();

-- Histórico automático, tempo trabalhado acumulado e horários de início/fim
create or replace function public.registrar_evento_chamado() returns trigger language plpgsql security definer set search_path = ''
as $$
declare quem text := coalesce((select nome from public.perfis where id = auth.uid()), 'sistema');
begin
  if tg_op = 'INSERT' and new.registrado_depois then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (new.id, 'manual', 'Inserida depois: atividade feita em ' || to_char(new.iniciado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ' das '
            || to_char(new.iniciado_em at time zone 'America/Sao_Paulo', 'HH24:MI') || ' às ' || to_char(new.concluido_em at time zone 'America/Sao_Paulo', 'HH24:MI')
            || ' (' || public.texto_duracao(new.trabalhado_min) || '), lançada em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), quem);
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (new.id, 'aberto', case when new.agendado_para is null then 'Entrou na fila' else 'Agendado para ' || to_char(new.agendado_para at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') end,
            case when new.origem_id is not null then 'sistema' else new.nome end);
    return new;
  end if;
  new.atualizado_em := now();
  if new.status is distinct from old.status then
    if old.status = 'em_andamento' and old.iniciado_em is not null then
      new.trabalhado_min := coalesce(old.trabalhado_min, 0) + greatest(1, ceil(extract(epoch from now() - old.iniciado_em) / 60))::int;
    end if;
    if new.status = 'em_andamento' then
      new.iniciado_em := now(); new.concluido_em := null;
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (new.id, 'iniciado', case when old.status = 'pausado' then 'Retomado às ' else 'Iniciado às ' end || to_char(now() at time zone 'America/Sao_Paulo','HH24:MI'), quem);
    elsif new.status = 'pausado' then
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (new.id, 'pausado', 'Pausado às ' || to_char(now() at time zone 'America/Sao_Paulo','HH24:MI')
              || case when new.trabalhado_min > 0 then ', trabalhado até agora ' || public.texto_duracao(new.trabalhado_min) else '' end, quem);
    elsif new.status = 'concluido' then
      new.concluido_em := now();
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (new.id, 'finalizado', 'Finalizado às ' || to_char(now() at time zone 'America/Sao_Paulo','HH24:MI')
              || case when new.trabalhado_min > 0 then ', levou ' || public.texto_duracao(new.trabalhado_min) else '' end, quem);
    else
      if new.status = 'aberto' then new.iniciado_em := null; end if;
      new.concluido_em := null;
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (new.id, 'status', old.status || ' → ' || new.status, quem);
    end if;
  end if;
  if new.agendado_para is distinct from old.agendado_para then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (new.id, 'agenda', coalesce('Agendado para ' || to_char(new.agendado_para at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'), 'Voltou para a fila'), quem);
  end if;
  if new.importancia is distinct from old.importancia then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (new.id, 'importancia', old.importancia || ' → ' || new.importancia, quem);
  end if;
  if new.repeticao is distinct from old.repeticao then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (new.id, 'recorrencia', 'Repetição: ' || new.repeticao, quem);
  end if;
  if new.nota_admin is distinct from old.nota_admin then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (new.id, 'nota', left(coalesce(new.nota_admin,''), 300), quem);
  end if;
  return new;
end $$;
create trigger chamados_evento_ins after insert on public.chamados for each row execute function public.registrar_evento_chamado();
create trigger chamados_evento_upd before update on public.chamados for each row execute function public.registrar_evento_chamado();

-- Trechos reais de trabalho
create or replace function public.registrar_sessao() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'em_andamento' and new.status <> 'em_andamento' then
    update public.chamado_sessoes set fim = now() where chamado_id = new.id and fim is null;
  end if;
  if new.status = 'em_andamento' and old.status is distinct from 'em_andamento' then
    update public.chamado_sessoes set fim = now() where chamado_id = new.id and fim is null;
    insert into public.chamado_sessoes (chamado_id, inicio) values (new.id, coalesce(new.iniciado_em, now()));
  end if;
  return null;
end $$;
create trigger chamados_sessao after update of status on public.chamados for each row execute function public.registrar_sessao();

-- Ao concluir uma tarefa que se repete, cria a próxima (respeitando a data final)
create or replace function public.criar_proxima_recorrencia() returns trigger language plpgsql security definer set search_path = ''
as $$
declare prox timestamptz; novo bigint; base timestamptz; tz text := 'America/Sao_Paulo';
begin
  if new.repeticao <> 'nenhuma'
     and ((new.status = 'concluido' and old.status <> 'concluido')
          or (new.status = 'cancelado' and old.status not in ('cancelado', 'concluido'))) then
    -- cancelado com "encerrar a repetição": não cria a próxima
    if new.status = 'cancelado' and new.serie_encerrada then
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (new.id, 'recorrencia', 'Repetição encerrada junto com o cancelamento', 'sistema');
      return null;
    end if;
    -- a próxima vez segue o horário da série, mesmo que esta tenha sido remanejada
    base := coalesce(old.agendado_para, old.criado_em);
    if old.hora_serie is not null then base := ((base at time zone tz)::date + old.hora_serie) at time zone tz; end if;
    prox := public.proxima_ocorrencia(base, new.repeticao, new.repeticao_dias, new.repeticao_dia_mes);
    if prox is not null and new.repeticao_ate is not null and prox > new.repeticao_ate then
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
      values (new.id, 'recorrencia', 'Repetição encerrada: o prazo terminou em ' || to_char(new.repeticao_ate at time zone 'America/Sao_Paulo','DD/MM/YYYY'), 'sistema');
    elsif prox is not null then
      insert into public.chamados (nome, cargo, criado_por, contato, importancia, tipo, tipo_outro, observacoes, agendado_para, repeticao, repeticao_dias, repeticao_dia_mes, repeticao_ate, origem_id, duracao_min, compromisso, hora_serie)
      values (new.nome, new.cargo, new.criado_por, new.contato, new.importancia, new.tipo, new.tipo_outro, new.observacoes, prox, new.repeticao, new.repeticao_dias, new.repeticao_dia_mes, new.repeticao_ate, coalesce(new.origem_id, new.id), new.duracao_min, new.compromisso, old.hora_serie)
      returning id into novo;
      insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por) values (new.id, 'recorrencia', case when new.status = 'cancelado' then 'Cancelada só esta vez; a repetição continua em #' else 'Próxima ocorrência criada: #' end || novo, 'sistema');
    end if;
  end if;
  return null;
end $$;
create trigger chamados_recorrencia after update on public.chamados for each row execute function public.criar_proxima_recorrencia();

create or replace function public.registrar_fim_repeticao() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.repeticao_ate is distinct from old.repeticao_ate then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (new.id, 'recorrencia', coalesce('Repete até ' || to_char(new.repeticao_ate at time zone 'America/Sao_Paulo','DD/MM/YYYY'), 'Repetição sem data para parar'),
            coalesce((select nome from public.perfis where id = auth.uid()), 'sistema'));
  end if;
  return null;
end $$;
create trigger chamados_fim_repeticao after update of repeticao_ate on public.chamados for each row execute function public.registrar_fim_repeticao();

-- Avisos: novo chamado (para o administrador) e devolutiva (para quem pediu)
create or replace function public.avisar_novo_chamado() returns trigger language plpgsql security definer set search_path = ''
as $$ begin perform public.disparar_aviso('novo', new.id); return null; end $$;
create trigger chamados_avisar after insert on public.chamados for each row when (new.origem_id is null and not new.registrado_depois and not new.compromisso) execute function public.avisar_novo_chamado();

create or replace function public.registrar_devolutiva() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.devolutiva is distinct from old.devolutiva and nullif(btrim(new.devolutiva), '') is not null then
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (new.id, 'devolutiva', left(new.devolutiva, 300), coalesce((select nome from public.perfis where id = auth.uid()), 'sistema'));
  end if;
  if new.status is distinct from old.status and new.status in ('concluido', 'cancelado')
     and not new.compromisso and new.criado_por is not null and new.criado_por is distinct from auth.uid()
     and not (new.status = 'concluido' and new.repeticao <> 'nenhuma' and nullif(btrim(new.devolutiva), '') is null) then
    perform public.disparar_aviso('devolutiva', new.id);
  end if;
  return null;
end $$;
create trigger chamados_devolutiva after update on public.chamados for each row execute function public.registrar_devolutiva();

-- Fim do expediente: pausa o que estava em andamento e passa o que não terminou para o próximo dia útil
create or replace function public.rolar_pendentes(p_agora timestamptz default now())
returns int language plpgsql security definer set search_path = ''
as $$
declare
  tz text := 'America/Sao_Paulo';
  hoje date := (p_agora at time zone tz)::date;
  fim_hoje timestamptz := ((p_agora at time zone tz)::date + time '23:59:59') at time zone tz;
  prox date := hoje + 1; inicio timestamptz; r record; nova timestamptz; n int := 0;
begin
  while not public.dia_util(prox) loop prox := prox + 1; end loop;
  inicio := (prox + (select j.ini from public.jornada() j)) at time zone tz;
  update public.chamados set status = 'concluido' where compromisso and status in ('aberto','pausado','em_andamento') and agendado_para <= fim_hoje;
  update public.chamados set status = 'pausado' where status = 'em_andamento' and not compromisso;
  for r in
    select c.id, c.duracao_min, c.status from public.chamados c
    where not c.compromisso and ((c.status = 'pausado' and (c.agendado_para is null or c.agendado_para <= fim_hoje))
       or (c.status = 'aberto' and c.agendado_para is not null and c.agendado_para <= fim_hoje))
    order by (c.status = 'pausado') desc, case c.importancia when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end, c.agendado_para nulls first
  loop
    nova := public.proximo_horario_livre(inicio, r.duracao_min, r.id);
    continue when nova is null;
    update public.chamados set agendado_para = nova, auto_agendado = true where id = r.id;
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (r.id, 'agenda', case when r.status = 'pausado' then 'Pausado no fim do expediente; continua em ' else 'Não concluído no dia; passou para ' end
            || to_char(nova at time zone tz, 'DD/MM HH24:MI'), 'sistema');
    n := n + 1;
  end loop;
  return n;
end $$;


-- ---------------------------------------------------------------------
-- 5b. COMPROMISSOS, AJUSTE DE HORÁRIO, PRAZOS, LEMBRETES E CÓPIAS
-- ---------------------------------------------------------------------

-- De onde o prazo começa a contar: tarefas que se repetem e datas escolhidas por quem pediu contam do horário marcado;
-- o que entra na fila (encaixe automático) conta da abertura
create or replace function public.base_do_prazo(c public.chamados) returns timestamptz language sql stable set search_path = ''
as $$
  select case when c.agendado_para is not null and coalesce(c.prazo_conta_agenda, c.repeticao <> 'nenhuma' or c.origem_id is not null or not c.auto_agendado)
              then greatest(c.criado_em, c.agendado_para) else c.criado_em end
$$;

-- Prazo = janela da urgência (até 8 h não conta o almoço), mas nunca antes de dar tempo de fazer a tarefa
create or replace function public.calcular_prazo(c public.chamados) returns timestamptz language sql stable set search_path = ''
as $$
  with b as (select public.base_do_prazo(c) as base, coalesce((select horas from public.prazos where importancia = c.importancia), 72) as h)
  select greatest(
    case when b.h <= 8 then (select max(s.fim) from public.segmentos(b.base, b.h * 60) s) else b.base + make_interval(hours => b.h) end,
    (select max(s.fim) from public.segmentos(b.base, greatest(coalesce(c.duracao_min, 0), 0)) s)
  ) from b
$$;

-- Prazo calculado na abertura e recalculado se a urgência mudar. Enquanto o prazo não venceu e a tarefa
-- não começou, mudar a duração ou remarcar à mão recalcula; remanejos do sistema não empurram o prazo
create or replace function public.definir_prazo() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.repeticao <> 'nenhuma' and new.hora_serie is null and new.agendado_para is not null then
      new.hora_serie := (new.agendado_para at time zone 'America/Sao_Paulo')::time;
    end if;
    new.prazo_conta_agenda := new.agendado_para is not null and (new.repeticao <> 'nenhuma' or new.origem_id is not null or not new.auto_agendado);
  end if;
  if new.compromisso or new.registrado_depois then new.prazo_em := null; return new; end if;
  if tg_op = 'INSERT' or new.importancia is distinct from old.importancia
     or (new.status = 'aberto' and old.prazo_em > now()
         and (new.duracao_min is distinct from old.duracao_min
              or (new.agendado_para is distinct from old.agendado_para and not new.auto_agendado))) then
    new.prazo_em := public.calcular_prazo(new);
    new.prazo_alertado := new.prazo_em <= now() + interval '30 minutes' and tg_op = 'UPDATE';
  end if;
  return new;
end $$;
create trigger chamados_prazo before insert or update of importancia, agendado_para, duracao_min on public.chamados for each row execute function public.definir_prazo();

-- Bloquear horário: cria o compromisso e tira dali o que pode ser remanejado
create or replace function public.criar_compromisso(p_descricao text, p_inicio timestamptz, p_fim timestamptz, p_repeticao text default 'nenhuma')
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare eu public.perfis; v_min int; novo bigint; r record; nova timestamptz; n int := 0;
  local_ini timestamp := p_inicio at time zone 'America/Sao_Paulo';
begin
  if not public.is_admin() then raise exception 'Apenas o administrador bloqueia horários.'; end if;
  select * into eu from public.perfis where id = auth.uid();
  if nullif(btrim(p_descricao), '') is null then raise exception 'Escreva o que é o compromisso.'; end if;
  if p_fim <= p_inicio then raise exception 'O horário de fim precisa ser depois do início.'; end if;
  if p_fim - p_inicio > interval '10 hours' then raise exception 'Um compromisso pode ter no máximo 10 horas.'; end if;
  if p_repeticao not in ('nenhuma','diaria','semanal','mensal') then raise exception 'Repetição inválida.'; end if;
  v_min := ceil(extract(epoch from p_fim - p_inicio) / 60)::int;
  insert into public.chamados (nome, cargo, criado_por, importancia, tipo, tipo_outro, observacoes, agendado_para, duracao_min, auto_agendado, compromisso,
                               repeticao, repeticao_dias, repeticao_dia_mes)
  values (eu.nome, eu.cargo, eu.id, 'media', 'outros', 'Compromisso', btrim(p_descricao), p_inicio, least(600, greatest(5, v_min)), false, true,
          p_repeticao, case when p_repeticao = 'semanal' then array[extract(dow from local_ini)::smallint] end,
          case when p_repeticao = 'mensal' then extract(day from local_ini)::smallint end)
  returning id into novo;
  for r in
    select distinct o.id, c.duracao_min from public.ocupacoes(p_inicio, p_fim + interval '1 day', novo) o join public.chamados c on c.id = o.id
    where o.movel and o.ini < p_fim and o.fim > p_inicio
  loop
    nova := public.proximo_horario_livre(greatest(now(), p_fim), r.duracao_min, r.id);
    update public.chamados set prazo_em = case when prazo_em is not null and agendado_para is not null and nova > agendado_para then prazo_em + (nova - agendado_para) else prazo_em end,
           prazo_alertado = case when prazo_em is not null and agendado_para is not null and nova > agendado_para then false else prazo_alertado end,
           agendado_para = nova, auto_agendado = true where id = r.id;
    insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
    values (r.id, 'agenda', 'Remanejado: horário bloqueado para "' || left(btrim(p_descricao), 80) || '"', 'sistema');
    n := n + 1;
  end loop;
  return jsonb_build_object('id', novo, 'remanejados', n);
end $$;

-- Corrigir um trecho real (ex.: esqueceu de finalizar). p_fim nulo mantém em andamento; p_concluir encerra o chamado no horário informado
create or replace function public.ajustar_sessao(p_sessao_id bigint, p_inicio timestamptz, p_fim timestamptz default null, p_concluir boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
declare s public.chamado_sessoes; c public.chamados; quem text; tz text := 'America/Sao_Paulo'; antes text; total int;
begin
  if not public.is_admin() then raise exception 'Apenas o administrador ajusta horários.'; end if;
  select * into s from public.chamado_sessoes where id = p_sessao_id for update;
  if s.id is null then raise exception 'Trecho não encontrado.'; end if;
  select * into c from public.chamados where id = s.chamado_id for update;
  if p_inicio is null then raise exception 'Informe o início.'; end if;
  if p_fim is not null and p_fim <= p_inicio then raise exception 'O fim precisa ser depois do início.'; end if;
  if coalesce(p_fim, p_inicio) > now() + interval '5 minutes' then raise exception 'O horário não pode estar no futuro.'; end if;
  if s.fim is not null and p_fim is null then raise exception 'Informe o fim do trecho.'; end if;
  if p_concluir and p_fim is null then raise exception 'Para encerrar, informe o horário de fim.'; end if;
  if exists (select 1 from public.chamado_sessoes o where o.chamado_id = s.chamado_id and o.id <> s.id
             and o.inicio < coalesce(p_fim, now()) and coalesce(o.fim, now()) > p_inicio) then
    raise exception 'Este horário se sobrepõe a outro trecho do mesmo chamado.';
  end if;
  quem := coalesce((select nome from public.perfis where id = auth.uid()), 'administrador');
  antes := to_char(s.inicio at time zone tz, 'DD/MM HH24:MI') || '–' || coalesce(to_char(s.fim at time zone tz, 'HH24:MI'), 'em andamento');
  update public.chamado_sessoes set inicio = p_inicio, fim = p_fim, manual = true where id = s.id;
  if s.fim is null and p_fim is not null then
    update public.chamados set iniciado_em = null where id = c.id;   -- impede o gatilho de somar o tempo até agora
    update public.chamados set status = case when p_concluir then 'concluido' else 'pausado' end where id = c.id;
  end if;
  select coalesce(sum(greatest(1, ceil(extract(epoch from fim - inicio) / 60)))::int, 0) into total
  from public.chamado_sessoes where chamado_id = c.id and fim is not null;
  update public.chamados set
    trabalhado_min = total,
    iniciado_em = case when status = 'em_andamento' then (select inicio from public.chamado_sessoes where chamado_id = c.id and fim is null)
                       else (select max(inicio) from public.chamado_sessoes where chamado_id = c.id) end,
    concluido_em = case when status = 'concluido' then (select max(fim) from public.chamado_sessoes where chamado_id = c.id) else concluido_em end
  where id = c.id;
  if s.fim is null and p_fim is not null then
    update public.chamado_eventos set detalhe = case when p_concluir then 'Finalizado às ' else 'Pausado às ' end
        || to_char(p_fim at time zone tz, 'HH24:MI') || ', levou ' || public.texto_duracao(total)
    where id = (select max(id) from public.chamado_eventos where chamado_id = c.id and acao in ('finalizado', 'pausado'));
  end if;
  insert into public.chamado_eventos (chamado_id, acao, detalhe, feito_por)
  values (c.id, 'manual', 'Horário real ajustado: ' || antes || ' → ' || to_char(p_inicio at time zone tz, 'DD/MM HH24:MI') || '–'
          || coalesce(to_char(p_fim at time zone tz, 'HH24:MI'), 'em andamento') || case when p_concluir then ' (encerrado)' else '' end, quem);
end $$;

-- A cada 5 minutos: resumo no início do expediente, passagem das pendências 2 min depois do fim,
-- lembrete 10 min antes e alerta de prazo vencendo em 30 min (tudo segue o horário de trabalho salvo)
create or replace function public.tarefas_periodicas() returns int language plpgsql security definer set search_path = ''
as $$
declare r record; n int := 0; j record; agora_l timestamp := now() at time zone 'America/Sao_Paulo'; hoje text := (now() at time zone 'America/Sao_Paulo')::date::text;
begin
  select * into j from public.jornada();
  if public.dia_util(agora_l::date) and agora_l::time >= j.ini and agora_l::time < j.ini + interval '2 hours'
     and coalesce((select valor from public.config_privada where chave = 'ultimo_resumo'), '') <> hoje then
    insert into public.config_privada values ('ultimo_resumo', hoje) on conflict (chave) do update set valor = excluded.valor;
    perform public.disparar_aviso('resumo', 0);
  end if;
  if public.dia_util(agora_l::date) and agora_l::time >= j.fim + interval '2 minutes'
     and coalesce((select valor from public.config_privada where chave = 'ultimo_rolar'), '') <> hoje then
    insert into public.config_privada values ('ultimo_rolar', hoje) on conflict (chave) do update set valor = excluded.valor;
    perform public.rolar_pendentes();
  end if;
  for r in select id, agendado_para from public.chamados
           where status in ('aberto', 'pausado') and agendado_para >= now() + interval '4 minutes' and agendado_para < now() + interval '11 minutes'
             and lembrete_para is distinct from agendado_para loop
    update public.chamados set lembrete_para = r.agendado_para where id = r.id;
    perform public.disparar_aviso('lembrete', r.id); n := n + 1;
  end loop;
  for r in select id from public.chamados
           where status in ('aberto', 'em_andamento', 'pausado') and prazo_em is not null and not prazo_alertado and prazo_em <= now() + interval '30 minutes' loop
    update public.chamados set prazo_alertado = true where id = r.id;
    perform public.disparar_aviso('prazo', r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- Resumo do dia (chamado pela rotina acima; também pode ser chamado à mão)
create or replace function public.resumo_do_dia() returns void language plpgsql security definer set search_path = ''
as $$ begin if public.dia_util((now() at time zone 'America/Sao_Paulo')::date) then perform public.disparar_aviso('resumo', 0); end if; end $$;

-- Sexta 18:00: cópia de segurança (função "backup"; endereço em config_privada.url_backup)
create or replace function public.disparar_backup() returns void language plpgsql security definer set search_path = ''
as $$
declare u text := (select valor from public.config_privada where chave = 'url_backup');
begin
  if u is null then return; end if;
  perform net.http_post(url := u,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', (select valor from public.config_privada where chave = 'segredo_avisos')),
    body := jsonb_build_object('origem', 'semanal'), timeout_milliseconds := 60000);
end $$;

-- horários em UTC (Brasília = UTC-3)
-- de 06:00 a 20:55 em Brasília (09–23 UTC): resumo, fim do dia, lembretes e prazos
select cron.schedule('chamados-lembretes-e-prazos', '*/5 9-23 * * 1-5', $$select public.tarefas_periodicas()$$);
select cron.schedule('chamados-backup-semanal', '0 21 * * 5', $$select public.disparar_backup()$$);

-- ---------------------------------------------------------------------
-- 6. REGRAS DE ACESSO (RLS) E PERMISSÕES
-- ---------------------------------------------------------------------

alter table public.perfis enable row level security;
alter table public.chamados enable row level security;
alter table public.chamado_eventos enable row level security;
alter table public.chamado_sessoes enable row level security;
alter table public.chamado_anexos enable row level security;
alter table public.sugestoes enable row level security;
alter table public.dias_sem_expediente enable row level security;
alter table public.push_inscricoes enable row level security;
alter table public.config_privada enable row level security;   -- sem políticas: ninguém lê pelo site
alter table public.abertura_limite enable row level security;  -- idem
alter table public.prazos enable row level security;

create policy "ve o proprio perfil ou admin ve todos" on public.perfis for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy "admin edita perfis" on public.perfis for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- A agenda é privada: só administrador e Diretoria/Gerência leem; só o administrador altera
create policy "admin e gestao veem chamados" on public.chamados for select to authenticated using ((select public.pode_ver_agenda()));
create policy "admin edita chamados" on public.chamados for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin apaga chamados" on public.chamados for delete to authenticated using ((select public.is_admin()));
create policy "admin e gestao veem historico" on public.chamado_eventos for select to authenticated using ((select public.pode_ver_agenda()));
create policy "admin e gestao veem tempo real" on public.chamado_sessoes for select to authenticated using ((select public.pode_ver_agenda()));

create policy "ver anexos permitidos" on public.chamado_anexos for select to authenticated using ((select public.pode_ver_anexo(chamado_id)));
create policy "admin remove anexo" on public.chamado_anexos for delete to authenticated using ((select public.is_admin()));

create policy "admin ve todas, gestao ve as suas" on public.sugestoes for select to authenticated using ((select public.is_admin()) or autor_id = (select auth.uid()));

create policy "qualquer conta ativa ve os dias sem expediente" on public.dias_sem_expediente for select to authenticated using (true);
create policy "admin inclui" on public.dias_sem_expediente for insert to authenticated with check ((select public.is_admin()));
create policy "admin altera" on public.dias_sem_expediente for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin remove" on public.dias_sem_expediente for delete to authenticated using ((select public.is_admin()));

create policy "contas ativas veem os prazos" on public.prazos for select to authenticated using (true);
create policy "admin altera prazos" on public.prazos for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "ve os proprios aparelhos" on public.push_inscricoes for select to authenticated using (user_id = (select auth.uid()));

-- Ninguém sem login acessa nada
revoke all on all tables in schema public from anon;
grant select, update on public.perfis to authenticated;
grant select, update, delete on public.chamados to authenticated;
grant select on public.chamado_eventos, public.chamado_sessoes, public.sugestoes, public.push_inscricoes to authenticated;
grant select, delete on public.chamado_anexos to authenticated;
grant select, insert, update, delete on public.dias_sem_expediente to authenticated;
grant select, update on public.prazos to authenticated;
revoke all on public.config_privada, public.abertura_limite from authenticated;

-- Funções: fechadas por padrão, abertas só as que o site chama
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_admin(), public.pode_ver_agenda(), public.pode_ver_anexo(bigint), public.pode_anexar(bigint), public.id_da_pasta(text),
  public.abrir_chamado(text,text,text,timestamptz,text,text,smallint[],smallint,smallint,timestamptz,text),
  public.meus_chamados_abertos(), public.meus_chamados_encerrados(),
  public.cancelar_chamado(bigint,text,text,boolean), public.avaliar_chamado(bigint,smallint,text),
  public.sugerir_mudanca(bigint,timestamptz,text,smallint,text), public.sugerir_lote(jsonb,text),
  public.decidir_sugestao(bigint,boolean,text), public.decidir_lote(uuid,boolean,text),
  public.registrar_anexo(text,text,text,int), public.registrar_atividade_feita(text,text,timestamptz,timestamptz,text,text),
  public.criar_compromisso(text,timestamptz,timestamptz,text), public.ajustar_sessao(bigint,timestamptz,timestamptz,boolean),
  public.jornada(), public.salvar_jornada(time,time,time,time), public.salvar_inscricao(text,text,text,text), public.remover_inscricao(text)
to authenticated;
grant execute on function public.existe_admin() to anon, authenticated;   -- a tela de login usa no primeiro acesso

-- ---------------------------------------------------------------------
-- 7. ARQUIVOS (Storage) — anexos privados, 10 MB cada
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'image/gif',
  'application/xml', 'text/xml', 'text/plain', 'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword'])
on conflict (id) do nothing;

-- Cópias de segurança: só administradores listam e baixam; quem grava é a função "backup"
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
create policy "backups: admin abre" on storage.objects for select to authenticated using (bucket_id = 'backups' and public.is_admin());

-- A pasta de cada arquivo é o número do chamado: anexos/123/arquivo.pdf
create policy "anexos: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and public.pode_anexar(public.id_da_pasta(name)));
create policy "anexos: abrir" on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and public.pode_ver_anexo(public.id_da_pasta(name)));
create policy "anexos: remover" on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and public.is_admin());

-- ---------------------------------------------------------------------
-- 8. DADOS INICIAIS
-- ---------------------------------------------------------------------

-- Segredo interno entre o banco e a função de avisos (gerado aleatoriamente)
insert into public.config_privada (chave, valor)
values ('segredo_avisos', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));

insert into public.prazos (importancia, horas) values ('urgente', 2), ('alta', 24), ('media', 72), ('baixa', 168);

-- Feriados nacionais (inclua os da sua cidade pela tela "Feriados e folgas")
insert into public.dias_sem_expediente (data, descricao) values
 ('2026-12-25', 'Natal'), ('2027-01-01', 'Confraternização Universal'), ('2027-02-08', 'Carnaval'), ('2027-02-09', 'Carnaval'),
 ('2027-03-26', 'Sexta-feira Santa'), ('2027-04-21', 'Tiradentes'), ('2027-05-01', 'Dia do Trabalho'), ('2027-05-27', 'Corpus Christi'),
 ('2027-09-07', 'Independência'), ('2027-10-12', 'Nossa Senhora Aparecida'), ('2027-11-02', 'Finados'), ('2027-11-15', 'Proclamação da República'),
 ('2027-11-20', 'Consciência Negra'), ('2027-12-25', 'Natal')
on conflict do nothing;
