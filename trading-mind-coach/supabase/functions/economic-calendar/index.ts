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
import { createFeedCache, downloadFeed, readPublicKey } from './feedCache.ts';

const FEED_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

// Una caché por instancia de la función (ver feedCache.ts).
const feedCache = createFeedCache({
  download: () => downloadFeed(FEED_URL),
  onStaleFallback: (error) => console.error('economic-calendar: feed sin respuesta, se usa la copia guardada:', error),
});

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
    const callerClient = createClient(supabaseUrl, readPublicKey((name) => Deno.env.get(name)), {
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

    return new Response(await feedCache.load(), {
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
