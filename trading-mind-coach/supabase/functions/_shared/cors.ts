// Origen abierto ('*') a propósito: la función exige la sesión del usuario
// (Authorization) y la valida en su código, así que otra web no obtiene nada
// sin el token. Limitarlo a los dominios de Vercel obligaría a listar también
// cada Preview y un dominio propio futuro (auditoría M2, diciembre de 2026).
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
