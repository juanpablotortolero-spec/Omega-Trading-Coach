// Descarga y caché del feed de ForexFactory, separadas de index.ts para
// probarlas con `deno test` sin red: la descarga y el reloj se pasan como
// parámetros (inyección de dependencias), así un test usa un feed falso y
// adelanta el tiempo a mano.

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
export const FEED_FRESH_MS = 10 * 60 * 1000;
export const FEED_STALE_MAX_MS = 6 * 60 * 60 * 1000;
export const FEED_RETRY_MS = 60 * 1000;
// Si ForexFactory acepta la conexión pero no responde, todos los pedidos
// esperarían esa descarga; con el límite se usa la copia guardada.
export const FEED_TIMEOUT_MS = 8 * 1000;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Baja el feed y lo devuelve como texto JSON. Falla si no responde bien o si no es una lista. */
export async function downloadFeed(
  url: string,
  fetchFn: FetchLike = fetch,
  timeoutMs = FEED_TIMEOUT_MS,
): Promise<string> {
  const feedResponse = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!feedResponse.ok) {
    throw new Error(`El feed de ForexFactory respondió ${feedResponse.status}.`);
  }
  const events: unknown = await feedResponse.json();
  // Validar antes de guardar: una respuesta rara no debe quedar 10 minutos en caché.
  if (!Array.isArray(events)) {
    throw new Error('El feed de ForexFactory no devolvió una lista de eventos.');
  }
  return JSON.stringify(events);
}

export type FeedCacheDeps = {
  download: () => Promise<string>;
  now?: () => number;
  onStaleFallback?: (error: unknown) => void;
};

/** Crea una caché del feed. `load()` devuelve el feed fresco, la copia guardada o lanza el error. */
export function createFeedCache({ download, now = Date.now, onStaleFallback }: FeedCacheDeps) {
  let cached: { body: string; fetchedAt: number } | null = null;
  let lastFailureAt = Number.NEGATIVE_INFINITY;
  // Si llegan varios pedidos mientras se descarga, comparten la misma descarga.
  let inFlight: Promise<{ body: string; fetchedAt: number }> | null = null;

  async function load(): Promise<string> {
    const current = now();
    if (cached && current - cached.fetchedAt < FEED_FRESH_MS) return cached.body;
    const usableStale = cached && current - cached.fetchedAt < FEED_STALE_MAX_MS ? cached : null;
    if (usableStale && current - lastFailureAt < FEED_RETRY_MS) return usableStale.body;

    try {
      inFlight ??= download()
        .then((body) => ({ body, fetchedAt: now() }))
        .finally(() => {
          inFlight = null;
        });
      cached = await inFlight;
      return cached.body;
    } catch (error) {
      lastFailureAt = now();
      if (usableStale) {
        onStaleFallback?.(error);
        return usableStale.body;
      }
      throw error;
    }
  }

  return { load };
}

/**
 * Clave pública con la que la función crea su cliente para validar al usuario.
 * Se prefiere la clave publishable nueva (SUPABASE_PUBLISHABLE_KEYS, un JSON con
 * las claves por nombre) porque al rotar la llave filtrada se desactivan las
 * claves heredadas, y con ellas la `anon` de SUPABASE_ANON_KEY. Si la variable
 * nueva no existe (por ejemplo en el CLI local), se usa la heredada.
 */
export function readPublicKey(getEnv: (name: string) => string | undefined): string {
  const publishableKeys = getEnv('SUPABASE_PUBLISHABLE_KEYS');
  if (publishableKeys) {
    try {
      const keys = JSON.parse(publishableKeys) as Record<string, string>;
      const key = keys['default'] ?? Object.values(keys)[0];
      if (key) return key;
    } catch {
      // JSON inválido: se sigue con las variables de respaldo de abajo.
    }
  }
  const fallback = getEnv('SUPABASE_PUBLISHABLE_KEY') ?? getEnv('SUPABASE_ANON_KEY');
  if (!fallback) throw new Error('Falta la clave pública de Supabase en la función.');
  return fallback;
}
