-- Testes do banco. Rodam contra um Postgres com a migration + seed aplicadas
-- (ver scripts/test-db.sh). Cada bloco falha com exceção se algo der errado.
\set ON_ERROR_STOP 1

-- Usuários de teste
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@teste'),
  ('00000000-0000-0000-0000-0000000000c1', 'cliente@teste');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';

create or replace function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ESPERAVA ERRO (%) mas executou: %', p_like, p_sql;
exception when others then
  if sqlerrm like 'ESPERAVA ERRO%' then raise; end if;
  if sqlerrm not like p_like then
    raise exception 'Erro diferente do esperado. Esperado: %, recebido: %', p_like, sqlerrm;
  end if;
end $$;
grant execute on function pg_temp.expect_error(text, text) to anon, authenticated;

-- ---------------------------------------------------------------- anon
set role anon;

do $$ begin
  assert (select count(*) from public.products) = 8, '1. anon deve ver 8 produtos ativos';
  assert (select count(*) from public.orders) = 0, '2. anon não pode ver pedidos';
  assert (select count(*) from public.store_settings where key = 'pix_key') = 1, '3. chave pix pública';
  raise notice 'OK 1-3: leitura pública do catálogo, pedidos ocultos';
end $$;

-- criação de pedido com preço vindo do banco
do $$
declare r jsonb; p1 uuid; p2 uuid;
begin
  select id into p1 from public.products where slug = 'sensibilidade-android';  -- 10,50
  select id into p2 from public.products where slug = 'aula-coaching-1h';       -- 30,50
  r := public.create_order(
    jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 2, 'price', 1),
                      jsonb_build_object('product_id', p2, 'quantity', 1)),
    'Cliente Teste', 'Jogador123', 'android', '(32) 99999-0001',
    '11111111-1111-1111-1111-111111111111', repeat('a', 40));
  assert (r ->> 'total_cents')::int = 2*1050 + 3050, '4. total deve ser 51,50 (preço do banco, ignora "price" enviado)';
  assert (r ->> 'order_number') ~ '^GG[0-9]{6}-[A-Z2-9]{5}$', '5. formato do número do pedido';
  perform set_config('t.order', r ->> 'order_number', false);
  raise notice 'OK 4-5: pedido % total %', r ->> 'order_number', r ->> 'total_cents';
end $$;

-- idempotência
do $$
declare r jsonb; p1 uuid;
begin
  select id into p1 from public.products where slug = 'sensibilidade-android';
  r := public.create_order(jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 2)),
    'Cliente Teste', null, 'android', '32999990001', '11111111-1111-1111-1111-111111111111', repeat('a', 40));
  assert r ->> 'order_number' = current_setting('t.order'), '6. mesma chave devolve mesmo pedido';
  assert (r ->> 'reused')::boolean, '6b. marcado como reutilizado';
  perform pg_temp.expect_error(format($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', 1)),
    'X Y', null, 'android', '32999990001', '11111111-1111-1111-1111-111111111111', repeat('b', 40))$q$, p1), '%PEDIDO_DUPLICADO%');
  raise notice 'OK 6-7: idempotência e proteção contra duplicidade';
end $$;

-- validações de entrada
do $$
declare p1 uuid;
begin
  select id into p1 from public.products where slug = 'sensibilidade-android';
  perform pg_temp.expect_error(format($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', 0)),
    'Nome', null, 'android', '32999990002', gen_random_uuid(), repeat('c', 40))$q$, p1), '%quantidade inválida%');
  perform pg_temp.expect_error(format($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', -3)),
    'Nome', null, 'android', '32999990002', gen_random_uuid(), repeat('c', 40))$q$, p1), '%quantidade inválida%');
  perform pg_temp.expect_error(format($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', 1)),
    'Nome', null, 'windows', '32999990002', gen_random_uuid(), repeat('c', 40))$q$, p1), '%plataforma inválida%');
  perform pg_temp.expect_error($q$select public.create_order('[]'::jsonb,
    'Nome', null, 'ios', '32999990002', gen_random_uuid(), repeat('c', 40))$q$, '%carrinho vazio%');
  perform pg_temp.expect_error($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', gen_random_uuid(), 'quantity', 1)),
    'Nome', null, 'ios', '32999990002', gen_random_uuid(), repeat('c', 40))$q$, '%PRODUTO_INDISPONIVEL%');
  raise notice 'OK 8-12: validações (qtd 0/negativa, plataforma, carrinho vazio, produto inexistente)';
end $$;

-- acesso ao pedido
do $$
declare r jsonb;
begin
  perform pg_temp.expect_error(format($q$select public.get_order(%L, %L)$q$, current_setting('t.order'), repeat('z', 40)), '%PEDIDO_NAO_ENCONTRADO%');
  r := public.get_order(current_setting('t.order'), repeat('a', 40));
  assert jsonb_array_length(r -> 'items') = 2, '14. itens do pedido';
  assert r ->> 'status' = 'AGUARDANDO_PAGAMENTO', '14b. status inicial';
  assert (r -> 'items' -> 0 ->> 'delivery_instructions') is null, '14c. instruções de entrega ocultas antes do pagamento';
  raise notice 'OK 13-14: token obrigatório; instruções ocultas antes da confirmação';
end $$;

-- anon não altera pedido nem preço diretamente
do $$
begin
  perform pg_temp.expect_error($q$update public.orders set status = 'ENTREGUE'$q$, '%permission denied%');
  perform pg_temp.expect_error($q$update public.products set price_cents = 1$q$, '%permission denied%');
  perform pg_temp.expect_error($q$select public.admin_transition_order(gen_random_uuid(), 'ENTREGUE')$q$, '%permission denied%');
  perform pg_temp.expect_error($q$select public.confirm_payment_from_provider('x','y','z',1,'{}')$q$, '%permission denied%');
  perform pg_temp.expect_error($q$select * from public.rate_limit_events$q$, '%permission denied%');
  raise notice 'OK 15-19: anon sem update direto, sem funções admin/webhook, sem rate_limit_events';
end $$;

-- comprovante: caminho reservado + policy do storage
do $$
declare v_path text; st text;
begin
  perform pg_temp.expect_error(format($q$select public.register_payment_proof(%L, %L, 'image/gif', 100)$q$,
    current_setting('t.order'), repeat('a', 40)), '%formato não permitido%');
  perform pg_temp.expect_error(format($q$select public.register_payment_proof(%L, %L, 'image/png', 6000000)$q$,
    current_setting('t.order'), repeat('a', 40)), '%5 MB%');
  v_path := public.register_payment_proof(current_setting('t.order'), repeat('a', 40), 'image/png', 12345);
  insert into storage.objects (bucket_id, name) values ('payment-proofs', v_path);
  perform pg_temp.expect_error($q$insert into storage.objects (bucket_id, name) values ('payment-proofs', 'qualquer/coisa.png')$q$, '%row-level security%');
  perform set_config('t.proof_path', v_path, false);
  st := public.get_order(current_setting('t.order'), repeat('a', 40)) ->> 'status';
  assert st = 'PAGAMENTO_INFORMADO', '23. enviar comprovante marca PAGAMENTO_INFORMADO (não confirma)';
  assert public.mark_payment_informed(current_setting('t.order'), repeat('a', 40)) = 'PAGAMENTO_INFORMADO', '24. clicar "já paguei" não confirma';
  assert (select count(*) from storage.objects) = 0, '25. anon não lê comprovantes';
  raise notice 'OK 20-25: upload só em caminho reservado, formato/tamanho validados, cliente não confirma pagamento';
end $$;

-- consulta pública de status exige WhatsApp
do $$
begin
  assert (public.lookup_order_status(current_setting('t.order'), '00000000000') ->> 'found')::boolean = false, '26. WhatsApp errado';
  assert public.lookup_order_status(current_setting('t.order'), '(32) 99999-0001') ->> 'status' = 'PAGAMENTO_INFORMADO', '27. consulta ok';
  raise notice 'OK 26-27: consulta de pedido pelo suporte';
end $$;

-- rate limit por WhatsApp (5 por 10 min; o pedido do teste 4 já contou 1)
do $$
declare p1 uuid; i int;
begin
  select id into p1 from public.products where slug = 'thumbnail-video';
  for i in 1..4 loop
    perform public.create_order(jsonb_build_array(jsonb_build_object('product_id', p1, 'quantity', 1)),
      'Spam', null, 'ios', '32999990001', gen_random_uuid(), repeat('s', 40));
  end loop;
  perform pg_temp.expect_error(format($q$select public.create_order(jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', 1)),
    'Spam', null, 'ios', '32999990001', gen_random_uuid(), repeat('s', 40))$q$, p1), '%RATE_LIMIT%');
  raise notice 'OK 28: rate limit por WhatsApp';
end $$;

reset role;

-- ---------------------------------------------------------- cliente logado (não admin)
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false) \gset
do $$
begin
  assert not public.is_admin(), '29. cliente não é admin';
  assert (select count(*) from public.orders) = 0, '30. usuário comum não vê pedidos';
  perform pg_temp.expect_error($q$select public.admin_dashboard()$q$, '%ACESSO_NEGADO%');
  perform pg_temp.expect_error($q$select public.admin_transition_order((select gen_random_uuid()), 'ENTREGUE')$q$, '%ACESSO_NEGADO%');
  perform pg_temp.expect_error($q$update public.profiles set role = 'admin'$q$, '%permission denied%');
  raise notice 'OK 29-33: usuário comum não acessa admin nem se promove';
exception when assert_failure then raise;
end $$;
reset role;

-- ---------------------------------------------------------- admin
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false) \gset
do $$
declare v_id uuid; v_proof uuid; d jsonb; r jsonb;
begin
  assert public.is_admin(), '34. admin reconhecido pelo banco';
  select id into v_id from public.orders where order_number = current_setting('t.order');
  assert v_id is not null, '35. admin vê pedidos';
  assert (select count(*) from storage.objects where bucket_id = 'payment-proofs') = 1, '36. admin vê comprovante';

  select id into v_proof from public.payment_proofs where order_id = v_id;
  perform public.admin_review_proof(v_proof, true, 'valor confere');
  assert (select status from public.orders where id = v_id) = 'EM_ANALISE', '37. aceitar comprovante -> EM_ANALISE (sem confirmar)';

  perform pg_temp.expect_error(format($q$select public.admin_transition_order(%L, 'ENTREGUE')$q$, v_id), '%TRANSICAO_INVALIDA%');

  perform public.admin_transition_order(v_id, 'PAGAMENTO_CONFIRMADO', 'Conferido no extrato');
  assert (select status from public.payments where order_id = v_id and provider = 'manual') = 'confirmado', '39. pagamento confirmado';
  assert (select paid_at is not null from public.orders where id = v_id), '39b. paid_at';

  perform pg_temp.expect_error(format($q$select public.admin_transition_order(%L, 'AGUARDANDO_PAGAMENTO')$q$, v_id), '%TRANSICAO_INVALIDA%');

  perform public.admin_transition_order(v_id, 'EM_PROCESSAMENTO');
  perform public.admin_transition_order(v_id, 'ENTREGUE', null, 'Arquivo enviado pelo WhatsApp');
  assert (select count(*) from public.order_status_history where order_id = v_id) = 6, '41. histórico completo';
  assert not exists (select 1 from public.order_status_history where order_id = v_id and from_status is null and source <> 'sistema'), '41b. from_status preenchido';

  d := public.admin_dashboard();
  assert (d ->> 'entregues')::int = 1 and (d ->> 'faturamento_cents')::int = 5150, '42. dashboard';

  update public.products set price_cents = 1190 where slug = 'thumbnail-video';
  assert exists (select 1 from public.admin_audit_logs where entity = 'products' and action = 'update'
                 and actor_id = '00000000-0000-0000-0000-0000000000a1'), '43. alteração de preço auditada';
  perform pg_temp.expect_error($q$update public.products set price_cents = -5 where slug = 'thumbnail-video'$q$, '%check constraint%');
  update public.products set deleted_at = now() where slug = 'overlay-live';
  raise notice 'OK 34-45: fluxo admin completo, transições inválidas barradas, auditoria';
end $$;
reset role;

-- produto excluído logicamente some da loja
select set_config('request.jwt.claim.sub', '', false) \gset
set role anon;
do $$ begin
  assert (select count(*) from public.products) = 7, '46. produto excluído some da loja';
  raise notice 'OK 46: exclusão lógica';
end $$;
reset role;

-- webhook futuro (service_role): idempotência e valor
set role service_role;
do $$
declare v_num text; v_id uuid; p1 uuid;
begin
  select o.order_number, o.id into v_num, v_id from public.orders o where o.status = 'AGUARDANDO_PAGAMENTO' limit 1;
  assert public.confirm_payment_from_provider(v_num, 'psp', 'tx-1', 1, '{}') = 'VALOR_DIVERGENTE', '47. valor divergente';
  assert (select status from public.orders where id = v_id) = 'AGUARDANDO_PAGAMENTO', '47b. não confirma com valor errado';
  assert public.confirm_payment_from_provider(v_num, 'psp', 'tx-2', (select total_cents from public.orders where id = v_id), '{}') = 'CONFIRMADO', '48';
  assert public.confirm_payment_from_provider(v_num, 'psp', 'tx-2', (select total_cents from public.orders where id = v_id), '{}') = 'JA_PROCESSADO', '49. idempotente';
  raise notice 'OK 47-49: confirmação via provedor valida valor e idempotência';
end $$;
reset role;

\echo 'TODOS OS TESTES DO BANCO PASSARAM'
