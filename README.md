# GUSSEN & GAL STORE

Loja de produtos digitais com pagamento PIX (confirmação manual), atendimento pelo WhatsApp e painel administrativo.

**Stack:** React 19 + TypeScript + Vite + Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage) · deploy na Vercel.

---

## Como colocar no ar

### 1. Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. No **SQL Editor**, rode, nesta ordem:
   - `supabase/migrations/20261202000000_init.sql` (tabelas, RLS, funções, bucket de comprovantes)
   - `supabase/seed.sql` (configurações da loja + produtos de exemplo)
   
   Ou, com a Supabase CLI: `supabase link` e depois `supabase db push`.
3. **Crie o administrador.** Em *Authentication → Users → Add user*, crie o usuário com e-mail e senha. Depois, no SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'SEU-EMAIL@exemplo.com');
   ```
4. Em *Authentication → Providers → Email*, **desative “Allow new users to sign up”**. Só o admin precisa de conta.
5. Em *Project Settings → API*, copie a **Project URL** e a **anon public key**.

### 2. Vercel

1. Importe este repositório na Vercel (o framework Vite é detectado pelo `vercel.json`).
2. Em *Settings → Environment Variables*, adicione:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
3. Faça o deploy. O painel fica em `/admin`.

> A `service_role key` **nunca** vai para a Vercel nem para o frontend.

### 3. Configurar no painel (`/admin/configuracoes`)

- **Cidade do recebedor:** sem ela, o QR Code e o “PIX copia e cola” ficam ocultos e só a chave aparece.
- **Chave PIX:** está configurada com a chave informada (formato de CPF). Recomendo trocar por uma **chave aleatória** ou CNPJ, para não expor o CPF publicamente.
- Números e nomes dos dois atendentes de WhatsApp.

### Rodar localmente

```bash
cp .env.example .env.local   # preencha com os dados do Supabase
npm install
npm run dev
```

---

## Como funciona

### Fluxo do pedido
1. O cliente monta o carrinho. O navegador guarda **só o ID e a quantidade** de cada produto.
2. No checkout, a função `create_order` busca os **preços no banco**, valida tudo, gera o número (`GG261202-ABCDE`) e grava o pedido **antes** do pagamento.
3. Na tela do pedido aparecem o valor exato, a chave PIX com botão de copiar, o QR Code e o copia e cola (com o número do pedido no campo de identificação).
4. **“JÁ REALIZEI O PAGAMENTO”** muda o status para `PAGAMENTO_INFORMADO`. **Isso não confirma o pagamento.**
5. Aparecem os dois botões de WhatsApp com a mensagem do pedido pronta. O cliente escolhe o atendente, **toca em enviar** e manda o comprovante. Opcionalmente, ele envia o arquivo pelo site, para um bucket privado.
6. O admin confere o extrato e clica em **Pagamento confirmado**. Depois registra a entrega.

### Status e transições
`AGUARDANDO_PAGAMENTO → PAGAMENTO_INFORMADO → EM_ANALISE → PAGAMENTO_CONFIRMADO → EM_PROCESSAMENTO → ENTREGUE`, além de `CANCELADO`, `REEMBOLSO_SOLICITADO` e `REEMBOLSADO`. As transições permitidas ficam na tabela `order_status_transitions`. Qualquer outra transição é recusada pelo banco.

### Acesso do comprador sem login
Cada pedido tem um token secreto de 256 bits gerado no navegador. O banco guarda só o hash SHA-256. O link do pedido é `/pedido/NUMERO#t=TOKEN`. O fragmento `#` não é enviado a servidores e some da barra de endereço após o carregamento. Sem o token não dá para ver o pedido. A consulta pública do suporte exige número + WhatsApp e mostra só o status.

### Segurança
- **RLS** em todas as tabelas. Pedidos, pagamentos, comprovantes e auditoria só podem ser lidos por admin.
- **Sem escrita direta** nas tabelas de pedidos: tudo passa por funções `SECURITY DEFINER` que validam permissão (`is_admin()` no banco, nunca só no frontend) e transição.
- **Preços** sempre recalculados no servidor, com checagem de valores negativos, zero, quantidade máxima e produto inativo.
- **Idempotência**: duplo clique ou rede instável não duplica pedido.
- **Rate limiting** no banco: criação de pedido (por IP e por WhatsApp), consulta, upload de comprovante e chamados.
- **Comprovantes**: bucket privado, só JPG/PNG/WEBP/PDF até 5 MB, upload apenas em caminho reservado pelo servidor, sem sobrescrita, leitura só por admin com URL assinada de 5 minutos.
- **Auditoria** automática de toda alteração em produtos, categorias e configurações, e de toda ação em pedidos e comprovantes.
- React escapa todo conteúdo (sem `dangerouslySetInnerHTML`). Cabeçalhos de segurança na Vercel.

### Integração futura com provedor PIX (webhook)
A função `confirm_payment_from_provider` já existe (só o `service_role` pode chamá-la). Ela valida o valor e é idempotente pelo `txid`. Para ativar, crie uma Edge Function que:
1. valide a **assinatura** do webhook com o segredo do provedor (em `supabase secrets`);
2. chame a função com número do pedido, txid, valor e payload.

Isso **não está implementado** porque depende do provedor escolhido e das credenciais.

---

## Testes

```bash
npm test                  # lógica: PIX/CRC16, carrinho, WhatsApp, status, preços (16 testes)
npm run typecheck
./scripts/test-db.sh      # banco: RLS, funções, transições, rate limit, storage (precisa de PostgreSQL local)
```

O teste do banco roda a migration real num Postgres descartável, com uma simulação mínima do Supabase (roles `anon`/`authenticated`/`service_role`, `auth.uid()` e `storage.objects`).

## Estrutura

```
src/
  lib/          lógica pura (pix, carrinho, whatsapp, status, formatação) + cliente Supabase
  context/      catálogo/configurações e carrinho
  components/   layout, cards, botões de WhatsApp, UI
  pages/        loja, carrinho, checkout, pedido, suporte
  pages/admin/  login, dashboard, pedidos, detalhe do pedido, produtos, configurações
supabase/
  migrations/   schema completo
  seed.sql      dados iniciais
  tests/        testes SQL
```

## Catálogo

Os produtos do `seed.sql` são **exemplos** (configurações de sensibilidade, coaching, design) e podem ser editados, desativados ou excluídos pelo painel. A loja não deve vender cheats, painéis de mira, “HS”, proxies ou qualquer coisa que altere o jogo, burle o anti-cheat ou viole os termos da Garena.
