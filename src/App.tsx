import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Order from './pages/Order';
import Support from './pages/Support';

// Painel admin carregado sob demanda (não pesa na loja)
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Orders = lazy(() => import('./pages/admin/Orders'));
const OrderDetail = lazy(() => import('./pages/admin/OrderDetail'));
const Products = lazy(() => import('./pages/admin/Products'));
const Settings = lazy(() => import('./pages/admin/Settings'));

function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="heading text-3xl">Página não encontrada</h1>
      <Link to="/" className="btn-primary mt-6">
        Voltar para a loja
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="carrinho" element={<Cart />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="pedido/:number" element={<Order />} />
          <Route path="suporte" element={<Support />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="pedidos" element={<Orders />} />
          <Route path="pedidos/:id" element={<OrderDetail />} />
          <Route path="produtos" element={<Products />} />
          <Route path="configuracoes" element={<Settings />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
