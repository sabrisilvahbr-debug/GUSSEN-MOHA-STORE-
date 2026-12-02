import type { OrderStatus } from './types';

/** Espelho da tabela order_status_transitions (o banco é quem valida de verdade). */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  AGUARDANDO_PAGAMENTO: ['PAGAMENTO_INFORMADO', 'PAGAMENTO_CONFIRMADO', 'CANCELADO'],
  PAGAMENTO_INFORMADO: ['EM_ANALISE', 'PAGAMENTO_CONFIRMADO', 'AGUARDANDO_PAGAMENTO', 'CANCELADO'],
  EM_ANALISE: ['PAGAMENTO_CONFIRMADO', 'AGUARDANDO_PAGAMENTO', 'CANCELADO'],
  PAGAMENTO_CONFIRMADO: ['EM_PROCESSAMENTO', 'ENTREGUE', 'REEMBOLSO_SOLICITADO'],
  EM_PROCESSAMENTO: ['ENTREGUE', 'REEMBOLSO_SOLICITADO'],
  ENTREGUE: ['REEMBOLSO_SOLICITADO'],
  CANCELADO: [],
  REEMBOLSO_SOLICITADO: ['REEMBOLSADO', 'EM_PROCESSAMENTO', 'ENTREGUE'],
  REEMBOLSADO: [],
};

export const ALL_STATUSES = Object.keys(TRANSITIONS) as OrderStatus[];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando pagamento',
  PAGAMENTO_INFORMADO: 'Pagamento informado',
  EM_ANALISE: 'Em análise',
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado',
  EM_PROCESSAMENTO: 'Em processamento',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
  REEMBOLSO_SOLICITADO: 'Reembolso solicitado',
  REEMBOLSADO: 'Reembolsado',
};

export const STATUS_COLOR: Record<OrderStatus, string> = {
  AGUARDANDO_PAGAMENTO: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  PAGAMENTO_INFORMADO: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
  EM_ANALISE: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
  PAGAMENTO_CONFIRMADO: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
  EM_PROCESSAMENTO: 'bg-violet-500/15 text-violet-300 border-violet-400/40',
  ENTREGUE: 'bg-emerald-500/20 text-emerald-200 border-emerald-300/50',
  CANCELADO: 'bg-zinc-500/15 text-zinc-300 border-zinc-400/40',
  REEMBOLSO_SOLICITADO: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
  REEMBOLSADO: 'bg-zinc-500/15 text-zinc-300 border-zinc-400/40',
};

/** Mensagem para o comprador em cada etapa. */
export const STATUS_HELP: Record<OrderStatus, string> = {
  AGUARDANDO_PAGAMENTO: 'Faça o PIX com o valor exato e depois toque em "JÁ REALIZEI O PAGAMENTO".',
  PAGAMENTO_INFORMADO: 'Recebemos seu aviso. Agora a equipe confere o pagamento no extrato. Isso não é uma confirmação automática.',
  EM_ANALISE: 'Seu comprovante está sendo conferido pela equipe.',
  PAGAMENTO_CONFIRMADO: 'Pagamento confirmado! Seu pedido entra na fila de entrega.',
  EM_PROCESSAMENTO: 'Estamos preparando a entrega do seu pedido.',
  ENTREGUE: 'Pedido entregue. Qualquer problema, fale com o suporte.',
  CANCELADO: 'Este pedido foi cancelado.',
  REEMBOLSO_SOLICITADO: 'Reembolso solicitado. A equipe vai entrar em contato.',
  REEMBOLSADO: 'Reembolso concluído.',
};
