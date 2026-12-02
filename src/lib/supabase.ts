import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

// Só a chave pública (anon). Segurança real fica no RLS e nas funções do banco.
export const supabase = createClient(url || 'https://nao-configurado.supabase.co', anonKey || 'nao-configurado', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Converte erros do banco em mensagens amigáveis. */
export function friendlyError(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? String(err);
  if (msg.includes('RATE_LIMIT')) return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  if (msg.includes('PRODUTO_INDISPONIVEL')) return 'Um dos produtos ficou indisponível. Revise seu carrinho.';
  if (msg.includes('PEDIDO_NAO_ENCONTRADO')) return 'Pedido não encontrado. Confira o número e o link de acesso.';
  if (msg.includes('PEDIDO_DUPLICADO')) return 'Este pedido já foi enviado. Atualize a página.';
  if (msg.includes('TRANSICAO_INVALIDA')) return 'Essa mudança de status não é permitida a partir do status atual.';
  if (msg.includes('ACESSO_NEGADO') || msg.includes('permission denied')) return 'Acesso negado.';
  if (msg.includes('LIMITE_DE_COMPROVANTES')) return 'Limite de comprovantes atingido. Envie pelo WhatsApp.';
  if (msg.includes('STATUS_NAO_PERMITE_COMPROVANTE')) return 'Este pedido não aceita mais comprovantes.';
  const m = msg.match(/DADOS_INVALIDOS:?\s*(.*)/);
  if (m) return m[1] ? `Dados inválidos: ${m[1]}` : 'Dados inválidos.';
  if (msg.toLowerCase().includes('failed to fetch')) return 'Sem conexão com o servidor. Verifique sua internet.';
  return 'Algo deu errado. Tente novamente ou fale com o suporte.';
}
