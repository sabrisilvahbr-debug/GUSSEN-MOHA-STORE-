export type OrderStatus =
  | 'AGUARDANDO_PAGAMENTO'
  | 'PAGAMENTO_INFORMADO'
  | 'EM_ANALISE'
  | 'PAGAMENTO_CONFIRMADO'
  | 'EM_PROCESSAMENTO'
  | 'ENTREGUE'
  | 'CANCELADO'
  | 'REEMBOLSO_SOLICITADO'
  | 'REEMBOLSADO';

export type Platform = 'android' | 'ios';

export interface Category {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  image_url: string | null;
  category_id: string | null;
  compatibility: string;
  delivery_instructions: string;
  stock: number | null;
  active: boolean;
  deleted_at: string | null;
  sort_order: number;
}

export interface CartLine {
  productId: string;
  quantity: number;
}

export interface PublicOrderItem {
  product_name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  delivery_instructions: string | null;
}

export interface PublicOrder {
  order_number: string;
  customer_name: string;
  game_user: string | null;
  platform: Platform;
  whatsapp: string;
  status: OrderStatus;
  total_cents: number;
  created_at: string;
  paid_at: string | null;
  delivered_at: string | null;
  delivery_notes: string | null;
  items: PublicOrderItem[];
  proofs: { status: 'enviado' | 'aceito' | 'rejeitado'; created_at: string; review_note: string | null }[];
}

export interface StoreSettings {
  store_name: string;
  pix_key: string;
  pix_merchant_name: string;
  pix_merchant_city: string;
  whatsapp_1_label: string;
  whatsapp_1_number: string;
  whatsapp_2_label: string;
  whatsapp_2_number: string;
}
