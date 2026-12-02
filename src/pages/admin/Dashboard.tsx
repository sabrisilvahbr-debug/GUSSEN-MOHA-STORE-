import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatBRL, formatDateTime, formatPhone } from '../../lib/format';
import { friendlyError, supabase } from '../../lib/supabase';
import { Alert, PageTitle, Spinner } from '../../components/ui';

interface Stats {
  total: number;
  aguardando: number;
  informados: number;
  confirmados: number;
  processando: number;
  entregues: number;
  cancelados: number;
  reembolso: number;
  faturamento_cents: number;
}

interface SupportRow {
  id: string;
  name: string;
  whatsapp: string;
  topic: string;
  message: string;
  order_number: string | null;
  status: string;
  created_at: string;
}

export default function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [tickets, setTickets] = useState<SupportRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const [d, t] = await Promise.all([
      supabase.rpc('admin_dashboard'),
      supabase.from('support_requests').select('*').neq('status', 'resolvido').order('created_at', { ascending: false }).limit(20),
    ]);
    if (d.error) setErr(friendlyError(d.error));
    else setS(d.data as Stats);
    setTickets((t.data as SupportRow[]) ?? []);
  }
  useEffect(() => {
    void load();
  }, []);

  async function resolve(id: string) {
    await supabase.from('support_requests').update({ status: 'resolvido' }).eq('id', id);
    void load();
  }

  if (err) return <Alert kind="error">{err}</Alert>;
  if (!s) return <Spinner />;

  const cards: [string, number | string, string?][] = [
    ['Total de pedidos', s.total],
    ['Aguardando pagamento', s.aguardando, 'AGUARDANDO_PAGAMENTO'],
    ['Pagamentos informados', s.informados, 'PAGAMENTO_INFORMADO'],
    ['Pagamentos confirmados', s.confirmados, 'PAGAMENTO_CONFIRMADO'],
    ['Em processamento', s.processando, 'EM_PROCESSAMENTO'],
    ['Entregues', s.entregues, 'ENTREGUE'],
    ['Cancelados', s.cancelados, 'CANCELADO'],
    ['Reembolsos', s.reembolso, 'REEMBOLSO_SOLICITADO'],
  ];

  return (
    <div className="space-y-6">
      <PageTitle>Dashboard</PageTitle>
      <div className="card p-5">
        <p className="text-sm text-zinc-400">Faturamento confirmado</p>
        <p className="text-4xl font-bold text-neon-soft">{formatBRL(s.faturamento_cents)}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([label, value, status]) => (
          <Link key={label} to={status ? `/admin/pedidos?status=${status}` : '/admin/pedidos'} className="card p-4 hover:border-neon/70">
            <p className="text-xs text-zinc-400">{label}</p>
            <p className="text-3xl font-bold text-white">{value}</p>
          </Link>
        ))}
      </div>

      <section className="card p-5">
        <h2 className="heading mb-3 text-xl text-white">Chamados de suporte abertos</h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-zinc-400">Nenhum chamado aberto.</p>
        ) : (
          <ul className="divide-y divide-neon/15">
            {tickets.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="text-sm">
                  <p className="font-semibold text-white">
                    {t.name} · {formatPhone(t.whatsapp)} · <span className="text-neon-soft">{t.topic}</span>
                    {t.order_number && <> · {t.order_number}</>}
                  </p>
                  <p className="whitespace-pre-line text-zinc-300">{t.message}</p>
                  <p className="text-xs text-zinc-500">{formatDateTime(t.created_at)}</p>
                </div>
                <button className="btn-ghost shrink-0 !min-h-9 !px-4 !text-sm" onClick={() => resolve(t.id)}>
                  Resolvido
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
