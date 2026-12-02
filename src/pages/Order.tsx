import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { useStore } from '../context/StoreContext';
import { formatBRL, formatDateTime } from '../lib/format';
import { getOrderToken } from '../lib/orderAccess';
import { STATUS_HELP } from '../lib/orderStatus';
import { buildPixPayload, pixTxid } from '../lib/pix';
import { friendlyError, supabase } from '../lib/supabase';
import type { PublicOrder } from '../lib/types';
import { buildPaymentMessage } from '../lib/whatsapp';
import { WhatsappButtons } from '../components/WhatsappButtons';
import { Alert, CopyButton, PageTitle, Spinner, StatusBadge } from '../components/ui';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_BYTES = 5 * 1024 * 1024;

function PixBox({ order }: { order: PublicOrder }) {
  const { settings } = useStore();
  const [qr, setQr] = useState<string | null>(null);

  const payload = useMemo(() => {
    try {
      return buildPixPayload({
        key: settings.pix_key,
        merchantName: settings.pix_merchant_name,
        merchantCity: settings.pix_merchant_city,
        amountCents: order.total_cents,
        txid: pixTxid(order.order_number),
      });
    } catch {
      return null; // nome/cidade do recebedor ainda não configurados
    }
  }, [settings, order.total_cents, order.order_number]);

  useEffect(() => {
    if (!payload) return setQr(null);
    QRCode.toDataURL(payload, { margin: 1, width: 260, color: { dark: '#0b0614', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [payload]);

  return (
    <section className="card space-y-4 p-5" aria-labelledby="pix-title">
      <h2 id="pix-title" className="heading text-xl text-white">
        Pagamento via PIX
      </h2>
      <div className="rounded-xl border border-neon/30 bg-ink/60 p-4 text-center">
        <p className="text-sm text-zinc-400">Valor exato</p>
        <p className="text-4xl font-bold text-neon-soft">{formatBRL(order.total_cents)}</p>
        <p className="mt-1 text-xs text-zinc-500">Pedido {order.order_number}</p>
      </div>

      <div className="grid place-items-center">
        {qr ? (
          <img src={qr} alt="QR Code PIX" className="size-56 rounded-xl bg-white p-2" />
        ) : (
          <div className="grid size-56 place-items-center rounded-xl border border-dashed border-neon/40 p-4 text-center text-xs text-zinc-500">
            QR Code disponível quando o nome e a cidade do recebedor forem configurados no painel.
          </div>
        )}
      </div>

      {payload && (
        <div>
          <p className="label">PIX copia e cola</p>
          <p className="break-all rounded-xl border border-neon/30 bg-ink/60 p-3 font-mono text-xs text-zinc-300">{payload}</p>
          <CopyButton text={payload} label="Copiar código PIX" className="btn-primary mt-2 w-full" />
        </div>
      )}

      <div>
        <p className="label">Chave PIX</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <code className="flex-1 rounded-xl border border-neon/30 bg-ink/60 px-4 py-3 text-lg tracking-wider text-white">
            {settings.pix_key || '—'}
          </code>
          {settings.pix_key && <CopyButton text={settings.pix_key} label="Copiar chave" />}
        </div>
      </div>

      <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
        <li>Abra o app do seu banco e escolha PIX.</li>
        <li>Use o código copia e cola, o QR Code ou a chave acima.</li>
        <li>
          Pague exatamente <strong>{formatBRL(order.total_cents)}</strong>. Se puder, coloque <strong>{order.order_number}</strong> na mensagem.
        </li>
        <li>Volte aqui e toque em “JÁ REALIZEI O PAGAMENTO”.</li>
      </ol>
    </section>
  );
}

export default function Order() {
  const { number = '' } = useParams();
  const token = useMemo(() => getOrderToken(number), [number]);
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [informed, setInformed] = useState(false);

  const load = useCallback(async () => {
    if (!token) {
      setError('Link de acesso ao pedido não encontrado neste aparelho. Use o link completo do pedido ou fale com o suporte.');
      return;
    }
    const { data, error: err } = await supabase.rpc('get_order', { p_order_number: number, p_access_token: token });
    if (err) setError(friendlyError(err));
    else {
      setOrder(data as PublicOrder);
      setError(null);
    }
  }, [number, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Remove o token da barra de endereço depois de salvo (evita vazar em print/compartilhamento)
  useEffect(() => {
    if (window.location.hash.includes('t=')) history.replaceState(null, '', window.location.pathname);
  }, []);

  async function markPaid() {
    if (!token) return;
    setBusy(true);
    const { error: err } = await supabase.rpc('mark_payment_informed', { p_order_number: number, p_access_token: token });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setInformed(true);
    await load();
    document.getElementById('enviar-comprovante')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setUploadMsg(null);
    if (!ALLOWED.includes(file.type)) return setUploadMsg({ kind: 'error', text: 'Envie uma imagem (JPG, PNG, WEBP) ou PDF.' });
    if (file.size > MAX_BYTES) return setUploadMsg({ kind: 'error', text: 'Arquivo acima de 5 MB.' });
    setBusy(true);
    const { data: path, error: err } = await supabase.rpc('register_payment_proof', {
      p_order_number: number,
      p_access_token: token,
      p_mime_type: file.type,
      p_size_bytes: file.size,
    });
    if (err) {
      setBusy(false);
      return setUploadMsg({ kind: 'error', text: friendlyError(err) });
    }
    const { error: upErr } = await supabase.storage
      .from('payment-proofs')
      .upload(path as string, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (upErr) return setUploadMsg({ kind: 'error', text: 'Falha no envio do arquivo. Tente de novo ou mande pelo WhatsApp.' });
    setUploadMsg({ kind: 'success', text: 'Comprovante enviado para conferência. Isso não confirma o pagamento automaticamente.' });
    await load();
  }

  if (error && !order)
    return (
      <div className="mx-auto max-w-lg space-y-4 py-10">
        <Alert kind="error">{error}</Alert>
        <Link to="/suporte" className="btn-ghost w-full">
          Ir para o suporte
        </Link>
      </div>
    );
  if (!order) return <Spinner label="Carregando pedido…" />;

  const waitingPayment = order.status === 'AGUARDANDO_PAGAMENTO';
  const paymentStage = ['AGUARDANDO_PAGAMENTO', 'PAGAMENTO_INFORMADO', 'EM_ANALISE'].includes(order.status);
  const showWhatsapp = informed || order.status !== 'AGUARDANDO_PAGAMENTO';
  const message = buildPaymentMessage({
    orderNumber: order.order_number,
    name: order.customer_name,
    gameUser: order.game_user,
    platform: order.platform,
    items: order.items.map((i) => ({ name: i.product_name, quantity: i.quantity })),
    totalCents: order.total_cents,
  });

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="animate-fade-up">
        <PageTitle sub={`Criado em ${formatDateTime(order.created_at)}`}>Pedido {order.order_number}</PageTitle>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={order.status} />
          <button type="button" onClick={() => void load()} className="text-sm text-neon-soft hover:underline">
            Atualizar status
          </button>
        </div>
        <p className="mt-3 text-sm text-zinc-300">{STATUS_HELP[order.status]}</p>
        <p className="mt-2 text-xs text-zinc-500">
          Guarde este link: ele é o seu acesso ao pedido neste aparelho.
        </p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <section className="card p-5">
        <h2 className="heading mb-3 text-lg text-white">Resumo</h2>
        <ul className="space-y-2 text-sm">
          {order.items.map((i, idx) => (
            <li key={idx} className="flex justify-between gap-3 text-zinc-300">
              <span>
                {i.quantity}× {i.product_name}
              </span>
              <span className="shrink-0">{formatBRL(i.line_total_cents)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between border-t border-neon/20 pt-3 text-lg font-bold">
          <span>Total</span>
          <span className="text-neon-soft">{formatBRL(order.total_cents)}</span>
        </div>
      </section>

      {paymentStage && <PixBox order={order} />}

      {waitingPayment && !informed && (
        <button type="button" disabled={busy} onClick={markPaid} className="btn-primary w-full py-4 text-xl">
          Já realizei o pagamento
        </button>
      )}

      {paymentStage && showWhatsapp && (
        <section id="enviar-comprovante" className="card animate-fade-up space-y-4 p-5">
          <h2 className="heading text-xl text-white">Envie seu comprovante</h2>
          <p className="text-sm text-zinc-300">
            Escolha um atendente. O WhatsApp vai abrir com a mensagem do pedido pronta. <strong>Toque em enviar</strong> e
            mande a foto do comprovante na conversa.
          </p>
          <WhatsappButtons message={message} />

          <div className="border-t border-neon/20 pt-4">
            <p className="label">Ou envie o comprovante por aqui (opcional, privado)</p>
            <label className="btn-ghost w-full cursor-pointer">
              {busy ? 'Enviando…' : 'Escolher arquivo'}
              <input type="file" accept={ALLOWED.join(',')} onChange={onFile} disabled={busy} className="sr-only" />
            </label>
            <p className="mt-1 text-xs text-zinc-500">JPG, PNG, WEBP ou PDF, até 5 MB. Só a equipe da loja tem acesso.</p>
            {uploadMsg && (
              <div className="mt-3">
                <Alert kind={uploadMsg.kind}>{uploadMsg.text}</Alert>
              </div>
            )}
            {order.proofs.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-zinc-400">
                {order.proofs.map((p, i) => (
                  <li key={i}>
                    Comprovante {i + 1}: {p.status} · {formatDateTime(p.created_at)}
                    {p.status === 'rejeitado' && p.review_note ? ` — ${p.review_note}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Alert kind="info">O pagamento só é aprovado depois que a equipe confere o valor no extrato.</Alert>
        </section>
      )}

      {order.status === 'ENTREGUE' && order.delivery_notes && (
        <section className="card space-y-2 p-5">
          <h2 className="heading text-lg text-white">Informações da entrega</h2>
          <p className="whitespace-pre-line text-sm text-zinc-300">{order.delivery_notes}</p>
        </section>
      )}

      {['PAGAMENTO_CONFIRMADO', 'EM_PROCESSAMENTO', 'ENTREGUE'].includes(order.status) &&
        order.items.some((i) => i.delivery_instructions) && (
          <section className="card space-y-2 p-5">
            <h2 className="heading text-lg text-white">Como funciona a entrega</h2>
            {order.items
              .filter((i) => i.delivery_instructions)
              .map((i, idx) => (
                <p key={idx} className="text-sm text-zinc-300">
                  <strong className="text-neon-soft">{i.product_name}:</strong> {i.delivery_instructions}
                </p>
              ))}
          </section>
        )}

      <Link to="/suporte" className="btn-ghost w-full">
        Precisa de ajuda? Suporte 24h
      </Link>
    </div>
  );
}
