-- Arena Replay — Supabase PostgreSQL
-- Cole no Supabase: SQL Editor > New query > Run (uma vez, projeto novo).
create extension if not exists pgcrypto;

create table if not exists arenas (
  id uuid primary key default gen_random_uuid(),
  nome text not null, cidade text default '', logo_url text default '',
  whatsapp text default '', plano text default 'start',
  suspensa boolean not null default false,
  criado_em timestamptz default now()
);
create table if not exists quadras (
  id uuid primary key default gen_random_uuid(),
  arena_id uuid references arenas(id) on delete cascade,
  nome text not null, modalidade text default 'futevolei', localizacao text default 'Quadra', retencao_dias int default 30,
  janela_segundos int not null default 30 check (janela_segundos between 15 and 90),
  segundos_apos int not null default 5 check (segundos_apos between 0 and 30),
  preco_video numeric(10,2) not null default 4.90,
  gratis boolean not null default false,
  ativa boolean not null default true, criado_em timestamptz default now()
);
create table if not exists cameras (
  id uuid primary key default gen_random_uuid(),
  quadra_id uuid references quadras(id) on delete cascade,
  nome text not null, rtsp_url text default '', onvif_url text default '',
  qualidade text default '1080p', fps int default 25, protocolo text default 'RTSP', buffer_segundos int default 90,
  online boolean not null default false, ultimo_sinal timestamptz,
  criado_em timestamptz default now()
);
create table if not exists botoes (
  id uuid primary key default gen_random_uuid(),
  quadra_id uuid references quadras(id) on delete cascade,
  nome text default 'Botão do Golaço',
  codigo_dispositivo text unique not null, -- código que o ESP32 envia
  online boolean not null default false, ultimo_sinal timestamptz,
  criado_em timestamptz default now()
);
create table if not exists partidas (
  id uuid primary key default gen_random_uuid(),
  quadra_id uuid references quadras(id) on delete cascade,
  codigo text unique not null, -- código/QR da partida
  titulo text default '', ativa boolean not null default true,
  criado_em timestamptz default now()
);
create table if not exists momentos (
  id uuid primary key default gen_random_uuid(),
  quadra_id uuid references quadras(id) on delete set null,
  partida_id uuid references partidas(id) on delete set null,
  origem text not null default 'celular' check (origem in ('celular','botao','recorder','upload')),
  status text not null default 'pendente' check (status in ('pendente','processando','pronto','erro','excluido')),
  janela_segundos int not null default 30, segundos_apos int not null default 5,
  storage_path text default '', duracao_segundos numeric(8,2), titulo text default '', downloads int default 0,
  gratis boolean not null default false, preco numeric(10,2) not null default 4.90,
  jogador_nome text default '', whatsapp text default '',
  acionado_em timestamptz default now(), pronto_em timestamptz,
  expira_em timestamptz default (now() + interval '30 days')
);
create index if not exists momentos_quadra_idx on momentos (quadra_id, acionado_em desc);
create index if not exists momentos_status_idx on momentos (status, acionado_em);
create table if not exists pedidos (
  id uuid primary key default gen_random_uuid(),
  momento_id uuid references momentos(id) on delete cascade, plano_id uuid references planos(id) on delete set null, item text default '',
  nome text default '', whatsapp text default '',
  valor numeric(10,2) not null check (valor > 0),
  status text not null default 'pendente' check (status in ('pendente','confirmado','recusado')),
  referencia text unique not null, codigo_acesso text unique,
  confirmado_em timestamptz, criado_em timestamptz default now()
);
create table if not exists planos (
  id uuid primary key default gen_random_uuid(),
  nome text not null, tipo text not null default 'jogador',
  preco numeric(10,2) not null, descricao text default '', ativo boolean default true
);
create table if not exists jogadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null, whatsapp text default '', email text default '',
  criado_em timestamptz default now()
);
create table if not exists configuracoes (
  chave text primary key, valor jsonb not null, atualizado_em timestamptz default now()
);
create table if not exists logs (
  id uuid primary key default gen_random_uuid(),
  tipo text not null, mensagem text default '', criado_em timestamptz default now()
);
create table if not exists recorders (
  id uuid primary key default gen_random_uuid(),
  nome text default 'Recorder', online boolean default false,
  ultimo_sinal timestamptz, criado_em timestamptz default now()
);

insert into planos (nome,tipo,preco,descricao) values
 ('Vídeo individual','video',4.90,'Um momento em MP4'),
 ('Pacote 5 vídeos','video',14.90,'Cinco momentos'),
 ('Pacote 10 vídeos','video',24.90,'Dez momentos'),
 ('Plano Jogador','jogador',19.90,'Mensal'),
 ('Plano Premium','jogador',29.90,'Mensal'),
 ('Arena Start','arena',99,'Mensalidade da arena'),
 ('Arena Pro','arena',199,'Mensalidade da arena'),
 ('Arena Premium','arena',399,'Mensalidade da arena')
on conflict do nothing;
insert into configuracoes (chave,valor) values
 ('pix','{"chave":"","nome":"","cidade":"JAU"}'::jsonb),
 ('retencao_dias','30'::jsonb)
on conflict (chave) do nothing;

-- Bucket privado dos vídeos (acesso só por URL assinada gerada na API)
insert into storage.buckets (id,name,public) values ('clips','clips',false)
on conflict (id) do nothing;

alter table arenas enable row level security;
alter table quadras enable row level security;
alter table cameras enable row level security;
alter table botoes enable row level security;
alter table partidas enable row level security;
alter table momentos enable row level security;
alter table pedidos enable row level security;
alter table planos enable row level security;
alter table jogadores enable row level security;
alter table configuracoes enable row level security;
alter table logs enable row level security;
alter table recorders enable row level security;
revoke all on arenas,quadras,cameras,botoes,partidas,momentos,pedidos,planos,jogadores,configuracoes,logs,recorders from anon,authenticated;
grant all on arenas,quadras,cameras,botoes,partidas,momentos,pedidos,planos,jogadores,configuracoes,logs,recorders to service_role;
