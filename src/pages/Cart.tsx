import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { formatBRL } from '../lib/format';
import { ProductImage } from '../components/ProductCard';
import { PageTitle, QtyStepper, Spinner } from '../components/ui';

export default function Cart() {
  const { loading } = useStore();
  const { priced, totalCents, itemCount, setQty, remove } = useCart();

  if (loading) return <Spinner />;

  if (priced.length === 0) {
    return (
      <div className="py-16 text-center">
        <PageTitle>Seu carrinho está vazio</PageTitle>
        <Link to="/" className="btn-primary">
          Ver produtos
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <PageTitle sub={`${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`}>Carrinho</PageTitle>
        <ul className="space-y-3">
          {priced.map(({ product, quantity, lineTotalCents }) => (
            <li key={product.id} className="card flex gap-3 p-3 sm:p-4">
              <ProductImage product={product} className="size-20 shrink-0 rounded-xl sm:size-24" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="heading text-base leading-tight text-white sm:text-lg">{product.name}</h3>
                  <button
                    type="button"
                    onClick={() => remove(product.id)}
                    className="shrink-0 text-sm text-zinc-400 underline-offset-2 hover:text-rose-300 hover:underline"
                  >
                    Remover
                  </button>
                </div>
                <p className="text-sm text-zinc-400">{formatBRL(product.price_cents)} cada</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <QtyStepper value={quantity} onChange={(v) => setQty(product.id, v)} max={product.stock ?? undefined} />
                  <span className="text-lg font-bold text-neon-soft">{formatBRL(lineTotalCents)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <aside className="card h-fit space-y-4 p-5 lg:sticky lg:top-24">
        <h2 className="heading text-xl text-white">Resumo</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between text-zinc-300">
            <dt>Subtotal</dt>
            <dd>{formatBRL(totalCents)}</dd>
          </div>
          <div className="flex justify-between border-t border-neon/20 pt-2 text-lg font-bold text-white">
            <dt>Total</dt>
            <dd className="text-neon-soft">{formatBRL(totalCents)}</dd>
          </div>
        </dl>
        <p className="text-xs text-zinc-500">O valor final é confirmado pelo servidor ao criar o pedido.</p>
        <Link to="/checkout" className="btn-primary w-full">
          Finalizar compra
        </Link>
        <Link to="/" className="btn-ghost w-full">
          Continuar comprando
        </Link>
      </aside>
    </div>
  );
}
