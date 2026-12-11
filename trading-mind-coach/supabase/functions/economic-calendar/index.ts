// Calendario económico server-side. El feed de ForexFactory no tiene CORS
// habilitado, así que antes se llamaba desde el navegador a través de un
// proxy CORS público (corsproxy.io) — frágil en producción (rate limits,
// bloqueos, caídas del proxy) porque TODOS los usuarios comparten ese mismo
// punto de falla. Un servidor llamando a otro servidor no tiene restricción
// CORS: esta función hace el fetch directo, sin proxy de por medio.
// Versión fija (la misma de package.json): con `esm.sh/...@2` cada despliegue
// podía bajar código distinto de un CDN externo.
import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { corsHeaders } from '../_shared/cors.ts';

const FEED_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

// Caché en memoria del feed (auditoría R6). Antes cada apertura de cada
// usuario descargaba el feed: cambia pocas veces por hora y ForexFactory
// bloquea a quien lo pide seguido, y entonces nadie veía el calendario.
// - FEED_FRESH_MS: durante 10 minutos se responde con la copia guardada.
// - FEED_STALE_MAX_MS: si el feed falla, se responde con la última copia
//   buena si tiene menos de 6 horas; mejor un calendario de hace un rato que
//   ninguno. Más vieja, se devuelve el error.
// - FEED_RETRY_MS: después de un fallo, si hay copia guardada, se espera un
//   minuto antes de volver a pedir el feed, para no insistir justo cuando
//   ForexFactory está limitando los pedidos.
// La memoria es por instancia de la función: si Supabase la recicla o abre
// otra, esa vuelve a descargar una vez. Es una caché de ayuda, no un registro.
const FEED_FRESH_MS = 10 * 60 * 1000;
const FEED_STALE_MAX_MS = 6 * 60 * 60 * 1000;
const FEED_RETRY_MS = 60 * 1000;
// Si ForexFactory acepta la conexión pero no responde, todos los pedidos
// esperarían esa descarga; con el límite se usa la copia guardada.
const FEED_TIMEOUT_MS = 8 * 1000;

type CachedFeed = { body: string; fetchedAt: number };
let cachedFeed: CachedFeed | null = null;
let lastFailureAt = 0;
// Si llegan varios pedidos mientras se descarga, comparten la misma descarga.
let feedInFlight: Promise<CachedFeed> | null = null;

async function downloadFeed(): Promise<CachedFeed> {
  const feedResponse = await fetch(FEED_URL, { signal: AbortSignal.timeout(FEED_TIMEOUT_MS) });
  if (!feedResponse.ok) {
    throw new Error(`El feed de ForexFactory respondió ${feedResponse.status}.`);
  }
  const events: unknown = await feedResponse.json();
  // Validar antes de guardar: una respuesta rara no debe quedar 10 minutos en caché.
  if (!Array.isArray(events)) {
    throw new Error('El feed de ForexFactory no devolvió una lista de eventos.');
  }
  return { body: JSON.stringify(events), fetchedAt: Date.now() };
}

async function loadFeedBody(): Promise<string> {
  const now = Date.now();
  if (cachedFeed && now - cachedFeed.fetchedAt < FEED_FRESH_MS) return cachedFeed.body;
  const usableStale = cachedFeed && now - cachedFeed.fetchedAt < FEED_STALE_MAX_MS ? cachedFeed : null;
  if (usableStale && now - lastFailureAt < FEED_RETRY_MS) return usableStale.body;

  try {
    feedInFlight ??= downloadFeed().finally(() => {
      feedInFlight = null;
    });
    cachedFeed = await feedInFlight;
    return cachedFeed.body;
  } catch (error) {
    lastFailureAt = Date.now();
    if (usableStale) {
      console.error('economic-calendar: feed sin respuesta, se usa la copia guardada:', error);
      return usableStale.body;
    }
    throw error;
  }
}

// Clave pública con la que esta función crea su cliente para validar al usuario.
// Se prefiere la clave publishable nueva (SUPABASE_PUBLISHABLE_KEYS, un JSON con
// las claves por nombre) porque al rotar la llave filtrada se desactivan las
// claves heredadas, y con ellas la `anon` de SUPABASE_ANON_KEY. Si la variable
// nueva no existe (por ejemplo en el CLI local), se usa la heredada.
function readPublicKey(): string {
  const publishableKeys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (publishableKeys) {
    try {
      const keys = JSON.parse(publishableKeys) as Record<string, string>;
      const key = keys['default'] ?? Object.values(keys)[0];
      if (key) return key;
    } catch {
      // JSON inválido: se sigue con las variables de respaldo de abajo.
    }
  }
  const fallback = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  if (!fallback) throw new Error('Falta la clave pública de Supabase en la función.');
  return fallback;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  // supabase.functions.invoke llama con POST; GET queda para probar a mano.
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response(JSON.stringify({ ok: false, error: 'Método no permitido.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ ok: false, error: 'No autenticado.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const callerClient = createClient(supabaseUrl, readPublicKey(), {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await callerClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ ok: false, error: 'No autenticado.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(await loadFeedBody(), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    // El detalle queda en los logs de la función; al usuario solo un mensaje
    // genérico, sin datos internos.
    console.error('economic-calendar:', error);
    return new Response(JSON.stringify({ ok: false, error: 'No se pudo cargar el calendario económico.' }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
