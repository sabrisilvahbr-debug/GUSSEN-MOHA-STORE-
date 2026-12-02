import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatBRL, formatDateTime } from '../../lib/format';
import { ALL_STATUSES, STATUS_LABEL } from '../../lib/orderStatus';
import { friendlyError, supabase } from '../../lib/supabase';
import type { OrderStatus } from '../../lib/types';
import { Alert, PageTitle, Spinner, StatusBadge } from '../../components/ui';

interface Row {
  id: string;
  order_number: string;
  customer_name: string;
  platform: string;
  status: OrderStatus;
  total_cents: number;
  created_at: string;
}

const PAGE = 50;

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const [q, setQ] = useState(params.get('q') ?? '');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    let query = supabase
      .from('orders')
      .select('id,order_number,customer_name,platform,status,total_cents,created_at')
      .order('created_at', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (status) query = query.eq('status', status);
    const term = (params.get('q') ?? '').trim().toUpperCase();
    if (term) query = query.ilike('order_number', `%${term.replace(/[%_]/g, '')}%`);
    setRows(null);
    query.then(({ data, error }) => {
      if (error) setErr(friendlyError(error));
      else setRows(data as Row[]);
    });
  }, [status, params, page]);

  function update(next: Record<string, string>) {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setPage(0);
    setParams(p);
  }

  return (
    <div className="space-y-4">
      <PageTitle>Pedidos</PageTitle>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_240px_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q });
        }}
      >
        <input className="input uppercase" placeholder="Buscar por número (GG…)" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={status} onChange={(e) => update({ status: e.target.value })} aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button className="btn-primary">Buscar</button>
      </form>

      {err && <Alert kind="error">{err}</Alert>}
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-zinc-400">Nenhum pedido.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link to={`/admin/pedidos/${r.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-4 hover:border-neon/70">
                <div>
                  <p className="font-mono font-semibold text-white">{r.order_number}</p>
                  <p className="text-sm text-zinc-400">
                    {r.customer_name} · {r.platform === 'ios' ? 'iOS' : 'Android'} · {formatDateTime(r.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-neon-soft">{formatBRL(r.total_cents)}</span>
                  <StatusBadge status={r.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between">
        <button className="btn-ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          Anterior
        </button>
        <button className="btn-ghost" disabled={!rows || rows.length < PAGE} onClick={() => setPage((p) => p + 1)}>
          Próxima
        </button>
      </div>
    </div>
  );
}
