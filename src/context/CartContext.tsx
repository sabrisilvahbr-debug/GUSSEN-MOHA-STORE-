import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { addToCart, priceCart, sanitizeCart, setQuantity } from '../lib/cartMath';
import type { CartLine } from '../lib/types';
import { useStore } from './StoreContext';

const KEY = 'gg_cart_v1';

function load(): CartLine[] {
  try {
    return sanitizeCart(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return [];
  }
}

type CartState = ReturnType<typeof priceCart> & {
  lines: CartLine[];
  add: (productId: string, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

const Ctx = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { products, loading } = useStore();
  const [lines, setLines] = useState<CartLine[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(lines));
    } catch {
      /* sem armazenamento: carrinho só na sessão */
    }
  }, [lines]);

  const priced = useMemo(() => priceCart(lines, products), [lines, products]);

  // Remove do carrinho itens que deixaram de existir/estar ativos
  useEffect(() => {
    if (!loading && products.length && priced.unavailable.length) {
      setLines((ls) => ls.filter((l) => !priced.unavailable.includes(l.productId)));
    }
  }, [loading, products.length, priced.unavailable]);

  const value: CartState = {
    ...priced,
    lines,
    add: (id, qty = 1) => setLines((ls) => addToCart(ls, id, qty)),
    setQty: (id, qty) => setLines((ls) => setQuantity(ls, id, qty)),
    remove: (id) => setLines((ls) => ls.filter((l) => l.productId !== id)),
    clear: () => setLines([]),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart fora do CartProvider');
  return v;
}
