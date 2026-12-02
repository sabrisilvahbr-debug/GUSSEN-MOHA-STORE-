/**
 * O comprador não tem login. Cada pedido tem um token secreto gerado aqui
 * (o banco guarda só o hash). O token fica no localStorage e no fragmento
 * da URL (#t=...), que não é enviado a servidores.
 */
const KEY = 'gg_orders_v1';

export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function readAll(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function saveOrderToken(orderNumber: string, token: string) {
  try {
    const all = readAll();
    all[orderNumber] = token;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* modo privado: segue só com o link */
  }
}

export function getOrderToken(orderNumber: string): string | null {
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('t');
  if (fromHash && /^[0-9a-f]{64}$/.test(fromHash)) {
    saveOrderToken(orderNumber, fromHash);
    return fromHash;
  }
  return readAll()[orderNumber] ?? null;
}

export function listSavedOrders(): string[] {
  return Object.keys(readAll()).reverse();
}

export function orderUrl(orderNumber: string, token: string): string {
  return `/pedido/${encodeURIComponent(orderNumber)}#t=${token}`;
}
