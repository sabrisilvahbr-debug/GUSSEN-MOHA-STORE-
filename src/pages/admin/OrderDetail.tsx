import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatBRL, formatDateTime, formatPhone } from '../../lib/format';
import { STATUS_LABEL, TRANSITIONS } from '../../lib/orderStatus';
import { friendlyError, supabase } from '../../lib/supabase';
import type { OrderStatus } from '../../lib/types';
import { whatsappLink } from '../../lib/whatsapp';
import { Alert, Spinner, StatusBadge } from '../../components/ui';

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  game_user: string | null;
  platform: string;
  whatsapp: string;
  status: OrderStatus;
  total_cents: number;
  delivery_notes: string | null;
  created_at: string;
  paid_at: string | null;
  delivered_at: string | null;
}
interface Item {
  id: string;
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}
interface Proof {
  id: string;
  storage_path: string;
  mime_type: string;
  status: string;
  review_note: string | null;
  created_at: string;
}
interface History {
  id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  source: string;
  note: string | null;
  created_at: string;
}
interface Payment {
  id: string;
  provider: string;
  amount_cents: number;
  status: string;
  confirmed_at: string | null;
}

const DANGER: OrderStatus[] = ['CANCELADO', 'REEMBOLSADO', 'AGUARDANDO_PAGAMENTO'];

export default function OrderDetail() {
  const { id = '' } = useParams();
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [proofs, setProofs] = useState<(Proof & { url?: string })[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [note, setNote] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [o, i, p, h, pay] = await Promise.all([
      supabase.from('orders').select('*').eq('id', id).single(),
      supabase.from('order_items').select('*').eq('order_id', id).order('created_at'),
      supabase.from('payment_proofs').select('*').eq('order_id', id).order('created_at'),
      supabase.from('order_status_history').select('*').eq('order_id', id).order('created_at'),
      supabase.from('payments').select('*').eq('order_id', id).order('created_at'),
    ]);
    if (o.error) return setMsg({ kind: 'error', text: friendlyError(o.error) });
    setOrder(o.data as OrderRow);
    setItems((i.data as Item[]) ?? []);
    setHistory((h.data as History[]) ?? []);
    setPayments((pay.data as Payment[]) ?? []);
    const rows = (p.data as Proof[]) ?? [];
    // URLs assinadas e temporárias (bucket privado)
    const withUrls = await Promise.all(
      rows.map(async (r) => {
        const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(r.storage_path, 300);
        return { ...r, url: data?.signedUrl };
      }),
    );
    setProofs(withUrls);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function transition(to: OrderStatus) {
    if (!order) return;
    const needsConfirm =
      to === 'PAGAMENTO_CONFIRMADO'
        ? `Confirmar que ${formatBRL(order.total_cents)} entrou na conta para o pedido ${order.order_number}?`
        : DANGER.includes(to)
          ? `Mudar o pedido para "${STATUS_LABEL[to]}"?`
          : null;
    if (needsConfirm && !window.confirm(needsConfirm)) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('admin_transition_order', {
      p_order_id: order.id,
      p_to: to,
      p_note: note.trim() || null,
      p_delivery_notes: to === 'ENTREGUE' ? deliveryNotes.trim() || null : null,
    });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    setNote('');
    setMsg({ kind: 'success', text: `Status alterado para ${STATUS_LABEL[to]}.` });
    void load();
  }

  async function review(proofId: string, accept: boolean) {
    const reason = accept ? note.trim() || null : window.prompt('Motivo da rejeição (o cliente verá):') || null;
    if (!accept && reason === null) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_review_proof', { p_proof_id: proofId, p_accept: accept, p_note: reason });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    void load();
  }

  if (!order) return msg ? <Alert kind="error">{msg.text}</Alert> : <Spinner />;
  const next = TRANSITIONS[order.status];

  return (
    <div className="space-y-5">
      <Link to="/admin/pedidos" className="text-sm text-neon-soft hover:underline">
        ← Pedidos
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="heading font-mono text-2xl text-white">{order.order_number}</h1>
        <StatusBadge status={order.status} />
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-2 p-5 text-sm">
          <h2 className="heading text-lg text-white">Comprador</h2>
          <p>
            <span className="text-zinc-400">Nome:</span> {order.customer_name}
          </p>
          <p>
            <span className="text-zinc-400">Usuário no jogo:</span> {order.game_user || '—'}
          </p>
          <p>
            <span className="text-zinc-400">Plataforma:</span> {order.platform === 'ios' ? 'iOS' : 'Android'}
          </p>
          <p>
            <span className="text-zinc-400">WhatsApp:</span>{' '}
            <a
              className="text-emerald-300 hover:underline"
              href={whatsappLink(order.whatsapp.length <= 11 ? `55${order.whatsapp}` : order.whatsapp, `Olá ${order.customer_name}! Sobre o pedido ${order.order_number}:`)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {formatPhone(order.whatsapp)}
            </a>
          </p>
          <p>
            <span className="text-zinc-400">Criado:</span> {formatDateTime(order.created_at)}
          </p>
          {order.paid_at && (
            <p>
              <span className="text-zinc-400">Pago:</span> {formatDateTime(order.paid_at)}
            </p>
          )}
          {order.delivered_at && (
            <p>
              <span className="text-zinc-400">Entregue:</span> {formatDateTime(order.delivered_at)}
            </p>
          )}
        </section>

        <section className="card p-5 text-sm">
          <h2 className="heading mb-2 text-lg text-white">Produtos</h2>
          <ul className="space-y-1">
            {items.map((i) => (
              <li key={i.id} className="flex justify-between gap-3">
                <span>
                  {i.quantity}× {i.product_name} <span className="text-zinc-500">({formatBRL(i.unit_price_cents)})</span>
                </span>
                <span>{formatBRL(i.line_total_cents)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between border-t border-neon/20 pt-2 text-base font-bold">
            <span>Total</span>
            <span className="text-neon-soft">{formatBRL(order.total_cents)}</span>
          </div>
          <h3 className="mt-4 mb-1 font-semibold text-zinc-300">Pagamentos</h3>
          <ul className="space-y-1 text-xs text-zinc-400">
            {payments.map((p) => (
              <li key={p.id}>
                {p.provider} · {formatBRL(p.amount_cents)} · {p.status}
                {p.confirmed_at && ` · ${formatDateTime(p.confirmed_at)}`}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card space-y-3 p-5">
        <h2 className="heading text-lg text-white">Comprovantes</h2>
        {proofs.length === 0 ? (
          <p className="text-sm text-zinc-400">Nenhum comprovante enviado pelo site (o cliente pode ter enviado pelo WhatsApp).</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {proofs.map((p) => (
              <li key={p.id} className="rounded-xl border border-neon/25 p-3 text-sm">
                {p.url && p.mime_type.startsWith('image/') ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    <img src={p.url} alt="Comprovante" className="mb-2 max-h-64 w-full rounded-lg object-contain" />
                  </a>
                ) : p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-neon-soft underline">
                    Abrir PDF
                  </a>
                ) : (
                  <p className="text-zinc-500">Arquivo ainda não carregado.</p>
                )}
                <p className="text-zinc-400">
                  {p.status} · {formatDateTime(p.created_at)}
                  {p.review_note && ` · ${p.review_note}`}
                </p>
                {p.status === 'enviado' && (
                  <div className="mt-2 flex gap-2">
                    <button className="btn-ghost !min-h-9 flex-1 !text-sm" disabled={busy} onClick={() => review(p.id, true)}>
                      Aceitar p/ conferência
                    </button>
                    <button className="btn-ghost !min-h-9 flex-1 !border-rose-400/60 !text-sm !text-rose-300" disabled={busy} onClick={() => review(p.id, false)}>
                      Rejeitar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-zinc-500">Aceitar o comprovante não confirma o pagamento. Confira o extrato e use “Pagamento confirmado”.</p>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="heading text-lg text-white">Atualizar status</h2>
        <textarea className="input min-h-20 py-3" placeholder="Observação interna (opcional, fica no histórico)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        {next.includes('ENTREGUE') && (
          <textarea
            className="input min-h-20 py-3"
            placeholder="Registro da entrega (o cliente verá na página do pedido)"
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            maxLength={2000}
          />
        )}
        {next.length === 0 ? (
          <p className="text-sm text-zinc-400">Status final, sem próximas etapas.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {next.map((s) => (
              <button
                key={s}
                disabled={busy}
                onClick={() => transition(s)}
                className={DANGER.includes(s) ? 'btn-ghost !border-rose-400/60 !text-rose-300' : 'btn-primary'}
              >
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card p-5">
        <h2 className="heading mb-3 text-lg text-white">Histórico</h2>
        <ol className="space-y-2 text-sm">
          {history.map((h) => (
            <li key={h.id} className="border-l-2 border-neon/40 pl-3">
              <p className="text-white">
                {h.from_status ? `${STATUS_LABEL[h.from_status]} → ` : ''}
                {STATUS_LABEL[h.to_status]} <span className="text-xs text-zinc-500">({h.source})</span>
              </p>
              <p className="text-xs text-zinc-400">
                {formatDateTime(h.created_at)}
                {h.note && ` · ${h.note}`}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
