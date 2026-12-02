const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 1050 -> "R$ 10,50" */
export function formatBRL(cents: number): string {
  return brl.format(cents / 100).replace(/ /g, ' ');
}

/** 1050 -> "10,50" (sem símbolo) */
export function formatAmount(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function onlyDigits(s: string): string {
  return s.replace(/\D/g, '');
}

/** Aceita número com ou sem DDI 55 e devolve só dígitos com 10 a 13 caracteres, ou null. */
export function normalizeWhatsapp(input: string): string | null {
  const d = onlyDigits(input);
  return /^\d{10,13}$/.test(d) ? d : null;
}

export function formatPhone(digits: string): string {
  const d = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return digits;
}
