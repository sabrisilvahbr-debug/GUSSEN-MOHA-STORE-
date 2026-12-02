import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { Logo } from '../../components/Logo';
import { Alert, Spinner } from '../../components/ui';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr('E-mail ou senha incorretos.');
  }

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="text-center">
          <Logo />
          <p className="mt-2 text-sm text-zinc-400">Painel administrativo</p>
        </div>
        <input className="input" type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        <input
          className="input"
          type="password"
          placeholder="Senha"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {err && <Alert kind="error">{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}

export default function AdminLayout() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return setIsAdmin(null);
    // A permissão real é checada pelo banco em cada consulta (RLS + funções).
    // Isto só decide qual tela mostrar.
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(Boolean(data)));
  }, [session]);

  if (session === undefined) return <Spinner />;
  if (!session) return <Login />;
  if (isAdmin === null) return <Spinner label="Verificando acesso…" />;
  if (!isAdmin)
    return (
      <div className="mx-auto max-w-sm space-y-4 p-8">
        <Alert kind="error">Esta conta não tem acesso ao painel.</Alert>
        <button className="btn-ghost w-full" onClick={() => supabase.auth.signOut()}>
          Sair
        </button>
      </div>
    );

  const nav = ({ isActive }: { isActive: boolean }) =>
    `shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${isActive ? 'bg-neon/25 text-white' : 'text-zinc-300 hover:text-white'}`;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-neon/20 bg-ink/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <span className="heading text-lg text-neon-soft">Admin</span>
          <nav className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
            <NavLink to="/admin" end className={nav}>
              Dashboard
            </NavLink>
            <NavLink to="/admin/pedidos" className={nav}>
              Pedidos
            </NavLink>
            <NavLink to="/admin/produtos" className={nav}>
              Produtos
            </NavLink>
            <NavLink to="/admin/configuracoes" className={nav}>
              Config.
            </NavLink>
          </nav>
          <button className="text-sm text-zinc-400 hover:text-white" onClick={() => supabase.auth.signOut()}>
            Sair
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
