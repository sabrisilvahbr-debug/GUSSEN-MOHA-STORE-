import { useState } from 'react';
import { useCart } from '../context/CartContext';
import { formatBRL } from '../lib/format';
import type { Product } from '../lib/types';

export function ProductImage({ product, className = '' }: { product: Product; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (product.image_url && !broken) {
    return (
      <img
        src={product.image_url}
        alt={product.name}
        loading="lazy"
        onError={() => setBroken(true)}
        className={`object-cover ${className}`}
      />
    );
  }
  const initials = product.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <div
      className={`grid place-items-center bg-gradient-to-br from-violet-deep/60 via-plum to-ink ${className}`}
      aria-hidden="true"
    >
      <span className="heading text-4xl text-neon-soft/80 drop-shadow-[0_0_10px_rgb(168_85_247/0.8)]">{initials}</span>
    </div>
  );
}

export function ProductCard({ product, onOpen }: { product: Product; onOpen: () => void }) {
  const { add, lines } = useCart();
  const [added, setAdded] = useState(false);
  const inCart = lines.find((l) => l.productId === product.id)?.quantity ?? 0;
  const soldOut = product.stock === 0;

  return (
    <article className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-neon/70">
      <button type="button" onClick={onOpen} className="relative block text-left" aria-label={`Ver detalhes de ${product.name}`}>
        <ProductImage product={product} className="aspect-[4/3] w-full" />
        {inCart > 0 && (
          <span className="absolute top-2 right-2 rounded-full bg-neon px-2.5 py-0.5 text-xs font-bold text-white">
            {inCart} no carrinho
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <h3 className="heading text-base leading-tight text-white sm:text-lg">{product.name}</h3>
        <p className="line-clamp-2 hidden text-sm text-zinc-400 min-[400px]:block">{product.description}</p>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <span className="text-xl font-bold text-neon-soft sm:text-2xl">{formatBRL(product.price_cents)}</span>
        </div>
        <button
          type="button"
          disabled={soldOut}
          onClick={() => {
            add(product.id);
            setAdded(true);
            setTimeout(() => setAdded(false), 1200);
          }}
          className="btn-primary w-full !px-3 !text-base sm:!text-lg"
        >
          {soldOut ? 'Esgotado' : added ? '✓ Adicionado' : 'Adicionar'}
        </button>
      </div>
    </article>
  );
}
