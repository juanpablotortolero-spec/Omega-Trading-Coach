// Calendario económico server-side. El feed de ForexFactory no tiene CORS
// habilitado, así que antes se llamaba desde el navegador a través de un
// proxy CORS público (corsproxy.io) — frágil en producción (rate limits,
// bloqueos, caídas del proxy) porque TODOS los usuarios comparten ese mismo
// punto de falla. Un servidor llamando a otro servidor no tiene restricción
// CORS: esta función hace el fetch directo, sin proxy de por medio.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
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
    const message = error instanceof Error ? error.message : 'No se pudo cargar el calendario económico.';
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
