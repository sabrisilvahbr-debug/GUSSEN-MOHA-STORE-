import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { buildSupportMessage } from '../lib/whatsapp';
import { Alert } from './ui';
import { Logo } from './Logo';
import { WhatsappButtons } from './WhatsappButtons';

function Header() {
  const { itemCount } = useCart();
  const nav = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-2 text-sm font-semibold transition ${isActive ? 'bg-neon/20 text-white' : 'text-zinc-300 hover:text-white'}`;
  return (
    <header className="sticky top-0 z-30 border-b border-neon/20 bg-ink/85 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link to="/" aria-label="Página inicial">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1">
          <NavLink to="/" end className={`${nav} hidden sm:inline-flex`}>
            Loja
          </NavLink>
          <NavLink to="/suporte" className={`${nav} hidden sm:inline-flex`}>
            Suporte
          </NavLink>
          <NavLink
            to="/carrinho"
            className="relative ml-1 grid size-11 place-items-center rounded-full border border-neon/40 text-neon-soft hover:bg-neon/10"
            aria-label={`Carrinho com ${itemCount} itens`}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="10" cy="20" r="1.4" />
              <circle cx="17" cy="20" r="1.4" />
            </svg>
            {itemCount > 0 && (
              <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-neon px-1 text-xs font-bold text-white">
                {itemCount}
              </span>
            )}
          </NavLink>
        </nav>
      </div>
    </header>
  );
}

function SupportFab() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="animate-pulse-glow fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full bg-gradient-to-br from-neon to-violet-deep text-white shadow-lg"
        aria-label="Abrir suporte"
      >
        <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-5.8c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.7.9-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z" />
        </svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-title"
            className="card animate-fade-up w-full max-w-md rounded-b-none p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="support-title" className="heading text-xl text-white">
                  Suporte GUSSEN &amp; GAL — 24 horas
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  Mande sua mensagem a qualquer hora. Respondemos assim que um atendente estiver disponível.
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="text-2xl text-zinc-400 hover:text-white" aria-label="Fechar">
                ×
              </button>
            </div>
            <WhatsappButtons message={buildSupportMessage()} />
            <Link to="/suporte" onClick={() => setOpen(false)} className="btn-ghost mt-3 w-full">
              Perguntas frequentes e consulta de pedido
            </Link>
          </div>
        </div>
      )}
    </>
  );
}

function Footer() {
  return (
    <footer className="mt-16 border-t border-neon/15 py-8 pb-24 text-center text-sm text-zinc-500">
      <p>© {new Date().getFullYear()} GUSSEN &amp; GAL STORE · Pagamento via PIX</p>
      <p className="mt-1">
        <Link to="/suporte" className="hover:text-neon-soft">
          Suporte 24h
        </Link>
      </p>
    </footer>
  );
}

export function Layout() {
  const { error } = useStore();
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {error && (
          <div className="mb-4">
            <Alert kind="error">{error}</Alert>
          </div>
        )}
        <Outlet />
      </main>
      <Footer />
      <SupportFab />
    </div>
  );
}
