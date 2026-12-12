import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Login from './components/Login';
import RouteFallback from './components/RouteFallback';

// La parte con sesión (plan, layout, rutas) va en otro archivo JS para que el
// Login pinte sin esperarla. Guardamos la función de import para poder pedir
// ese archivo antes de que haga falta (ver el useEffect de abajo).
const loadAppAutenticada = () => import('./components/AppAutenticada');
const AppAutenticada = lazy(loadAppAutenticada);
// Safari no tiene requestIdleCallback: ahí esperamos un poco tras pintar.
const PRECARGA_SIN_IDLE_MS = 1500;
const BadgePreviewGallery = lazy(() => import('./pages/BadgePreviewGallery'));

function CargandoPantalla() {
  return (
    <div className="auth-shell">
      <p className="eyebrow">Cargando…</p>
    </div>
  );
}

function App() {
  const { session, loading } = useAuth();
  const location = useLocation();

  // Pedimos el JS de la parte con sesión cuando el navegador queda libre después
  // de pintar: quien ve el Login lo tiene listo al entrar, sin que esa descarga
  // compita con el logo y las fuentes de la primera pantalla. Si ya hay sesión,
  // lazy() lo pide de inmediato al renderizar <AppAutenticada />.
  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => void loadAppAutenticada());
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => void loadAppAutenticada(), PRECARGA_SIN_IDLE_MS);
    return () => window.clearTimeout(id);
  }, []);

  // Página de preview de diseño puro — se revisa constantemente durante
  // iteración visual, así que queda por fuera del gate de sesión/onboarding
  // a propósito (no lee nada de Supabase, no hay nada que proteger).
  if (location.pathname === '/preview-medallas') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <BadgePreviewGallery />
      </Suspense>
    );
  }

  if (loading) return <CargandoPantalla />;

  if (!session) return <Login />;

  return (
    <Suspense fallback={<CargandoPantalla />}>
      <AppAutenticada session={session} />
    </Suspense>
  );
}

export default App;
