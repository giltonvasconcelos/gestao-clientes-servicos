-- ============================================================================
-- Gestão de Clientes e Serviços — schema Supabase
-- Projeto existente: "plataforma-cursos" (ref obwkbvdvizjuijaxsjlo)
--
-- Cole este arquivo inteiro no SQL Editor do Supabase e execute.
-- Idempotente: pode ser executado de novo sem apagar dados.
-- Todas as tabelas novas usam o prefixo gcs_ e NÃO alteram as tabelas
-- existentes da plataforma de cursos.
--
-- Segurança:
--   * RLS habilitado em todas as tabelas gcs_*;
--   * única política por tabela: somente o admin autenticado
--     (vasconcelos.gilton@gmail.com) lê/escreve. Sem leitura pública/anon;
--   * o portal do cliente NÃO acessa as tabelas: ele só chama as RPCs
--     security definer gcs_portal / gcs_portal_solicitar, que validam o
--     código de acesso e devolvem apenas o mínimo necessário
--     (nunca documento, e-mail, WhatsApp ou o próprio código);
--   * bucket de documentos privado, acessível só pelo admin.
--     Download pelo portal (anon) NÃO é liberado de propósito: uma policy
--     de leitura anon no storage seria ampla demais. No portal, o cliente
--     vê a lista de documentos e o botão "solicitar envio" cria uma ordem
--     de serviço; o admin baixa o arquivo e envia ao cliente.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Tabelas
-- ----------------------------------------------------------------------------

create table if not exists public.gcs_clientes (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  tipo          text not null check (tipo in ('mei', 'empresa', 'pf')),
  documento     text,
  contato_nome  text,
  email         text,
  whatsapp      text,
  atividade     text,
  regime        text,
  codigo_acesso text unique,
  ativo         boolean not null default true,
  observacoes   text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.gcs_catalogo (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null,
  categoria      text not null,
  tipo           text not null check (tipo in ('servico', 'produto')),
  preco_centavos int not null default 0,
  recorrencia    text not null default 'unico'
                 check (recorrencia in ('unico', 'mensal', 'anual')),
  observacoes    text,
  ativo          boolean not null default true,
  unique (nome, categoria)
);

create table if not exists public.gcs_ordens (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references public.gcs_clientes (id) on delete cascade,
  catalogo_id    uuid references public.gcs_catalogo (id) on delete set null,
  titulo         text not null,
  descricao      text,
  valor_centavos int not null default 0,
  status         text not null default 'solicitado'
                 check (status in ('solicitado', 'em_execucao', 'concluido',
                                   'cobrado', 'pago', 'cancelado')),
  vencimento     date,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  concluido_em   timestamptz,
  pago_em        timestamptz
);

-- Financeiro do Gilton (contas a receber/pagar).
create table if not exists public.gcs_transacoes (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid references public.gcs_clientes (id) on delete set null,
  ordem_id       uuid unique references public.gcs_ordens (id) on delete set null,
  tipo           text not null check (tipo in ('receber', 'pagar')),
  descricao      text not null,
  valor_centavos int not null default 0,
  vencimento     date,
  pago           boolean not null default false,
  pago_em        date,
  criado_em      timestamptz not null default now()
);

create table if not exists public.gcs_vencimentos (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references public.gcs_clientes (id) on delete cascade,
  titulo         text not null,
  tipo           text not null default 'personalizado'
                 check (tipo in ('das', 'dasn', 'dae', 'certificado', 'personalizado')),
  vencimento     date not null,
  valor_centavos int,
  recorrencia    text not null default 'unico'
                 check (recorrencia in ('unico', 'mensal', 'anual')),
  status         text not null default 'pendente'
                 check (status in ('pendente', 'cumprido')),
  observacoes    text,
  criado_em      timestamptz not null default now()
);

-- Financeiro do cliente (lançamentos de entrada/saída dele).
create table if not exists public.gcs_lancamentos_cliente (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references public.gcs_clientes (id) on delete cascade,
  data           date not null default current_date,
  tipo           text not null check (tipo in ('entrada', 'saida')),
  categoria      text,
  descricao      text,
  valor_centavos int not null default 0,
  criado_em      timestamptz not null default now()
);

create table if not exists public.gcs_documentos (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references public.gcs_clientes (id) on delete cascade,
  ordem_id        uuid references public.gcs_ordens (id) on delete set null,
  nome            text not null,
  caminho_storage text not null,
  tamanho_bytes   bigint,
  criado_em       timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Índices
-- ----------------------------------------------------------------------------

create index if not exists gcs_ordens_cliente_idx
  on public.gcs_ordens (cliente_id);
create index if not exists gcs_ordens_status_idx
  on public.gcs_ordens (status);
create index if not exists gcs_ordens_vencimento_idx
  on public.gcs_ordens (vencimento);

create index if not exists gcs_transacoes_cliente_idx
  on public.gcs_transacoes (cliente_id);
create index if not exists gcs_transacoes_vencimento_idx
  on public.gcs_transacoes (vencimento);
create index if not exists gcs_transacoes_pago_idx
  on public.gcs_transacoes (pago);

create index if not exists gcs_vencimentos_cliente_idx
  on public.gcs_vencimentos (cliente_id);
create index if not exists gcs_vencimentos_vencimento_idx
  on public.gcs_vencimentos (vencimento);
create index if not exists gcs_vencimentos_status_idx
  on public.gcs_vencimentos (status);

create index if not exists gcs_lancamentos_cliente_cliente_idx
  on public.gcs_lancamentos_cliente (cliente_id);
create index if not exists gcs_lancamentos_cliente_data_idx
  on public.gcs_lancamentos_cliente (data);

create index if not exists gcs_documentos_cliente_idx
  on public.gcs_documentos (cliente_id);
create index if not exists gcs_documentos_ordem_idx
  on public.gcs_documentos (ordem_id);

create index if not exists gcs_catalogo_categoria_idx
  on public.gcs_catalogo (categoria);

-- ----------------------------------------------------------------------------
-- atualizado_em automático
-- ----------------------------------------------------------------------------

create or replace function public.gcs_touch()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists gcs_clientes_touch on public.gcs_clientes;
create trigger gcs_clientes_touch
  before update on public.gcs_clientes
  for each row execute function public.gcs_touch();

drop trigger if exists gcs_ordens_touch on public.gcs_ordens;
create trigger gcs_ordens_touch
  before update on public.gcs_ordens
  for each row execute function public.gcs_touch();

-- ----------------------------------------------------------------------------
-- RLS: somente o admin autenticado. Nenhuma leitura pública/anon.
-- ----------------------------------------------------------------------------

alter table public.gcs_clientes            enable row level security;
alter table public.gcs_catalogo            enable row level security;
alter table public.gcs_ordens              enable row level security;
alter table public.gcs_transacoes          enable row level security;
alter table public.gcs_vencimentos         enable row level security;
alter table public.gcs_lancamentos_cliente enable row level security;
alter table public.gcs_documentos          enable row level security;

drop policy if exists gcs_admin_all on public.gcs_clientes;
create policy gcs_admin_all on public.gcs_clientes
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_catalogo;
create policy gcs_admin_all on public.gcs_catalogo
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_ordens;
create policy gcs_admin_all on public.gcs_ordens
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_transacoes;
create policy gcs_admin_all on public.gcs_transacoes
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_vencimentos;
create policy gcs_admin_all on public.gcs_vencimentos
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_lancamentos_cliente;
create policy gcs_admin_all on public.gcs_lancamentos_cliente
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

drop policy if exists gcs_admin_all on public.gcs_documentos;
create policy gcs_admin_all on public.gcs_documentos
  for all to authenticated
  using      (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com');

-- ----------------------------------------------------------------------------
-- Storage: bucket privado de documentos, só o admin acessa.
-- (Sem policy anon: o portal lista documentos e "solicitar envio" cria OS;
--  quem baixa e envia o arquivo é o admin.)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('gcs-documentos', 'gcs-documentos', false)
on conflict (id) do update set public = false;

drop policy if exists gcs_admin_select on storage.objects;
create policy gcs_admin_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'gcs-documentos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com'
  );

drop policy if exists gcs_admin_insert on storage.objects;
create policy gcs_admin_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gcs-documentos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com'
  );

drop policy if exists gcs_admin_update on storage.objects;
create policy gcs_admin_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'gcs-documentos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com'
  )
  with check (
    bucket_id = 'gcs-documentos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com'
  );

drop policy if exists gcs_admin_delete on storage.objects;
create policy gcs_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'gcs-documentos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'vasconcelos.gilton@gmail.com'
  );

-- ----------------------------------------------------------------------------
-- RPC do portal do cliente (security definer; valida o código de acesso)
-- Retorna null se o código for inválido/curto ou o cliente estiver inativo.
-- Nunca retorna documento, e-mail, WhatsApp ou o código de acesso.
-- ----------------------------------------------------------------------------

create or replace function public.gcs_portal(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo  text := upper(trim(coalesce(p_codigo, '')));
  v_cliente public.gcs_clientes%rowtype;
begin
  if length(v_codigo) < 8 then
    return null;
  end if;

  select *
    into v_cliente
    from public.gcs_clientes
   where upper(trim(coalesce(codigo_acesso, ''))) = v_codigo
     and ativo = true
   limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'cliente', jsonb_build_object(
      'nome', v_cliente.nome,
      'tipo', v_cliente.tipo
    ),
    'ordens', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id',             o.id,
                 'titulo',         o.titulo,
                 'status',         o.status,
                 'valor_centavos', o.valor_centavos,
                 'vencimento',     o.vencimento,
                 'criado_em',      o.criado_em
               )
               order by o.criado_em desc
             )
        from public.gcs_ordens o
       where o.cliente_id = v_cliente.id
    ), '[]'::jsonb),
    'vencimentos', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id',             v.id,
                 'titulo',         v.titulo,
                 'tipo',           v.tipo,
                 'vencimento',     v.vencimento,
                 'status',         v.status,
                 'valor_centavos', v.valor_centavos
               )
               order by v.vencimento asc
             )
        from public.gcs_vencimentos v
       where v.cliente_id = v_cliente.id
    ), '[]'::jsonb),
    'documentos', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id',              d.id,
                 'nome',            d.nome,
                 'criado_em',       d.criado_em,
                 'caminho_storage', d.caminho_storage
               )
               order by d.criado_em desc
             )
        from public.gcs_documentos d
       where d.cliente_id = v_cliente.id
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.gcs_portal(text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- RPC: cliente solicita um serviço pelo portal (cria ordem 'solicitado').
-- Retorna false se o código for inválido ou o título estiver fora de 1–160.
-- Também serve para o botão "solicitar envio" de um documento listado.
-- ----------------------------------------------------------------------------

create or replace function public.gcs_portal_solicitar(
  p_codigo    text,
  p_titulo    text,
  p_descricao text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo     text := upper(trim(coalesce(p_codigo, '')));
  v_titulo     text := trim(coalesce(p_titulo, ''));
  v_cliente_id uuid;
begin
  if length(v_codigo) < 8 then
    return false;
  end if;

  if length(v_titulo) < 1 or length(v_titulo) > 160 then
    return false;
  end if;

  select id
    into v_cliente_id
    from public.gcs_clientes
   where upper(trim(coalesce(codigo_acesso, ''))) = v_codigo
     and ativo = true
   limit 1;

  if not found then
    return false;
  end if;

  insert into public.gcs_ordens (cliente_id, titulo, descricao, valor_centavos, status)
  values (
    v_cliente_id,
    v_titulo,
    nullif(trim(coalesce(p_descricao, '')), ''),
    0,
    'solicitado'
  );

  return true;
end;
$$;

grant execute on function public.gcs_portal_solicitar(text, text, text)
  to anon, authenticated;

-- ----------------------------------------------------------------------------
-- RPC: caminho de um documento do cliente do código (só se for dele).
-- ATENÇÃO: isto NÃO libera download anon — não há policy de leitura anon
-- no storage, e signed URL exige permissão de leitura. O portal apenas
-- lista os documentos; o botão "solicitar envio" cria uma ordem via
-- gcs_portal_solicitar e o admin baixa/envia o arquivo. Esta função fica
-- disponível para conferência/uso futuro controlado, sem expor o bucket.
-- ----------------------------------------------------------------------------

create or replace function public.gcs_portal_documento(
  p_codigo       text,
  p_documento_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo  text := upper(trim(coalesce(p_codigo, '')));
  v_caminho text;
begin
  if length(v_codigo) < 8 or p_documento_id is null then
    return null;
  end if;

  select d.caminho_storage
    into v_caminho
    from public.gcs_documentos d
    join public.gcs_clientes c on c.id = d.cliente_id
   where d.id = p_documento_id
     and upper(trim(coalesce(c.codigo_acesso, ''))) = v_codigo
     and c.ativo = true
   limit 1;

  return v_caminho;  -- null se o documento não pertencer ao cliente do código
end;
$$;

grant execute on function public.gcs_portal_documento(text, uuid)
  to anon, authenticated;
