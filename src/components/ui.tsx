import { useState, type ReactNode } from 'react';
import { STATUS_COLOR, STATUS_LABEL } from '../lib/orderStatus';
import type { OrderStatus } from '../lib/types';
import { MAX_QTY } from '../lib/cartMath';

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_COLOR[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function QtyStepper({ value, onChange, max = MAX_QTY }: { value: number; onChange: (v: number) => void; max?: number }) {
  const btn =
    'grid size-10 place-items-center rounded-full border border-neon/40 text-xl font-bold text-neon-soft hover:bg-neon/10 disabled:opacity-40';
  return (
    <div className="inline-flex items-center gap-2" role="group" aria-label="Quantidade">
      <button type="button" className={btn} onClick={() => onChange(value - 1)} aria-label="Diminuir">
        −
      </button>
      <span className="w-8 text-center text-lg font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Aumentar">
        +
      </button>
    </div>
  );
}

export function CopyButton({ text, label = 'Copiar', className = 'btn-ghost' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button type="button" onClick={copy} className={className}>
      {copied ? '✓ Copiado!' : label}
    </button>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success' | 'warn'; children: ReactNode }) {
  const styles = {
    info: 'border-neon/40 bg-neon/10 text-violet-100',
    error: 'border-rose-400/50 bg-rose-500/10 text-rose-200',
    success: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-200',
    warn: 'border-amber-400/50 bg-amber-500/10 text-amber-100',
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-zinc-400" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-neon border-t-transparent" />
      {label}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="heading text-3xl text-white sm:text-4xl">{children}</h1>
      {sub && <p className="mt-1 text-zinc-400">{sub}</p>}
    </div>
  );
}
