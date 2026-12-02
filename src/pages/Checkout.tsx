import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { formatBRL, normalizeWhatsapp } from '../lib/format';
import { generateToken, orderUrl, saveOrderToken } from '../lib/orderAccess';
import { friendlyError, supabase } from '../lib/supabase';
import type { Platform } from '../lib/types';
import { Alert, PageTitle, Spinner } from '../components/ui';

export default function Checkout() {
  const { loading, reload } = useStore();
  const { priced, totalCents, clear } = useCart();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [gameUser, setGameUser] = useState('');
  const [platform, setPlatform] = useState<Platform | ''>('');
  const [whatsapp, setWhatsapp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Mesma chave/token em reenvios: o servidor devolve o mesmo pedido (sem duplicar).
  const attempt = useRef<{ key: string; token: string } | null>(null);

  if (loading) return <Spinner />;
  if (priced.length === 0 && !submitting) return <Navigate to="/carrinho" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const wa = normalizeWhatsapp(whatsapp);
    if (name.trim().length < 2) return setError('Informe seu nome.');
    if (!platform) return setError('Escolha a plataforma.');
    if (!wa) return setError('Informe um WhatsApp válido com DDD.');

    attempt.current ??= { key: crypto.randomUUID(), token: generateToken() };
    setSubmitting(true);
    const { data, error: err } = await supabase.rpc('create_order', {
      p_items: priced.map((l) => ({ product_id: l.product.id, quantity: l.quantity })),
      p_customer_name: name.trim(),
      p_game_user: gameUser.trim() || null,
      p_platform: platform,
      p_whatsapp: wa,
      p_idempotency_key: attempt.current.key,
      p_access_token: attempt.current.token,
    });
    if (err) {
      setSubmitting(false);
      setError(friendlyError(err));
      if (err.message.includes('PRODUTO_INDISPONIVEL')) void reload();
      return;
    }
    const orderNumber = (data as { order_number: string }).order_number;
    saveOrderToken(orderNumber, attempt.current.token);
    clear();
    navigate(orderUrl(orderNumber, attempt.current.token), { replace: true });
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-[1fr_320px]">
      <form onSubmit={submit} onChange={() => error && setError(null)} className="card space-y-5 p-5 sm:p-6" noValidate>
        <PageTitle sub="Preencha seus dados para gerar o pedido.">Checkout</PageTitle>

        <div>
          <label htmlFor="name" className="label">
            Nome do comprador *
          </label>
          <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required />
        </div>

        <div>
          <label htmlFor="game" className="label">
            Usuário ou ID no Free Fire <span className="text-zinc-500">(se o produto precisar)</span>
          </label>
          <input id="game" className="input" value={gameUser} onChange={(e) => setGameUser(e.target.value)} maxLength={40} />
        </div>

        <fieldset>
          <legend className="label">Plataforma *</legend>
          <div className="grid grid-cols-2 gap-3">
            {(['android', 'ios'] as const).map((p) => (
              <label
                key={p}
                className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border text-base font-semibold transition ${
                  platform === p
                    ? 'border-neon-soft bg-neon/35 text-white shadow-[0_0_18px_-4px_rgb(168_85_247/0.9)]'
                    : 'border-neon/30 text-zinc-300 hover:border-neon/60'
                }`}
              >
                <input type="radio" name="platform" value={p} checked={platform === p} onChange={() => setPlatform(p)} className="sr-only" />
                {platform === p && <span aria-hidden="true">✓</span>}
                {p === 'android' ? 'Android' : 'iOS'}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="wa" className="label">
            WhatsApp para contato *
          </label>
          <input
            id="wa"
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(00) 00000-0000"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            maxLength={20}
            required
          />
        </div>

        {error && <Alert kind="error">{error}</Alert>}

        <button type="submit" disabled={submitting} className="btn-primary w-full">
          {submitting ? 'Gerando pedido…' : `Gerar pedido · ${formatBRL(totalCents)}`}
        </button>
        <p className="text-center text-xs text-zinc-500">
          Seus dados são usados só para identificar o pedido e falar com você sobre a entrega.
        </p>
      </form>

      <aside className="card h-fit space-y-3 p-5">
        <h2 className="heading text-lg text-white">Seu pedido</h2>
        <ul className="space-y-2 text-sm">
          {priced.map((l) => (
            <li key={l.product.id} className="flex justify-between gap-3 text-zinc-300">
              <span>
                {l.quantity}× {l.product.name}
              </span>
              <span className="shrink-0">{formatBRL(l.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-neon/20 pt-3 text-lg font-bold">
          <span>Total</span>
          <span className="text-neon-soft">{formatBRL(totalCents)}</span>
        </div>
        <Link to="/carrinho" className="block text-center text-sm text-neon-soft hover:underline">
          Editar carrinho
        </Link>
      </aside>
    </div>
  );
}
