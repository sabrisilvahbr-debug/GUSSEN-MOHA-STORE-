import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Category, Product, StoreSettings } from '../lib/types';

const DEFAULT_SETTINGS: StoreSettings = {
  store_name: 'GUSSEN & GAL STORE',
  pix_key: '',
  pix_merchant_name: '',
  pix_merchant_city: '',
  whatsapp_1_label: 'ATENDIMENTO 1',
  whatsapp_1_number: '5532999369944',
  whatsapp_2_label: 'ATENDIMENTO 2',
  whatsapp_2_number: '5537999914777',
};

interface StoreState {
  products: Product[];
  categories: Category[];
  settings: StoreSettings;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const Ctx = createContext<StoreState | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setError('Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.');
      setLoading(false);
      return;
    }
    setLoading(true);
    const [p, c, s] = await Promise.all([
      supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .is('deleted_at', null)
        .order('sort_order')
        .order('name'),
      supabase.from('categories').select('*').eq('active', true).order('sort_order'),
      supabase.from('store_settings').select('key,value').eq('is_public', true),
    ]);
    if (p.error || c.error || s.error) {
      setError('Não foi possível carregar a loja. Tente novamente em instantes.');
    } else {
      setError(null);
      setProducts(p.data as Product[]);
      setCategories(c.data as Category[]);
      const map = Object.fromEntries((s.data ?? []).map((r) => [r.key, r.value]));
      setSettings({ ...DEFAULT_SETTINGS, ...map });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <Ctx.Provider value={{ products, categories, settings, loading, error, reload }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore fora do StoreProvider');
  return v;
}
