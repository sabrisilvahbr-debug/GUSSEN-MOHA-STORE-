import { useEffect, useState } from 'react';
import { friendlyError, supabase } from '../../lib/supabase';
import { Alert, PageTitle, Spinner } from '../../components/ui';

const FIELDS: { key: string; label: string; help?: string; max?: number }[] = [
  { key: 'store_name', label: 'Nome da loja' },
  { key: 'pix_key', label: 'Chave PIX', help: 'Recomendado: chave aleatória ou CNPJ, para não expor CPF no site.' },
  { key: 'pix_merchant_name', label: 'Nome do recebedor (QR Code)', help: 'Até 25 caracteres, sem acento.', max: 25 },
  { key: 'pix_merchant_city', label: 'Cidade do recebedor (QR Code)', help: 'Até 15 caracteres. Sem ela, o QR Code e o copia e cola ficam ocultos.', max: 15 },
  { key: 'whatsapp_1_label', label: 'Atendente 1 – nome do botão' },
  { key: 'whatsapp_1_number', label: 'Atendente 1 – WhatsApp (com 55 e DDD)' },
  { key: 'whatsapp_2_label', label: 'Atendente 2 – nome do botão' },
  { key: 'whatsapp_2_number', label: 'Atendente 2 – WhatsApp (com 55 e DDD)' },
];

export default function Settings() {
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('store_settings')
      .select('key,value')
      .then(({ data, error }) => {
        if (error) setMsg({ kind: 'error', text: friendlyError(error) });
        setValues(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
      });
  }, []);

  async function save() {
    if (!values) return;
    for (const k of ['whatsapp_1_number', 'whatsapp_2_number']) {
      if (values[k] && !/^\d{12,13}$/.test(values[k].replace(/\D/g, ''))) {
        return setMsg({ kind: 'error', text: 'WhatsApp deve ter 55 + DDD + número (12 ou 13 dígitos).' });
      }
    }
    setBusy(true);
    const rows = FIELDS.map((f) => ({
      key: f.key,
      value: f.key.endsWith('_number') ? (values[f.key] ?? '').replace(/\D/g, '') : (values[f.key] ?? '').trim(),
      is_public: true,
    }));
    const { error } = await supabase.from('store_settings').upsert(rows);
    setBusy(false);
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : { kind: 'success', text: 'Configurações salvas. Recarregue a loja para ver.' });
  }

  if (!values) return <Spinner />;
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle>Configurações</PageTitle>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="card space-y-4 p-5">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={f.key}>
              {f.label}
            </label>
            <input
              id={f.key}
              className="input"
              value={values[f.key] ?? ''}
              maxLength={f.max ?? 100}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
            />
            {f.help && <p className="mt-1 text-xs text-zinc-500">{f.help}</p>}
          </div>
        ))}
        <button className="btn-primary w-full" disabled={busy} onClick={save}>
          {busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}
