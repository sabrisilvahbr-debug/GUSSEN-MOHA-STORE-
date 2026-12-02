/**
 * Geração do "PIX copia e cola" (BR Code estático, padrão EMV do Banco Central).
 * Funciona sem provedor: o valor e o identificador do pedido vão no código,
 * mas a confirmação do pagamento continua manual (o banco não avisa a loja).
 */

function field(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  if (value.length > 99) throw new Error(`Campo PIX ${id} muito longo`);
  return `${id}${len}${value}`;
}

/** CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF), exigido pelo BR Code. */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Remove acentos e caracteres fora do padrão, em maiúsculas. */
export function sanitizePixText(text: string, max: number): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max);
}

/** Identificador da transação: só letras e números, até 25 caracteres. */
export function pixTxid(orderNumber: string): string {
  const t = orderNumber.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 25);
  return t || '***';
}

export interface PixParams {
  key: string;
  merchantName: string;
  merchantCity: string;
  amountCents: number;
  txid: string;
}

export function buildPixPayload({ key, merchantName, merchantCity, amountCents, txid }: PixParams): string {
  const name = sanitizePixText(merchantName, 25);
  const city = sanitizePixText(merchantCity, 15);
  if (!key.trim()) throw new Error('Chave PIX não configurada');
  if (!name || !city) throw new Error('Nome e cidade do recebedor são obrigatórios');
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new Error('Valor inválido');

  const gui = field('00', 'br.gov.bcb.pix') + field('01', key.trim());
  const payload =
    field('00', '01') +
    field('26', gui) +
    field('52', '0000') +
    field('53', '986') +
    field('54', (amountCents / 100).toFixed(2)) +
    field('58', 'BR') +
    field('59', name) +
    field('60', city) +
    field('62', field('05', txid)) +
    '6304';
  return payload + crc16(payload);
}
