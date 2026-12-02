import { formatAmount } from './format';
import type { Platform } from './types';

export interface WhatsappOrderInfo {
  orderNumber: string;
  name: string;
  gameUser: string | null;
  platform: Platform;
  items: { name: string; quantity: number }[];
  totalCents: number;
}

const platformLabel: Record<Platform, string> = { android: 'Android', ios: 'iOS' };

export function buildPaymentMessage(o: WhatsappOrderInfo): string {
  const produtos = o.items.map((i) => `• ${i.quantity}x ${i.name}`).join('\n');
  return [
    'Olá! Sou cliente da GUSSEN & GAL STORE.',
    '',
    `Meu pedido: ${o.orderNumber}`,
    '',
    `Nome: ${o.name}`,
    '',
    `Usuário no jogo: ${o.gameUser || 'não informado'}`,
    '',
    `Plataforma: ${platformLabel[o.platform]}`,
    '',
    'Produtos comprados:',
    produtos,
    '',
    `Valor total: R$ ${formatAmount(o.totalCents)}`,
    '',
    'Já realizei o pagamento via PIX e estou enviando meu comprovante para conferência.',
    '',
    'Aguardo a confirmação e a entrega do meu pedido.',
  ].join('\n');
}

export function buildSupportMessage(topic?: string, orderNumber?: string): string {
  const lines = ['Olá! Preciso de ajuda com a GUSSEN & GAL STORE.'];
  if (orderNumber) lines.push(`Pedido: ${orderNumber}`);
  if (topic) lines.push(`Assunto: ${topic}`);
  return lines.join('\n');
}

/** Link wa.me com mensagem pré-preenchida. O cliente ainda precisa tocar em "enviar". */
export function whatsappLink(numberDigits: string, message: string): string {
  const n = numberDigits.replace(/\D/g, '');
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
}
