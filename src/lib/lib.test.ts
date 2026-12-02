import { describe, expect, it } from 'vitest';
import { buildPixPayload, crc16, pixTxid, sanitizePixText } from './pix';
import { addToCart, priceCart, sanitizeCart, setQuantity, MAX_QTY } from './cartMath';
import { buildPaymentMessage, whatsappLink } from './whatsapp';
import { canTransition, TRANSITIONS } from './orderStatus';
import { formatBRL, normalizeWhatsapp } from './format';
import type { Product } from './types';
import { readFileSync } from 'node:fs';

const P = (over: Partial<Product>): Product => ({
  id: '00000000-0000-0000-0000-000000000001',
  slug: 'x',
  name: 'Produto',
  description: '',
  price_cents: 1050,
  image_url: null,
  category_id: null,
  compatibility: '',
  delivery_instructions: '',
  stock: null,
  active: true,
  deleted_at: null,
  sort_order: 0,
  ...over,
});
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';

describe('PIX', () => {
  it('CRC16-CCITT bate com o vetor de referência', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('gera payload válido com valor, txid e CRC correto', () => {
    const payload = buildPixPayload({
      key: '70419842659',
      merchantName: 'Gussen & Gal Store',
      merchantCity: 'São Paulo',
      amountCents: 5150,
      txid: pixTxid('GG261202-ABCDE'),
    });
    expect(payload.startsWith('000201')).toBe(true);
    expect(payload).toContain('0014br.gov.bcb.pix0111' + '70419842659');
    expect(payload).toContain('540551.50');
    expect(payload).toContain('5916GUSSEN GAL STORE'); // nome sem "&", 16 caracteres
    expect(payload).toContain('6009SAO PAULO');
    expect(payload).toContain('0513GG261202ABCDE');
    const body = payload.slice(0, -4);
    expect(payload.slice(-4)).toBe(crc16(body));
    expect(body.endsWith('6304')).toBe(true);
  });

  it('recusa valor inválido e cidade vazia', () => {
    const base = { key: 'k', merchantName: 'A', merchantCity: 'B', txid: 'X' };
    expect(() => buildPixPayload({ ...base, amountCents: 0 })).toThrow();
    expect(() => buildPixPayload({ ...base, amountCents: -1 })).toThrow();
    expect(() => buildPixPayload({ ...base, merchantCity: '', amountCents: 100 })).toThrow();
  });

  it('remove acentos e limita tamanho', () => {
    expect(sanitizePixText('Ação & Côco', 25)).toBe('ACAO COCO');
    expect(sanitizePixText('a'.repeat(40), 15)).toHaveLength(15);
  });
});

describe('Carrinho', () => {
  it('adiciona, soma quantidade e respeita o máximo', () => {
    let c = addToCart([], A);
    c = addToCart(c, A, 2);
    expect(c).toEqual([{ productId: A, quantity: 3 }]);
    c = setQuantity(c, A, 999);
    expect(c[0].quantity).toBe(MAX_QTY);
  });

  it('quantidade zero ou negativa remove o item', () => {
    const c = addToCart([], A);
    expect(setQuantity(c, A, 0)).toEqual([]);
    expect(setQuantity(c, A, -5)).toEqual([]);
  });

  it('ignora dados adulterados no localStorage', () => {
    const raw = [
      { productId: A, quantity: 2, price_cents: 1 },
      { productId: A, quantity: 5 },
      { productId: 'nao-e-uuid', quantity: 1 },
      { productId: B, quantity: -3 },
      { productId: B, quantity: 1.5 },
      'lixo',
    ];
    expect(sanitizeCart(raw)).toEqual([{ productId: A, quantity: 2 }]);
    expect(sanitizeCart('x')).toEqual([]);
  });

  it('calcula subtotal com preço do catálogo e separa indisponíveis', () => {
    const products = [P({ id: A, price_cents: 1050 }), P({ id: B, price_cents: 3050, active: false })];
    const r = priceCart(
      [
        { productId: A, quantity: 2 },
        { productId: B, quantity: 1 },
      ],
      products,
    );
    expect(r.totalCents).toBe(2100);
    expect(r.itemCount).toBe(2);
    expect(r.unavailable).toEqual([B]);
  });

  it('limita pela quantidade em estoque', () => {
    const r = priceCart([{ productId: A, quantity: 5 }], [P({ id: A, stock: 2 })]);
    expect(r.priced[0].quantity).toBe(2);
  });
});

describe('WhatsApp', () => {
  it('monta a mensagem com todos os dados do pedido', () => {
    const msg = buildPaymentMessage({
      orderNumber: 'GG261202-ABCDE',
      name: 'Maria',
      gameUser: 'Mari123',
      platform: 'ios',
      items: [
        { name: 'Logo de Guilda', quantity: 1 },
        { name: 'Thumbnail', quantity: 2 },
      ],
      totalCents: 3190,
    });
    expect(msg).toContain('Meu pedido: GG261202-ABCDE');
    expect(msg).toContain('Plataforma: iOS');
    expect(msg).toContain('• 2x Thumbnail');
    expect(msg).toContain('Valor total: R$ 31,90');
    expect(msg).toContain('estou enviando meu comprovante');
  });

  it('gera links wa.me para os dois atendentes', () => {
    expect(whatsappLink('5532999369944', 'Olá & tchau')).toBe('https://wa.me/5532999369944?text=Ol%C3%A1%20%26%20tchau');
    expect(whatsappLink('+55 37 99991-4777', 'x')).toBe('https://wa.me/5537999914777?text=x');
  });
});

describe('Status do pedido', () => {
  it('bloqueia transições inválidas', () => {
    expect(canTransition('AGUARDANDO_PAGAMENTO', 'ENTREGUE')).toBe(false);
    expect(canTransition('ENTREGUE', 'AGUARDANDO_PAGAMENTO')).toBe(false);
    expect(canTransition('CANCELADO', 'PAGAMENTO_CONFIRMADO')).toBe(false);
    expect(canTransition('PAGAMENTO_INFORMADO', 'PAGAMENTO_CONFIRMADO')).toBe(true);
  });

  it('espelha exatamente as transições da migration SQL', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/20261202000000_init.sql', import.meta.url), 'utf8');
    const block = sql.slice(sql.indexOf('insert into public.order_status_transitions'));
    const pairs = [...block.slice(0, block.indexOf(';')).matchAll(/\('(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}>${m[2]}`);
    const ts = Object.entries(TRANSITIONS).flatMap(([f, tos]) => tos.map((t) => `${f}>${t}`));
    expect(new Set(ts)).toEqual(new Set(pairs));
  });
});

describe('Formatação', () => {
  it('formata reais e valida WhatsApp', () => {
    expect(formatBRL(1050)).toBe('R$ 10,50');
    expect(normalizeWhatsapp('(32) 99936-9944')).toBe('32999369944');
    expect(normalizeWhatsapp('123')).toBeNull();
  });
});

import { parsePrice, slugify } from '../pages/admin/Products';
describe('Admin: preço e slug', () => {
  it('converte preço digitado em centavos', () => {
    expect(parsePrice('10,50')).toBe(1050);
    expect(parsePrice('R$ 1.234,56')).toBe(123456);
    expect(parsePrice('11.90')).toBe(1190);
    expect(parsePrice('0')).toBeNull();
    expect(parsePrice('-5')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
  it('gera slug sem acento', () => {
    expect(slugify('Aula de Coaching (1 hora)')).toBe('aula-de-coaching-1-hora');
    expect(slugify('Configuração Pró')).toBe('configuracao-pro');
  });
});
