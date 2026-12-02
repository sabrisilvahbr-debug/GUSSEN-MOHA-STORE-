import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { formatBRL } from '../lib/format';
import type { Product } from '../lib/types';
import { Logo } from '../components/Logo';
import { ProductCard, ProductImage } from '../components/ProductCard';
import { Spinner } from '../components/ui';

function ProductModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { add } = useCart();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pm-title"
        className="card animate-fade-up max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-b-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <ProductImage product={product} className="aspect-video w-full" />
        <div className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <h2 id="pm-title" className="heading text-2xl text-white">
              {product.name}
            </h2>
            <button type="button" onClick={onClose} className="text-2xl text-zinc-400 hover:text-white" aria-label="Fechar">
              ×
            </button>
          </div>
          <p className="text-zinc-300">{product.description}</p>
          {product.compatibility && (
            <div>
              <h3 className="text-sm font-semibold text-neon-soft">Compatibilidade</h3>
              <p className="text-sm text-zinc-300">{product.compatibility}</p>
            </div>
          )}
          {product.delivery_instructions && (
            <div>
              <h3 className="text-sm font-semibold text-neon-soft">Como é a entrega</h3>
              <p className="text-sm text-zinc-300">{product.delivery_instructions}</p>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 pt-2">
            <span className="text-3xl font-bold text-neon-soft">{formatBRL(product.price_cents)}</span>
            <button
              type="button"
              className="btn-primary"
              disabled={product.stock === 0}
              onClick={() => {
                add(product.id);
                onClose();
              }}
            >
              Adicionar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { products, categories, loading } = useStore();
  const { itemCount, totalCents } = useCart();
  const [cat, setCat] = useState<string>('todos');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Product | null>(null);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return products.filter(
      (p) =>
        (cat === 'todos' || categories.find((c) => c.id === p.category_id)?.slug === cat) &&
        (!term || p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term)),
    );
  }, [products, categories, cat, q]);

  const chip = (active: boolean) =>
    `shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
      active ? 'border-neon bg-neon/25 text-white shadow-[0_0_14px_-2px_rgb(168_85_247/0.7)]' : 'border-neon/30 text-zinc-300 hover:border-neon/60'
    }`;

  return (
    <div>
      <section className="animate-fade-up py-8 text-center sm:py-12">
        <Logo size="lg" />
        <p className="mx-auto mt-4 max-w-xl text-zinc-300">
          Produtos digitais para Free Fire com pagamento via PIX e atendimento pelo WhatsApp.
        </p>
      </section>

      <div className="sticky top-16 z-20 -mx-4 mb-6 space-y-3 bg-ink/85 px-4 py-3 backdrop-blur-md">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar produto…"
          className="input"
          aria-label="Buscar produto"
        />
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Categorias">
          <button type="button" role="tab" aria-selected={cat === 'todos'} className={chip(cat === 'todos')} onClick={() => setCat('todos')}>
            Todos
          </button>
          {categories.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.slug} className={chip(cat === c.slug)} onClick={() => setCat(c.slug)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Spinner label="Carregando produtos…" />
      ) : filtered.length === 0 ? (
        <p className="py-16 text-center text-zinc-400">Nenhum produto encontrado.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} onOpen={() => setOpen(p)} />
          ))}
        </div>
      )}

      {itemCount > 0 && (
        <Link
          to="/carrinho"
          className="btn-primary fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 mr-20 sm:hidden"
        >
          Ver carrinho · {formatBRL(totalCents)}
        </Link>
      )}

      {open && <ProductModal product={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
