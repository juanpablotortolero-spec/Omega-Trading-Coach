import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Sin estas dos variables createClient falla con un error confuso y la app
// queda en blanco; así el mensaje dice qué falta y dónde ponerlo.
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Falta VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY: agrégalas a trading-mind-coach/.env.local (o a las variables de Vercel).',
  );
}

const REMEMBER_FLAG = 'pat_remember_me';

/**
 * Reads from whichever storage actually holds the session (localStorage wins
 * if present, since that's where "remembered" sessions — and any session
 * created before this flag existed — live). Writes go to localStorage only
 * when the user opted in via the login form's "Recuérdame" checkbox;
 * otherwise the session is written to sessionStorage and cleared when the
 * browser/tab closes.
 */
const rememberAwareStorage = {
  getItem: (key: string) => localStorage.getItem(key) ?? sessionStorage.getItem(key),
  setItem: (key: string, value: string) => {
    const remembered = localStorage.getItem(REMEMBER_FLAG) === 'true';
    if (remembered) {
      localStorage.setItem(key, value);
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
      localStorage.removeItem(key);
    }
  },
  removeItem: (key: string) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

// Tipado con el esquema real: TypeScript revisa nombres de tablas, columnas
// y argumentos de RPC (auditoría B2). Regenerar database.types.ts cuando
// cambie el esquema (docs/OPERACIONES.md).
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: rememberAwareStorage,
  },
});
