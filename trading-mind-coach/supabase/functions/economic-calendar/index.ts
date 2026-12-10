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

    const feedResponse = await fetch(FEED_URL);
    if (!feedResponse.ok) {
      throw new Error(`El feed de ForexFactory respondió ${feedResponse.status}.`);
    }
    const events = await feedResponse.json();

    return new Response(JSON.stringify(events), {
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
