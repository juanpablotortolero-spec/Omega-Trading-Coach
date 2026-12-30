import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { AtaraxiaRealtimeProvider } from '../contexts/AtaraxiaRealtimeContext';
import { MailboxProvider } from '../contexts/MailboxContext';
import { getTradingPlan } from '../lib/api';
import MainLayout from './MainLayout';
import RouteFallback from './RouteFallback';

// Todo lo que solo ve un usuario con sesión vive aquí, en su propio archivo JS
// que App.tsx carga con lazy(). Por qué: quien abre la app sin sesión solo
// necesita el Login; así no descarga api.ts, MainLayout, los contexts de
// Buzón/Ataraxia ni el carrusel antes de ver la pantalla de entrada.
const Bienvenida = lazy(() => import('../pages/Bienvenida'));
const cargarDashboard = () => import('./Dashboard');
const Dashboard = lazy(cargarDashboard);
const OmegaDashboard = lazy(() => import('../pages/OmegaDashboard'));
const TradingPlan = lazy(() => import('../pages/TradingPlan'));
const JournalEntry = lazy(() => import('../pages/JournalEntry'));
const Historial = lazy(() => import('../pages/Historial'));
const Estadisticas = lazy(() => import('../pages/Estadisticas'));
const Social = lazy(() => import('../pages/Social'));
const SharedEntry = lazy(() => import('../pages/SharedEntry'));
const Agoras = lazy(() => import('../pages/Agoras'));
const AgoraDetail = lazy(() => import('../pages/AgoraDetail'));
const Perfil = lazy(() => import('../pages/Perfil'));
const Buzon = lazy(() => import('../pages/Buzon'));
const Conexiones = lazy(() => import('../pages/Conexiones'));
const Logros = lazy(() => import('../pages/Logros'));

// `/` y `/login` terminan en el Dashboard (ver el `*` de las rutas).
const RUTAS_AL_DASHBOARD = new Set(['/', '/login', '/dashboard']);

type PlanStatus = 'loading' | 'missing' | 'ready';

export default function AppAutenticada({ session }: { session: Session }) {
  const [planStatus, setPlanStatus] = useState<PlanStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    setPlanStatus('loading');
    // El archivo del Dashboard se baja mientras se consulta el plan, no después.
    // Solo si es la pantalla que se abre. Si falla, lazy() lo vuelve a intentar.
    if (RUTAS_AL_DASHBOARD.has(window.location.pathname)) cargarDashboard().catch(() => {});
    getTradingPlan(session.user.id).then((plan) => {
      if (cancelled) return;
      setPlanStatus(plan ? 'ready' : 'missing');
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (planStatus === 'loading') {
    return (
      <div className="auth-shell">
        <p className="eyebrow">Cargando…</p>
      </div>
    );
  }

  if (planStatus === 'missing') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Bienvenida onComplete={() => setPlanStatus('ready')} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route
          element={
            <MailboxProvider>
              <AtaraxiaRealtimeProvider>
                <MainLayout />
              </AtaraxiaRealtimeProvider>
            </MailboxProvider>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/omega-coach" element={<OmegaDashboard />} />
          <Route path="/manual-operativo" element={<TradingPlan />} />
          <Route path="/journal/nuevo" element={<JournalEntry />} />
          <Route path="/historial" element={<Historial />} />
          <Route path="/estadisticas" element={<Estadisticas />} />
          <Route path="/social" element={<Social />} />
          <Route path="/social/entrada/:id" element={<SharedEntry />} />
          <Route path="/agoras" element={<Agoras />} />
          <Route path="/agoras/:agoraId" element={<AgoraDetail />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/buzon" element={<Buzon />} />
          <Route path="/conexiones" element={<Conexiones />} />
          <Route path="/logros" element={<Logros />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
