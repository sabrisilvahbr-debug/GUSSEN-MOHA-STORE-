import { useEffect, useState, type FormEvent } from 'react';
import { formatBRL } from '../../lib/format';
import { friendlyError, supabase } from '../../lib/supabase';
import type { Category, Product } from '../../lib/types';
import { ProductImage } from '../../components/ProductCard';
import { Alert, PageTitle, Spinner } from '../../components/ui';

type Draft = {
  id?: string;
  name: string;
  slug: string;
  description: string;
  price: string; // "10,50"
  image_url: string;
  category_id: string;
  compatibility: string;
  delivery_instructions: string;
  stock: string; // vazio = ilimitado
  active: boolean;
  sort_order: string;
};

const EMPTY: Draft = {
  name: '',
  slug: '',
  description: '',
  price: '',
  image_url: '',
  category_id: '',
  compatibility: '',
  delivery_instructions: '',
  stock: '',
  active: true,
  sort_order: '0',
};

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

/** "10,50" ou "10.50" -> 1050; inválido -> null */
export function parsePrice(s: string): number | null {
  const t = s.trim().replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 ? cents : null;
}

function toDraft(p: Product): Draft {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: (p.price_cents / 100).toFixed(2).replace('.', ','),
    image_url: p.image_url ?? '',
    category_id: p.category_id ?? '',
    compatibility: p.compatibility,
    delivery_instructions: p.delivery_instructions,
    stock: p.stock == null ? '' : String(p.stock),
    active: p.active,
    sort_order: String(p.sort_order),
  };
}

export default function Products() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [p, c] = await Promise.all([
      supabase.from('products').select('*').is('deleted_at', null).order('sort_order').order('name'),
      supabase.from('categories').select('*').order('sort_order'),
    ]);
    if (p.error) setMsg({ kind: 'error', text: friendlyError(p.error) });
    setProducts((p.data as Product[]) ?? []);
    setCats((c.data as Category[]) ?? []);
  }
  useEffect(() => {
    void load();
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const price = parsePrice(draft.price);
    if (!price) return setMsg({ kind: 'error', text: 'Preço inválido. Use o formato 10,50.' });
    if (draft.image_url && !/^https:\/\//.test(draft.image_url)) return setMsg({ kind: 'error', text: 'A imagem precisa ser um link https://' });
    const stock = draft.stock.trim() === '' ? null : Number(draft.stock);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) return setMsg({ kind: 'error', text: 'Estoque inválido.' });
    const row = {
      name: draft.name.trim(),
      slug: draft.slug.trim() || slugify(draft.name),
      description: draft.description.trim(),
      price_cents: price,
      image_url: draft.image_url.trim() || null,
      category_id: draft.category_id || null,
      compatibility: draft.compatibility.trim(),
      delivery_instructions: draft.delivery_instructions.trim(),
      stock,
      active: draft.active,
      sort_order: Number(draft.sort_order) || 0,
    };
    setBusy(true);
    const { error } = draft.id ? await supabase.from('products').update(row).eq('id', draft.id) : await supabase.from('products').insert(row);
    setBusy(false);
    if (error) {
      const text = error.message.includes('duplicate') ? 'Já existe um produto com esse identificador (slug).' : error.message.includes('check') ? 'Algum campo está fora do formato permitido.' : friendlyError(error);
      return setMsg({ kind: 'error', text });
    }
    setMsg({ kind: 'success', text: 'Produto salvo.' });
    setDraft(null);
    void load();
  }

  async function toggle(p: Product) {
    await supabase.from('products').update({ active: !p.active }).eq('id', p.id);
    void load();
  }

  async function softDelete(p: Product) {
    if (!window.confirm(`Excluir "${p.name}"? Ele some da loja, mas continua nos pedidos antigos.`)) return;
    await supabase.from('products').update({ deleted_at: new Date().toISOString(), active: false }).eq('id', p.id);
    void load();
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Produtos</PageTitle>
        <button className="btn-primary" onClick={() => setDraft({ ...EMPTY, category_id: cats[0]?.id ?? '' })}>
          Novo produto
        </button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {draft && (
        <form onSubmit={save} className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="heading text-xl text-white sm:col-span-2">{draft.id ? 'Editar produto' : 'Novo produto'}</h2>
          <div>
            <label className="label" htmlFor="pn">Nome *</label>
            <input id="pn" className="input" value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={80} required />
          </div>
          <div>
            <label className="label" htmlFor="ps">Identificador (slug)</label>
            <input id="ps" className="input" value={draft.slug} placeholder={slugify(draft.name) || 'gerado do nome'} onChange={(e) => set('slug', slugify(e.target.value))} />
          </div>
          <div>
            <label className="label" htmlFor="pp">Preço (R$) *</label>
            <input id="pp" className="input" inputMode="decimal" placeholder="10,50" value={draft.price} onChange={(e) => set('price', e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="pc">Categoria</label>
            <select id="pc" className="input" value={draft.category_id} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">Sem categoria</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="pd">Descrição</label>
            <textarea id="pd" className="input min-h-24 py-3" value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="pi">Imagem (link https)</label>
            <input id="pi" className="input" type="url" value={draft.image_url} onChange={(e) => set('image_url', e.target.value)} placeholder="https://…" />
          </div>
          <div>
            <label className="label" htmlFor="pco">Compatibilidade</label>
            <textarea id="pco" className="input min-h-20 py-3" value={draft.compatibility} onChange={(e) => set('compatibility', e.target.value)} maxLength={500} />
          </div>
          <div>
            <label className="label" htmlFor="pde">Instruções de entrega</label>
            <textarea id="pde" className="input min-h-20 py-3" value={draft.delivery_instructions} onChange={(e) => set('delivery_instructions', e.target.value)} maxLength={1000} />
          </div>
          <div>
            <label className="label" htmlFor="pst">Estoque (vazio = ilimitado)</label>
            <input id="pst" className="input" inputMode="numeric" value={draft.stock} onChange={(e) => set('stock', e.target.value.replace(/\D/g, ''))} />
          </div>
          <div>
            <label className="label" htmlFor="pso">Ordem de exibição</label>
            <input id="pso" className="input" inputMode="numeric" value={draft.sort_order} onChange={(e) => set('sort_order', e.target.value.replace(/[^\d-]/g, ''))} />
          </div>
          <label className="flex items-center gap-3 text-sm sm:col-span-2">
            <input type="checkbox" checked={draft.active} onChange={(e) => set('active', e.target.checked)} className="size-5 accent-neon" />
            Ativo (visível na loja)
          </label>
          <div className="flex gap-3 sm:col-span-2">
            <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
            <button type="button" className="btn-ghost" onClick={() => setDraft(null)}>Cancelar</button>
          </div>
        </form>
      )}

      {!products ? (
        <Spinner />
      ) : (
        <ul className="space-y-2">
          {products.map((p) => (
            <li key={p.id} className={`card flex flex-wrap items-center gap-3 p-3 ${p.active ? '' : 'opacity-60'}`}>
              <ProductImage product={p} className="size-14 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">{p.name}</p>
                <p className="text-sm text-zinc-400">
                  {formatBRL(p.price_cents)} · {cats.find((c) => c.id === p.category_id)?.name ?? 'Sem categoria'}
                  {p.stock != null && ` · estoque ${p.stock}`} · {p.active ? 'ativo' : 'inativo'}
                </p>
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost !min-h-9 !px-4 !text-sm" onClick={() => setDraft(toDraft(p))}>Editar</button>
                <button className="btn-ghost !min-h-9 !px-4 !text-sm" onClick={() => toggle(p)}>{p.active ? 'Desativar' : 'Ativar'}</button>
                <button className="btn-ghost !min-h-9 !border-rose-400/60 !px-4 !text-sm !text-rose-300" onClick={() => softDelete(p)}>Excluir</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
