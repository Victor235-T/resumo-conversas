-- ============================================================
-- Resumo de Conversas - Schema Supabase (PostgreSQL)
-- Execute no SQL Editor do Supabase.
-- ============================================================

-- ------------------------------------------------------------
-- Mensagens brutas recebidas via webhook da Z-API
-- ------------------------------------------------------------
create table if not exists conversas_mensagens (
  id            bigserial primary key,
  instancia     text,
  remote_jid    text not null,          -- identificador do chat (chatLid ou telefone)
  telefone      text,
  chat_lid      text,
  nome_contato  text,
  from_me       boolean not null default false,
  is_grupo      boolean not null default false,
  tipo          text not null default 'texto',
  mensagem      text,
  message_id    text unique,            -- idempotencia do webhook
  momento       timestamptz not null default now(),
  criado_em     timestamptz not null default now()
);

create index if not exists idx_msg_jid_momento on conversas_mensagens (remote_jid, momento desc);
create index if not exists idx_msg_momento     on conversas_mensagens (momento desc);
create index if not exists idx_msg_grupo       on conversas_mensagens (is_grupo, momento desc);

-- ------------------------------------------------------------
-- Resumos gerados pela IA (diarios e semanais)
-- ------------------------------------------------------------
create table if not exists resumos_conversas (
  id             bigserial primary key,
  remote_jid     text not null,
  nome_contato   text,
  periodo        text not null check (periodo in ('diario','semanal')),
  data_inicio    date not null,
  data_fim       date not null,
  resumo         text not null,
  pendencias     jsonb not null default '[]'::jsonb,
  sentimento     text,
  prioridade     text,
  qtd_mensagens  integer not null default 0,
  tokens_entrada integer not null default 0,
  tokens_saida   integer not null default 0,
  modelo         text,
  criado_em      timestamptz not null default now(),
  constraint uq_resumo_periodo unique (remote_jid, periodo, data_inicio)
);

create index if not exists idx_resumo_periodo on resumos_conversas (periodo, data_inicio desc);

-- ------------------------------------------------------------
-- Log de execucoes (auditoria de custo)
-- ------------------------------------------------------------
create table if not exists resumo_execucoes (
  id                bigserial primary key,
  periodo           text not null,
  data_inicio       date not null,
  data_fim          date not null,
  conversas_lidas   integer not null default 0,
  conversas_puladas integer not null default 0,
  chamadas_ia       integer not null default 0,
  tokens_entrada    integer not null default 0,
  tokens_saida      integer not null default 0,
  custo_estimado    numeric(10,5) not null default 0,
  canais_enviados   text,
  status            text not null default 'ok',
  erro              text,
  duracao_ms        integer,
  criado_em         timestamptz not null default now()
);

create index if not exists idx_execucoes_data on resumo_execucoes (criado_em desc);

-- ------------------------------------------------------------
-- Consulta util: custo acumulado por mes
-- ------------------------------------------------------------
-- select date_trunc('month', criado_em) as mes,
--        sum(custo_estimado) as custo_usd,
--        sum(chamadas_ia)    as chamadas
--   from resumo_execucoes
--  group by 1 order by 1 desc;

-- ------------------------------------------------------------
-- Limpeza automatica (opcional, requer extensao pg_cron):
-- apaga mensagens brutas com mais de 90 dias. Os resumos ficam.
-- ------------------------------------------------------------
-- select cron.schedule('limpeza-mensagens', '0 4 * * *',
--   $$ delete from conversas_mensagens where momento < now() - interval '90 days' $$);
