import type { CartLine, Product } from './types';

export const MAX_QTY = 20;
export const MAX_LINES = 20;

/** Limpa dados vindos do localStorage (podem ter sido editados à mão). */
export function sanitizeCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CartLine[] = [];
  for (const l of raw) {
    if (!l || typeof l !== 'object') continue;
    const productId = (l as { productId?: unknown }).productId;
    const quantity = Number((l as { quantity?: unknown }).quantity);
    if (typeof productId !== 'string' || !/^[0-9a-f-]{36}$/i.test(productId)) continue;
    if (!Number.isInteger(quantity) || quantity < 1) continue;
    if (seen.has(productId)) continue;
    seen.add(productId);
    out.push({ productId, quantity: Math.min(quantity, MAX_QTY) });
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

export function setQuantity(lines: CartLine[], productId: string, quantity: number): CartLine[] {
  const q = Math.floor(quantity);
  if (!Number.isFinite(q) || q < 1) return lines.filter((l) => l.productId !== productId);
  const clamped = Math.min(q, MAX_QTY);
  if (!lines.some((l) => l.productId === productId)) {
    if (lines.length >= MAX_LINES) return lines;
    return [...lines, { productId, quantity: clamped }];
  }
  return lines.map((l) => (l.productId === productId ? { ...l, quantity: clamped } : l));
}

export function addToCart(lines: CartLine[], productId: string, qty = 1): CartLine[] {
  const current = lines.find((l) => l.productId === productId)?.quantity ?? 0;
  return setQuantity(lines, productId, current + qty);
}

export interface PricedLine {
  product: Product;
  quantity: number;
  lineTotalCents: number;
}

/**
 * Junta o carrinho com os produtos atuais. Itens indisponíveis ficam de fora
 * e são devolvidos em `unavailable`. Os valores aqui são só para exibição:
 * o total definitivo é calculado no banco (create_order).
 */
export function priceCart(lines: CartLine[], products: Product[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const priced: PricedLine[] = [];
  const unavailable: string[] = [];
  for (const l of lines) {
    const p = byId.get(l.productId);
    if (!p || !p.active || p.deleted_at) {
      unavailable.push(l.productId);
      continue;
    }
    const quantity = p.stock != null ? Math.min(l.quantity, p.stock) : l.quantity;
    if (quantity < 1) {
      unavailable.push(l.productId);
      continue;
    }
    priced.push({ product: p, quantity, lineTotalCents: p.price_cents * quantity });
  }
  const totalCents = priced.reduce((s, l) => s + l.lineTotalCents, 0);
  const itemCount = priced.reduce((s, l) => s + l.quantity, 0);
  return { priced, unavailable, totalCents, itemCount };
}
