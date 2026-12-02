import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatBRL, formatDateTime, normalizeWhatsapp } from '../lib/format';
import { listSavedOrders } from '../lib/orderAccess';
import { STATUS_HELP } from '../lib/orderStatus';
import { friendlyError, supabase } from '../lib/supabase';
import type { OrderStatus } from '../lib/types';
import { buildSupportMessage } from '../lib/whatsapp';
import { WhatsappButtons } from '../components/WhatsappButtons';
import { Alert, PageTitle, StatusBadge } from '../components/ui';

const FAQ = [
  {
    q: 'Como faço o pagamento?',
    a: 'Ao finalizar o pedido aparece a tela do PIX com o valor exato, o código copia e cola e a chave. Pague pelo app do seu banco e depois toque em “JÁ REALIZEI O PAGAMENTO”.',
  },
  {
    q: 'Meu pagamento é aprovado na hora?',
    a: 'Não. Nesta versão um atendente confere cada PIX no extrato. Depois de pagar, envie o comprovante pelo WhatsApp para agilizar.',
  },
  {
    q: 'Como recebo meu produto?',
    a: 'Depois da confirmação do pagamento, a entrega é feita pelo WhatsApp informado no pedido, seguindo as instruções de cada produto.',
  },
  {
    q: 'Perdi a página do meu pedido. E agora?',
    a: 'Use a consulta abaixo com o número do pedido e o WhatsApp que você informou, ou fale com um atendente.',
  },
  {
    q: 'O suporte é 24 horas?',
    a: 'O canal fica aberto 24 horas: você pode mandar mensagem a qualquer momento. As respostas acontecem conforme a disponibilidade dos atendentes.',
  },
  {
    q: 'Tive um problema na entrega.',
    a: 'Fale com um atendente informando o número do pedido e descrevendo o problema. Se possível, envie prints.',
  },
];

type Lookup = { found: false } | { found: true; order_number: string; status: OrderStatus; total_cents: number; created_at: string };

function TicketForm() {
  const [f, setF] = useState({ name: '', whatsapp: '', topic: 'entrega', order: '', message: '' });
  const [state, setState] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    const w = normalizeWhatsapp(f.whatsapp);
    if (f.name.trim().length < 2 || !w || f.message.trim().length < 5) {
      return setState({ kind: 'error', text: 'Preencha nome, WhatsApp e descreva o problema.' });
    }
    setBusy(true);
    const { error } = await supabase.rpc('create_support_request', {
      p_name: f.name,
      p_whatsapp: w,
      p_topic: f.topic,
      p_message: f.message,
      p_order_number: f.order || null,
    });
    setBusy(false);
    if (error) return setState({ kind: 'error', text: friendlyError(error) });
    setState({ kind: 'success', text: 'Chamado registrado. Um atendente vai falar com você pelo WhatsApp.' });
    setF({ ...f, message: '' });
  }

  return (
    <form onSubmit={send} className="grid gap-3 sm:grid-cols-2">
      <input className="input" placeholder="Seu nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} aria-label="Nome" />
      <input className="input" type="tel" inputMode="tel" placeholder="WhatsApp" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} maxLength={20} aria-label="WhatsApp" />
      <select className="input" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} aria-label="Assunto">
        <option value="entrega">Problema na entrega</option>
        <option value="pagamento">Pagamento</option>
        <option value="pedido">Pedido</option>
        <option value="outro">Outro</option>
      </select>
      <input className="input uppercase" placeholder="Nº do pedido (opcional)" value={f.order} onChange={(e) => setF({ ...f, order: e.target.value })} maxLength={20} aria-label="Número do pedido" />
      <textarea className="input min-h-24 py-3 sm:col-span-2" placeholder="Descreva o que aconteceu" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={2000} aria-label="Mensagem" />
      {state && <div className="sm:col-span-2"><Alert kind={state.kind}>{state.text}</Alert></div>}
      <button className="btn-primary sm:col-span-2" disabled={busy}>{busy ? 'Enviando…' : 'Abrir chamado'}</button>
    </form>
  );
}

export default function Support() {
  const [num, setNum] = useState('');
  const [wa, setWa] = useState('');
  const [result, setResult] = useState<Lookup | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saved = listSavedOrders();

  async function lookup(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setResult(null);
    const w = normalizeWhatsapp(wa);
    if (!num.trim() || !w) return setErr('Informe o número do pedido e o WhatsApp usado na compra.');
    setBusy(true);
    const { data, error } = await supabase.rpc('lookup_order_status', { p_order_number: num, p_whatsapp: w });
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    setResult(data as Lookup);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageTitle sub="Canal aberto 24 horas. Respondemos conforme a disponibilidade da equipe.">Suporte GUSSEN &amp; GAL — 24 horas</PageTitle>

      <section className="card space-y-4 p-5">
        <h2 className="heading text-xl text-white">Falar com um atendente</h2>
        <WhatsappButtons message={buildSupportMessage()} />
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ['Pagamento', 'Dúvida sobre pagamento PIX'],
            ['Entrega', 'Problema na entrega do pedido'],
            ['Pedido', 'Informação sobre meu pedido'],
          ].map(([label, topic]) => (
            <details key={label} className="rounded-xl border border-neon/25 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-neon-soft">Ajuda: {label}</summary>
              <div className="mt-3">
                <WhatsappButtons message={buildSupportMessage(topic)} />
              </div>
            </details>
          ))}
        </div>
      </section>

      {saved.length > 0 && (
        <section className="card space-y-3 p-5">
          <h2 className="heading text-xl text-white">Pedidos feitos neste aparelho</h2>
          <ul className="flex flex-wrap gap-2">
            {saved.map((n) => (
              <li key={n}>
                <Link to={`/pedido/${n}`} className="inline-block rounded-full border border-neon/40 px-4 py-2 font-mono text-sm hover:bg-neon/10">
                  {n}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card space-y-4 p-5">
        <h2 className="heading text-xl text-white">Consultar pedido</h2>
        <form onSubmit={lookup} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input className="input uppercase" placeholder="Nº do pedido (GG…)" value={num} onChange={(e) => setNum(e.target.value)} maxLength={20} aria-label="Número do pedido" />
          <input className="input" type="tel" inputMode="tel" placeholder="WhatsApp da compra" value={wa} onChange={(e) => setWa(e.target.value)} maxLength={20} aria-label="WhatsApp" />
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? '…' : 'Consultar'}
          </button>
        </form>
        {err && <Alert kind="error">{err}</Alert>}
        {result && !result.found && <Alert kind="warn">Pedido não encontrado com esses dados.</Alert>}
        {result && result.found && (
          <div className="space-y-2 rounded-xl border border-neon/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-white">{result.order_number}</span>
              <StatusBadge status={result.status} />
            </div>
            <p className="text-sm text-zinc-400">
              {formatBRL(result.total_cents)} · {formatDateTime(result.created_at)}
            </p>
            <p className="text-sm text-zinc-300">{STATUS_HELP[result.status]}</p>
          </div>
        )}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="heading text-xl text-white">Abrir chamado</h2>
        <p className="text-sm text-zinc-400">Problema na entrega ou outra dúvida? Registre aqui e a equipe retorna pelo WhatsApp.</p>
        <TicketForm />
      </section>

      <section className="card p-5">
        <h2 className="heading mb-3 text-xl text-white">Perguntas frequentes</h2>
        <div className="divide-y divide-neon/15">
          {FAQ.map((f) => (
            <details key={f.q} className="py-3">
              <summary className="cursor-pointer font-semibold text-zinc-100">{f.q}</summary>
              <p className="mt-2 text-sm text-zinc-400">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
