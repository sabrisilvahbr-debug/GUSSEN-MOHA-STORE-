-- =====================================================================
-- GUSSEN & GAL STORE — schema inicial
-- Supabase / PostgreSQL. Aplicar com `supabase db push` ou colando no
-- SQL Editor do painel do Supabase.
--
-- Princípios:
--  * Clientes não têm login: cada pedido tem um token de acesso secreto
--    (gerado no navegador, guardado aqui só como hash SHA-256).
--  * Nenhuma tabela de pedidos aceita UPDATE direto: toda mudança passa
--    por funções SECURITY DEFINER que validam permissões e transições.
--  * Preços SEMPRE vêm da tabela products no momento do pedido.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.order_status as enum (
  'AGUARDANDO_PAGAMENTO',
  'PAGAMENTO_INFORMADO',
  'EM_ANALISE',
  'PAGAMENTO_CONFIRMADO',
  'EM_PROCESSAMENTO',
  'ENTREGUE',
  'CANCELADO',
  'REEMBOLSO_SOLICITADO',
  'REEMBOLSADO'
);

-- ---------------------------------------------------------------------
-- Utilitário: updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- profiles (admins/equipe; clientes não precisam de conta)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.tg_set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', null))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Verificação de admin feita SEMPRE no banco.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_entity_idx on public.admin_audit_logs (entity, entity_id);
create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);

-- ---------------------------------------------------------------------
-- Configurações da loja
-- ---------------------------------------------------------------------
create table public.store_settings (
  key text primary key,
  value text not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger store_settings_updated_at before update on public.store_settings
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 40),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger categories_updated_at before update on public.categories
  for each row execute function public.tg_set_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  price_cents int not null check (price_cents > 0 and price_cents <= 10000000),
  image_url text check (image_url is null or image_url ~ '^https://'),
  category_id uuid references public.categories (id) on delete set null,
  compatibility text not null default '' check (char_length(compatibility) <= 500),
  delivery_instructions text not null default '' check (char_length(delivery_instructions) <= 1000),
  stock int check (stock is null or stock >= 0), -- null = ilimitado (produto digital)
  active boolean not null default true,
  deleted_at timestamptz,                         -- exclusão lógica
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products (category_id);
create index products_active_idx on public.products (active) where deleted_at is null;
create trigger products_updated_at before update on public.products
  for each row execute function public.tg_set_updated_at();

-- Auditoria automática de qualquer mudança em produtos/categorias/configurações
create or replace function public.tg_audit_admin_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_details jsonb;
begin
  if tg_op = 'DELETE' then
    v_details := jsonb_build_object('old', to_jsonb(old));
  elsif tg_op = 'UPDATE' then
    v_details := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  else
    v_details := jsonb_build_object('new', to_jsonb(new));
  end if;
  begin
    v_id := case when tg_op = 'DELETE' then (to_jsonb(old) ->> 'id')::uuid else (to_jsonb(new) ->> 'id')::uuid end;
  exception when others then v_id := null; -- store_settings usa chave texto
  end;
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id, v_details);
  return coalesce(new, old);
end $$;

create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.tg_audit_admin_change();
create trigger categories_audit after insert or update or delete on public.categories
  for each row execute function public.tg_audit_admin_change();
create trigger store_settings_audit after insert or update or delete on public.store_settings
  for each row execute function public.tg_audit_admin_change();

-- ---------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  access_token_hash text not null,
  idempotency_key uuid not null unique,
  customer_name text not null check (char_length(customer_name) between 2 and 80),
  game_user text check (game_user is null or char_length(game_user) <= 40),
  platform text not null check (platform in ('android', 'ios')),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10,13}$'),
  status public.order_status not null default 'AGUARDANDO_PAGAMENTO',
  subtotal_cents int not null check (subtotal_cents > 0),
  total_cents int not null check (total_cents > 0),
  delivery_notes text check (delivery_notes is null or char_length(delivery_notes) <= 2000),
  paid_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_status_idx on public.orders (status);
create index orders_created_idx on public.orders (created_at desc);
create index orders_whatsapp_idx on public.orders (whatsapp, created_at desc);
create trigger orders_updated_at before update on public.orders
  for each row execute function public.tg_set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  product_name text not null,           -- snapshot no momento da compra
  unit_price_cents int not null check (unit_price_cents > 0),
  quantity int not null check (quantity between 1 and 20),
  line_total_cents int not null check (line_total_cents = unit_price_cents * quantity),
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  changed_by uuid references auth.users (id) on delete set null,
  source text not null check (source in ('cliente', 'admin', 'webhook', 'sistema')),
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- Transições permitidas (fonte da verdade; espelhada em src/lib/orderStatus.ts)
create table public.order_status_transitions (
  from_status public.order_status not null,
  to_status public.order_status not null,
  primary key (from_status, to_status)
);
insert into public.order_status_transitions (from_status, to_status) values
  ('AGUARDANDO_PAGAMENTO', 'PAGAMENTO_INFORMADO'),
  ('AGUARDANDO_PAGAMENTO', 'PAGAMENTO_CONFIRMADO'),
  ('AGUARDANDO_PAGAMENTO', 'CANCELADO'),
  ('PAGAMENTO_INFORMADO', 'EM_ANALISE'),
  ('PAGAMENTO_INFORMADO', 'PAGAMENTO_CONFIRMADO'),
  ('PAGAMENTO_INFORMADO', 'AGUARDANDO_PAGAMENTO'),
  ('PAGAMENTO_INFORMADO', 'CANCELADO'),
  ('EM_ANALISE', 'PAGAMENTO_CONFIRMADO'),
  ('EM_ANALISE', 'AGUARDANDO_PAGAMENTO'),
  ('EM_ANALISE', 'CANCELADO'),
  ('PAGAMENTO_CONFIRMADO', 'EM_PROCESSAMENTO'),
  ('PAGAMENTO_CONFIRMADO', 'ENTREGUE'),
  ('PAGAMENTO_CONFIRMADO', 'REEMBOLSO_SOLICITADO'),
  ('EM_PROCESSAMENTO', 'ENTREGUE'),
  ('EM_PROCESSAMENTO', 'REEMBOLSO_SOLICITADO'),
  ('ENTREGUE', 'REEMBOLSO_SOLICITADO'),
  ('REEMBOLSO_SOLICITADO', 'REEMBOLSADO'),
  ('REEMBOLSO_SOLICITADO', 'EM_PROCESSAMENTO'),
  ('REEMBOLSO_SOLICITADO', 'ENTREGUE');

-- ---------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  method text not null default 'pix' check (method in ('pix')),
  provider text not null default 'manual',         -- 'manual' ou nome do PSP futuro
  provider_txid text unique,                        -- idempotência de webhook
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'pendente' check (status in ('pendente', 'confirmado', 'rejeitado', 'reembolsado')),
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments (order_id);
create trigger payments_updated_at before update on public.payments
  for each row execute function public.tg_set_updated_at();

create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 5242880),
  status text not null default 'enviado' check (status in ('enviado', 'aceito', 'rejeitado')),
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index payment_proofs_order_idx on public.payment_proofs (order_id);

-- ---------------------------------------------------------------------
-- Suporte
-- ---------------------------------------------------------------------
create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  order_number text,
  name text not null check (char_length(name) between 2 and 80),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10,13}$'),
  topic text not null check (topic in ('pagamento', 'entrega', 'pedido', 'outro')),
  message text not null check (char_length(message) between 5 and 2000),
  status text not null default 'aberto' check (status in ('aberto', 'em_atendimento', 'resolvido')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_requests_status_idx on public.support_requests (status, created_at desc);
create trigger support_requests_updated_at before update on public.support_requests
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Rate limiting (por IP com hash + por chave lógica)
-- ---------------------------------------------------------------------
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  key_hash text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_idx on public.rate_limit_events (bucket, key_hash, created_at desc);

create or replace function public.request_ip()
returns text language plpgsql stable as $$
declare
  h json;
begin
  begin
    h := current_setting('request.headers', true)::json;
  exception when others then
    return 'unknown';
  end;
  return coalesce(
    split_part(h ->> 'x-forwarded-for', ',', 1),
    h ->> 'cf-connecting-ip',
    h ->> 'x-real-ip',
    'unknown'
  );
end $$;

create or replace function public.enforce_rate_limit(p_bucket text, p_key text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text := encode(extensions.digest(coalesce(p_key, 'unknown'), 'sha256'), 'hex');
  v_count int;
begin
  -- limpeza oportunista
  if random() < 0.02 then
    delete from public.rate_limit_events where created_at < now() - interval '1 day';
  end if;

  select count(*) into v_count
  from public.rate_limit_events
  where bucket = p_bucket and key_hash = v_hash and created_at > now() - p_window;

  if v_count >= p_max then
    raise exception 'RATE_LIMIT: muitas tentativas, aguarde alguns minutos.' using errcode = 'P0429';
  end if;

  insert into public.rate_limit_events (bucket, key_hash) values (p_bucket, v_hash);
end $$;

-- ---------------------------------------------------------------------
-- Helpers de pedido
-- ---------------------------------------------------------------------
create or replace function public.hash_token(p_token text)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

create or replace function public.generate_order_number()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- sem 0/O/1/I
  bytes bytea := extensions.gen_random_bytes(5);
  suffix text := '';
  i int;
begin
  for i in 0..4 loop
    suffix := suffix || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return 'GG' || to_char(now() at time zone 'America/Sao_Paulo', 'YYMMDD') || '-' || suffix;
end $$;

-- Busca pedido validando o token (usado pelas funções públicas)
create or replace function public._order_by_token(p_order_number text, p_access_token text)
returns public.orders language plpgsql stable security definer set search_path = public as $$
declare
  v public.orders;
begin
  if p_order_number is null or p_access_token is null or char_length(p_access_token) < 32 then
    raise exception 'PEDIDO_NAO_ENCONTRADO' using errcode = 'P0404';
  end if;
  select * into v from public.orders
  where order_number = upper(trim(p_order_number))
    and access_token_hash = public.hash_token(p_access_token);
  if not found then
    raise exception 'PEDIDO_NAO_ENCONTRADO' using errcode = 'P0404';
  end if;
  return v;
end $$;

-- Aplica uma transição (sem checar quem chama — uso interno)
create or replace function public._apply_transition(
  p_order_id uuid, p_to public.order_status, p_source text, p_note text
) returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v public.orders;
  v_from public.order_status;
begin
  select * into v from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'PEDIDO_NAO_ENCONTRADO' using errcode = 'P0404';
  end if;
  v_from := v.status;
  if not exists (
    select 1 from public.order_status_transitions
    where from_status = v_from and to_status = p_to
  ) then
    raise exception 'TRANSICAO_INVALIDA: % -> %', v_from, p_to using errcode = 'P0409';
  end if;

  update public.orders set
    status = p_to,
    paid_at = case when p_to = 'PAGAMENTO_CONFIRMADO' then now() else paid_at end,
    delivered_at = case when p_to = 'ENTREGUE' then now() else delivered_at end
  where id = p_order_id
  returning * into v;

  insert into public.order_status_history (order_id, from_status, to_status, changed_by, source, note)
  values (p_order_id, v_from, p_to, auth.uid(), p_source, p_note);
  return v;
end $$;

-- =====================================================================
-- FUNÇÕES PÚBLICAS (loja, sem login)
-- =====================================================================

-- Cria pedido. O navegador envia só IDs e quantidades; preços vêm do banco.
-- p_access_token: segredo aleatório gerado no navegador (>= 32 chars).
-- Idempotente: repetir a chamada com a mesma chave devolve o mesmo pedido.
create or replace function public.create_order(
  p_items jsonb,
  p_customer_name text,
  p_game_user text,
  p_platform text,
  p_whatsapp text,
  p_idempotency_key uuid,
  p_access_token text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_existing public.orders;
  v_order public.orders;
  v_item jsonb;
  v_product public.products;
  v_qty int;
  v_subtotal int := 0;
  v_number text;
  v_whatsapp text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_name text := btrim(regexp_replace(coalesce(p_customer_name, ''), '\s+', ' ', 'g'));
  v_game text := nullif(btrim(coalesce(p_game_user, '')), '');
  v_seen uuid[] := '{}';
  v_attempt int := 0;
begin
  if p_idempotency_key is null then
    raise exception 'DADOS_INVALIDOS: chave de idempotência ausente' using errcode = 'P0400';
  end if;
  if p_access_token is null or char_length(p_access_token) < 32 or char_length(p_access_token) > 128 then
    raise exception 'DADOS_INVALIDOS: token inválido' using errcode = 'P0400';
  end if;

  -- Idempotência: mesmo pedido reenviado (duplo clique, rede instável)
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.access_token_hash <> public.hash_token(p_access_token) then
      raise exception 'PEDIDO_DUPLICADO' using errcode = 'P0409';
    end if;
    return jsonb_build_object('order_number', v_existing.order_number, 'total_cents', v_existing.total_cents, 'reused', true);
  end if;

  -- Validações de entrada
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'DADOS_INVALIDOS: nome deve ter entre 2 e 80 caracteres' using errcode = 'P0400';
  end if;
  if v_game is not null and char_length(v_game) > 40 then
    raise exception 'DADOS_INVALIDOS: usuário no jogo muito longo' using errcode = 'P0400';
  end if;
  if p_platform not in ('android', 'ios') then
    raise exception 'DADOS_INVALIDOS: plataforma inválida' using errcode = 'P0400';
  end if;
  if v_whatsapp !~ '^[0-9]{10,13}$' then
    raise exception 'DADOS_INVALIDOS: WhatsApp inválido' using errcode = 'P0400';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 20 then
    raise exception 'DADOS_INVALIDOS: carrinho vazio ou grande demais' using errcode = 'P0400';
  end if;

  -- Rate limit
  perform public.enforce_rate_limit('create_order_ip', public.request_ip(), 10, interval '10 minutes');
  perform public.enforce_rate_limit('create_order_whatsapp', v_whatsapp, 5, interval '10 minutes');

  -- Número único
  loop
    v_number := public.generate_order_number();
    exit when not exists (select 1 from public.orders where order_number = v_number);
    v_attempt := v_attempt + 1;
    if v_attempt > 10 then raise exception 'ERRO_INTERNO: número de pedido'; end if;
  end loop;

  insert into public.orders (
    order_number, access_token_hash, idempotency_key, customer_name, game_user,
    platform, whatsapp, status, subtotal_cents, total_cents
  ) values (
    v_number, public.hash_token(p_access_token), p_idempotency_key, v_name, v_game,
    p_platform, v_whatsapp, 'AGUARDANDO_PAGAMENTO', 1, 1  -- totais corrigidos abaixo
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item ->> 'quantity')::int;
      select * into v_product from public.products
        where id = (v_item ->> 'product_id')::uuid
        for update;
    exception when others then
      raise exception 'DADOS_INVALIDOS: item inválido' using errcode = 'P0400';
    end;

    if v_product.id is null or not v_product.active or v_product.deleted_at is not null then
      raise exception 'PRODUTO_INDISPONIVEL: %', coalesce(v_item ->> 'product_id', '?') using errcode = 'P0410';
    end if;
    if v_product.id = any (v_seen) then
      raise exception 'DADOS_INVALIDOS: produto repetido' using errcode = 'P0400';
    end if;
    v_seen := v_seen || v_product.id;
    if v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'DADOS_INVALIDOS: quantidade inválida' using errcode = 'P0400';
    end if;
    if v_product.stock is not null then
      if v_product.stock < v_qty then
        raise exception 'PRODUTO_INDISPONIVEL: estoque insuficiente para %', v_product.name using errcode = 'P0410';
      end if;
      update public.products set stock = stock - v_qty where id = v_product.id;
    end if;

    insert into public.order_items (order_id, product_id, product_name, unit_price_cents, quantity, line_total_cents)
    values (v_order.id, v_product.id, v_product.name, v_product.price_cents, v_qty, v_product.price_cents * v_qty);
    v_subtotal := v_subtotal + v_product.price_cents * v_qty;
    v_product := null;
  end loop;

  update public.orders set subtotal_cents = v_subtotal, total_cents = v_subtotal
  where id = v_order.id returning * into v_order;

  insert into public.payments (order_id, provider, amount_cents, status)
  values (v_order.id, 'manual', v_subtotal, 'pendente');

  insert into public.order_status_history (order_id, from_status, to_status, source, note)
  values (v_order.id, null, 'AGUARDANDO_PAGAMENTO', 'sistema', 'Pedido criado');

  return jsonb_build_object('order_number', v_order.order_number, 'total_cents', v_order.total_cents, 'reused', false);
end $$;

-- Dados do pedido para o próprio comprador (precisa do token).
create or replace function public.get_order(p_order_number text, p_access_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.orders := public._order_by_token(p_order_number, p_access_token);
begin
  return jsonb_build_object(
    'order_number', v.order_number,
    'customer_name', v.customer_name,
    'game_user', v.game_user,
    'platform', v.platform,
    'whatsapp', v.whatsapp,
    'status', v.status,
    'total_cents', v.total_cents,
    'created_at', v.created_at,
    'paid_at', v.paid_at,
    'delivered_at', v.delivered_at,
    'delivery_notes', case when v.status = 'ENTREGUE' then v.delivery_notes end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name, 'quantity', i.quantity,
        'unit_price_cents', i.unit_price_cents, 'line_total_cents', i.line_total_cents,
        'delivery_instructions', case when v.status in ('PAGAMENTO_CONFIRMADO','EM_PROCESSAMENTO','ENTREGUE')
                                      then p.delivery_instructions end
      ) order by i.created_at)
      from public.order_items i join public.products p on p.id = i.product_id
      where i.order_id = v.id), '[]'::jsonb),
    'proofs', coalesce((
      select jsonb_agg(jsonb_build_object('status', pp.status, 'created_at', pp.created_at, 'review_note', pp.review_note)
                       order by pp.created_at)
      from public.payment_proofs pp where pp.order_id = v.id), '[]'::jsonb)
  );
end $$;

-- Cliente avisa que pagou. NÃO confirma pagamento.
create or replace function public.mark_payment_informed(p_order_number text, p_access_token text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v public.orders := public._order_by_token(p_order_number, p_access_token);
begin
  perform public.enforce_rate_limit('mark_paid', v.id::text, 10, interval '10 minutes');
  if v.status = 'AGUARDANDO_PAGAMENTO' then
    perform public._apply_transition(v.id, 'PAGAMENTO_INFORMADO', 'cliente', 'Cliente informou o pagamento');
    return 'PAGAMENTO_INFORMADO';
  end if;
  return v.status::text; -- já informado/confirmado: não faz nada
end $$;

-- Reserva um caminho para upload do comprovante. O upload em si é feito
-- direto no Storage, e a policy do bucket só aceita caminhos reservados aqui.
create or replace function public.register_payment_proof(
  p_order_number text, p_access_token text, p_mime_type text, p_size_bytes int
) returns text language plpgsql security definer set search_path = public as $$
declare
  v public.orders := public._order_by_token(p_order_number, p_access_token);
  v_ext text;
  v_path text;
begin
  perform public.enforce_rate_limit('proof_upload', v.id::text, 5, interval '30 minutes');
  if v.status not in ('AGUARDANDO_PAGAMENTO', 'PAGAMENTO_INFORMADO', 'EM_ANALISE') then
    raise exception 'STATUS_NAO_PERMITE_COMPROVANTE' using errcode = 'P0409';
  end if;
  if (select count(*) from public.payment_proofs where order_id = v.id) >= 5 then
    raise exception 'LIMITE_DE_COMPROVANTES' using errcode = 'P0429';
  end if;
  v_ext := case p_mime_type
    when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
    when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end;
  if v_ext is null then
    raise exception 'DADOS_INVALIDOS: formato não permitido' using errcode = 'P0400';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 or p_size_bytes > 5242880 then
    raise exception 'DADOS_INVALIDOS: arquivo acima de 5 MB' using errcode = 'P0400';
  end if;

  v_path := v.id::text || '/' || gen_random_uuid()::text || '.' || v_ext;
  insert into public.payment_proofs (order_id, storage_path, mime_type, size_bytes)
  values (v.id, v_path, p_mime_type, p_size_bytes);

  if v.status = 'AGUARDANDO_PAGAMENTO' then
    perform public._apply_transition(v.id, 'PAGAMENTO_INFORMADO', 'cliente', 'Comprovante enviado');
  end if;
  return v_path;
end $$;

-- Usada pela policy do Storage: só deixa subir arquivo em caminho reservado
-- há menos de 15 minutos e ainda não enviado.
create or replace function public.can_upload_proof(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.payment_proofs pp
    where pp.storage_path = p_path
      and pp.created_at > now() - interval '15 minutes'
  );
$$;

-- Consulta pública de status (suporte): exige número + WhatsApp do pedido.
create or replace function public.lookup_order_status(p_order_number text, p_whatsapp text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.orders;
begin
  perform public.enforce_rate_limit('lookup', public.request_ip(), 20, interval '10 minutes');
  select * into v from public.orders
  where order_number = upper(trim(coalesce(p_order_number, '')))
    and whatsapp = regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  if not found then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object('found', true, 'order_number', v.order_number, 'status', v.status,
                            'total_cents', v.total_cents, 'created_at', v.created_at);
end $$;

create or replace function public.create_support_request(
  p_name text, p_whatsapp text, p_topic text, p_message text, p_order_number text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform public.enforce_rate_limit('support', public.request_ip(), 5, interval '30 minutes');
  insert into public.support_requests (name, whatsapp, topic, message, order_number)
  values (btrim(p_name), regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), p_topic, btrim(p_message),
          nullif(upper(btrim(coalesce(p_order_number, ''))), ''))
  returning id into v_id;
  return v_id;
exception when check_violation or not_null_violation then
  raise exception 'DADOS_INVALIDOS: verifique os campos' using errcode = 'P0400';
end $$;

-- =====================================================================
-- FUNÇÕES ADMIN (checam is_admin() no banco)
-- =====================================================================
create or replace function public.admin_transition_order(
  p_order_id uuid, p_to public.order_status, p_note text default null, p_delivery_notes text default null
) returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v public.orders;
begin
  if not public.is_admin() then
    raise exception 'ACESSO_NEGADO' using errcode = '42501';
  end if;

  v := public._apply_transition(p_order_id, p_to, 'admin', p_note);

  if p_to = 'PAGAMENTO_CONFIRMADO' then
    update public.payments
       set status = 'confirmado', confirmed_by = auth.uid(), confirmed_at = now(), amount_cents = v.total_cents
     where order_id = v.id and provider = 'manual' and status = 'pendente';
    if not found then
      insert into public.payments (order_id, provider, amount_cents, status, confirmed_by, confirmed_at)
      values (v.id, 'manual', v.total_cents, 'confirmado', auth.uid(), now());
    end if;
  elsif p_to = 'REEMBOLSADO' then
    update public.payments set status = 'reembolsado' where order_id = v.id and status = 'confirmado';
  elsif p_to = 'ENTREGUE' and p_delivery_notes is not null then
    update public.orders set delivery_notes = left(p_delivery_notes, 2000) where id = v.id returning * into v;
  elsif p_to = 'CANCELADO' then
    -- devolve estoque de produtos com estoque controlado
    update public.products p set stock = p.stock + i.quantity
      from public.order_items i
     where i.order_id = v.id and i.product_id = p.id and p.stock is not null;
  end if;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'order_status', 'orders', v.id,
          jsonb_build_object('to', p_to, 'note', p_note, 'order_number', v.order_number));
  return v;
end $$;

create or replace function public.admin_review_proof(p_proof_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_proof public.payment_proofs;
  v_order public.orders;
begin
  if not public.is_admin() then
    raise exception 'ACESSO_NEGADO' using errcode = '42501';
  end if;
  update public.payment_proofs
     set status = case when p_accept then 'aceito' else 'rejeitado' end,
         review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_proof_id
  returning * into v_proof;
  if not found then
    raise exception 'COMPROVANTE_NAO_ENCONTRADO' using errcode = 'P0404';
  end if;

  select * into v_order from public.orders where id = v_proof.order_id;
  -- Rejeitar devolve o pedido para "aguardando pagamento".
  -- Aceitar NÃO confirma o pagamento: o admin confere no banco e confirma à parte.
  if not p_accept and v_order.status in ('PAGAMENTO_INFORMADO', 'EM_ANALISE') then
    perform public._apply_transition(v_order.id, 'AGUARDANDO_PAGAMENTO', 'admin',
                                     coalesce('Comprovante rejeitado: ' || p_note, 'Comprovante rejeitado'));
  elsif p_accept and v_order.status = 'PAGAMENTO_INFORMADO' then
    perform public._apply_transition(v_order.id, 'EM_ANALISE', 'admin', 'Comprovante aceito para conferência');
  end if;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when p_accept then 'proof_accept' else 'proof_reject' end,
          'payment_proofs', p_proof_id, jsonb_build_object('order_id', v_proof.order_id, 'note', p_note));
end $$;

create or replace function public.admin_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'ACESSO_NEGADO' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.orders),
    'aguardando', (select count(*) from public.orders where status = 'AGUARDANDO_PAGAMENTO'),
    'informados', (select count(*) from public.orders where status in ('PAGAMENTO_INFORMADO', 'EM_ANALISE')),
    'confirmados', (select count(*) from public.orders where status = 'PAGAMENTO_CONFIRMADO'),
    'processando', (select count(*) from public.orders where status = 'EM_PROCESSAMENTO'),
    'entregues', (select count(*) from public.orders where status = 'ENTREGUE'),
    'cancelados', (select count(*) from public.orders where status = 'CANCELADO'),
    'reembolso', (select count(*) from public.orders where status in ('REEMBOLSO_SOLICITADO', 'REEMBOLSADO')),
    'faturamento_cents', (select coalesce(sum(total_cents), 0) from public.orders
                          where status in ('PAGAMENTO_CONFIRMADO', 'EM_PROCESSAMENTO', 'ENTREGUE', 'REEMBOLSO_SOLICITADO'))
  );
end $$;

-- =====================================================================
-- Integração futura com PSP (webhook). Só o service_role (Edge Function)
-- pode chamar. A Edge Function deve validar a ASSINATURA do webhook antes.
-- =====================================================================
create or replace function public.confirm_payment_from_provider(
  p_order_number text, p_provider text, p_txid text, p_amount_cents int, p_raw jsonb
) returns text language plpgsql security definer set search_path = public as $$
declare
  v public.orders;
begin
  if p_txid is null or p_provider is null then
    raise exception 'DADOS_INVALIDOS';
  end if;
  -- Idempotência: mesmo txid já processado
  if exists (select 1 from public.payments where provider_txid = p_txid) then
    return 'JA_PROCESSADO';
  end if;
  select * into v from public.orders where order_number = p_order_number for update;
  if not found then
    raise exception 'PEDIDO_NAO_ENCONTRADO';
  end if;
  if p_amount_cents <> v.total_cents then
    insert into public.payments (order_id, provider, provider_txid, amount_cents, status, raw)
    values (v.id, p_provider, p_txid, p_amount_cents, 'rejeitado', p_raw);
    return 'VALOR_DIVERGENTE';
  end if;
  insert into public.payments (order_id, provider, provider_txid, amount_cents, status, confirmed_at, raw)
  values (v.id, p_provider, p_txid, p_amount_cents, 'confirmado', now(), p_raw);
  if v.status in ('AGUARDANDO_PAGAMENTO', 'PAGAMENTO_INFORMADO', 'EM_ANALISE') then
    perform public._apply_transition(v.id, 'PAGAMENTO_CONFIRMADO', 'webhook', 'Confirmado pelo provedor ' || p_provider);
  end if;
  return 'CONFIRMADO';
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.order_status_transitions enable row level security;
alter table public.payments enable row level security;
alter table public.payment_proofs enable row level security;
alter table public.support_requests enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.store_settings enable row level security;
alter table public.rate_limit_events enable row level security;

-- profiles: cada um lê o próprio; admin lê todos. Ninguém altera "role" pela API.
create policy profiles_select_self on public.profiles for select
  using (id = auth.uid() or public.is_admin());

-- catálogo: público vê só ativos; admin vê e edita tudo.
create policy categories_public_read on public.categories for select
  using (active or public.is_admin());
create policy categories_admin_write on public.categories for all
  using (public.is_admin()) with check (public.is_admin());

create policy products_public_read on public.products for select
  using ((active and deleted_at is null) or public.is_admin());
create policy products_admin_insert on public.products for insert
  with check (public.is_admin());
create policy products_admin_update on public.products for update
  using (public.is_admin()) with check (public.is_admin());
-- sem policy de DELETE: exclusão é lógica (deleted_at)

-- transições: leitura pública (só regras)
create policy transitions_read on public.order_status_transitions for select using (true);

-- pedidos e afins: só admin lê pela API; clientes usam get_order() com token.
create policy orders_admin_read on public.orders for select using (public.is_admin());
create policy order_items_admin_read on public.order_items for select using (public.is_admin());
create policy order_history_admin_read on public.order_status_history for select using (public.is_admin());
create policy payments_admin_read on public.payments for select using (public.is_admin());
create policy payment_proofs_admin_read on public.payment_proofs for select using (public.is_admin());
create policy support_admin_read on public.support_requests for select using (public.is_admin());
create policy support_admin_update on public.support_requests for update
  using (public.is_admin()) with check (public.is_admin());
create policy audit_admin_read on public.admin_audit_logs for select using (public.is_admin());

create policy settings_public_read on public.store_settings for select
  using (is_public or public.is_admin());
create policy settings_admin_write on public.store_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- rate_limit_events: nenhuma policy (inacessível pela API)

-- =====================================================================
-- Permissões de execução de funções
-- (o Supabase concede EXECUTE a anon/authenticated por padrão)
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.create_order(jsonb, text, text, text, text, uuid, text) to anon, authenticated;
grant execute on function public.get_order(text, text) to anon, authenticated;
grant execute on function public.mark_payment_informed(text, text) to anon, authenticated;
grant execute on function public.register_payment_proof(text, text, text, int) to anon, authenticated;
grant execute on function public.can_upload_proof(text) to anon, authenticated;
grant execute on function public.lookup_order_status(text, text) to anon, authenticated;
grant execute on function public.create_support_request(text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_transition_order(uuid, public.order_status, text, text) to authenticated;
grant execute on function public.admin_review_proof(uuid, boolean, text) to authenticated;
grant execute on function public.admin_dashboard() to authenticated;
-- confirm_payment_from_provider: apenas service_role (já tem acesso total)

-- Funções criadas depois desta migration não ficam públicas por padrão
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Tabelas internas não precisam de acesso via API
revoke all on public.rate_limit_events from anon, authenticated;

-- Defesa em profundidade: além do RLS, tabelas sensíveis não aceitam
-- escrita direta pela API. Toda alteração passa pelas funções acima.
revoke insert, update, delete, truncate on
  public.orders, public.order_items, public.order_status_history,
  public.order_status_transitions, public.payments, public.payment_proofs,
  public.admin_audit_logs, public.profiles
from anon, authenticated;
revoke insert, delete, truncate on public.support_requests from anon, authenticated;
revoke insert, update, delete, truncate on
  public.products, public.categories, public.store_settings, public.support_requests
from anon;

-- =====================================================================
-- Storage: bucket PRIVADO para comprovantes
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Upload: só em caminho reservado por register_payment_proof()
create policy proofs_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'payment-proofs' and public.can_upload_proof(name));
-- Leitura: só admin (via URL assinada gerada no painel)
create policy proofs_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());
-- Sem UPDATE/DELETE para ninguém via API (comprovante não pode ser trocado)
