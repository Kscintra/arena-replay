-- Arena Replay: paridade com o card (rodar uma vez no Supabase já criado)
alter table quadras add column if not exists localizacao text default 'Quadra';
alter table quadras add column if not exists retencao_dias int default 30;
alter table cameras add column if not exists protocolo text default 'RTSP';
alter table cameras add column if not exists buffer_segundos int default 90;
alter table momentos add column if not exists titulo text default '';
alter table momentos add column if not exists downloads int default 0;
alter table pedidos add column if not exists plano_id uuid references planos(id) on delete set null;
alter table pedidos add column if not exists item text default '';
alter table pedidos alter column momento_id drop not null;
create table if not exists jogadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null, whatsapp text default '', email text default '',
  criado_em timestamptz default now()
);
alter table jogadores enable row level security;
revoke all on jogadores from anon, authenticated;
grant all on jogadores to service_role;
update planos set descricao='1 lance em MP4, pronto para compartilhar' where nome='Vídeo individual';
update planos set descricao='5 lances para baixar quando quiser' where nome='Pacote 5 vídeos';
update planos set descricao='10 lances, melhor custo por vídeo' where nome='Pacote 10 vídeos';
update planos set descricao='Momentos ilimitados nas arenas participantes' where nome='Plano Jogador';
update planos set descricao='Ilimitado + vídeos verticais para Reels e compilações' where nome='Plano Premium';
