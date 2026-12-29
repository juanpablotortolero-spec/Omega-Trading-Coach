// Prueba de carga de Omega con k6 (https://k6.io): simula traders que abren
// el Dashboard a la vez, como en la apertura de Nueva York. Cada usuario
// virtual hace las mismas consultas que la app al cargar el Dashboard
// (capturadas el 17/12/2026 con el Supabase falso de los E2E y actualizadas el
// 29/12/2026 con las consultas más livianas del Dashboard; ver
// docs/TESTING.md, «Prueba de carga»), espera unos segundos y repite.
//
// SOLO contra Staging: nunca con la URL de producción, porque la carga cae
// sobre los usuarios reales. El script se niega a correr con el ref de
// producción.
//
// Uso (desde trading-mind-coach/):
//   k6 run -e SUPABASE_URL=https://<ref-staging>.supabase.co \
//          -e SUPABASE_ANON_KEY=<anon de staging> \
//          -e EMAIL=<cuenta de prueba de staging> -e PASSWORD=<clave> \
//          carga/apertura.js
// Opcional: -e PERFIL=humo (1 usuario, 30 s) para probar que el script anda.
import http from 'k6/http';
import { check, fail, sleep } from 'k6';

const PRODUCCION_REF = 'sesnlesjsosxfxuzcfng';

// Metas de la prueba. Si se pasan, k6 termina con error.
// p95 < 1,5 s: el Dashboard hace ~30 consultas en paralelo, y por encima de
// eso la pantalla se siente trabada.
const UMBRALES = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<1500'],
  checks: ['rate>0.99'],
};

const PERFILES = {
  humo: [{ duration: '30s', target: 1 }],
  // Subida en escalones para ver en qué nivel empieza a degradarse.
  apertura: [
    { duration: '1m', target: 10 },
    { duration: '2m', target: 25 },
    { duration: '2m', target: 50 },
    { duration: '1m', target: 0 },
  ],
};

export const options = {
  stages: PERFILES[__ENV.PERFIL || 'apertura'],
  thresholds: UMBRALES,
};

function variable(nombre) {
  const valor = __ENV[nombre];
  if (!valor) fail(`Falta -e ${nombre}=...`);
  return valor;
}

export function setup() {
  const url = variable('SUPABASE_URL');
  if (url.includes(PRODUCCION_REF)) fail('Esta prueba es solo para Staging: la URL es la de producción.');
  const anon = variable('SUPABASE_ANON_KEY');
  const respuesta = http.post(
    `${url}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: variable('EMAIL'), password: variable('PASSWORD') }),
    { headers: { apikey: anon, 'Content-Type': 'application/json' } },
  );
  if (respuesta.status !== 200) {
    // Mostrar el motivo que da Supabase (clave incorrecta, correo sin confirmar…).
    let motivo = '';
    try {
      const cuerpo = respuesta.json();
      motivo = cuerpo.msg || cuerpo.error_description || cuerpo.error_code || '';
    } catch {
      motivo = String(respuesta.body).slice(0, 200);
    }
    fail(`No se pudo iniciar sesion en Staging (HTTP ${respuesta.status}): ${motivo}`);
  }
  const sesion = respuesta.json();
  return { url, anon, token: sesion.access_token, userId: sesion.user.id };
}

// Fecha local en formato AAAA-MM-DD (la app usa la hora del dispositivo, ADR 0004).
function isoLocal(fecha) {
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const dd = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mm}-${dd}`;
}

function sumarDias(fecha, dias) {
  const copia = new Date(fecha);
  copia.setDate(copia.getDate() + dias);
  return copia;
}

// Las consultas del Dashboard, en el orden en que las hizo la app. Las
// columnas largas se acortaron a `*` donde no cambian el costo de forma
// apreciable; los filtros y límites son los mismos.
function consultasDelDashboard(uid) {
  const hoy = new Date();
  const h = isoLocal(hoy);
  const lunes = sumarDias(hoy, -((hoy.getDay() + 6) % 7));
  const domingo = sumarDias(lunes, 6);
  const inicioMes = isoLocal(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
  const finMes = isoLocal(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0));
  const hace120 = isoLocal(sumarDias(hoy, -120));
  const u = `user_id=eq.${uid}`;
  return [
    ['GET', `trading_plan?select=*&${u}`],
    [
      'GET',
      `operations?select=pnl,entry_date&${u}&entry_date=gte.${isoLocal(sumarDias(hoy, -7))}&order=id.asc&offset=0&limit=1000`,
    ],
    ['GET', `ai_missions?select=*&${u}&expired_at=is.null`],
    ['GET', `pre_session_responses?select=*&${u}&order=created_at.desc&limit=1`],
    ['GET', `omega_briefings?select=acknowledged_at&${u}&briefing_date=eq.${h}`],
    ['GET', `core_mission_completions?select=mission_key&${u}`],
    ['GET', `weekly_missions?select=mission_key&${u}`],
    ['GET', `weekly_missions?select=mission_key&${u}&week_start=eq.${isoLocal(lunes)}`],
    ['HEAD', `friend_requests?select=id&to_user=eq.${uid}&status=eq.pending`],
    [
      'GET',
      `friend_requests?select=from_user,to_user,status&status=eq.accepted&or=(from_user.eq.${uid},to_user.eq.${uid})`,
    ],
    ['GET', `agoras?select=id&owner_id=eq.${uid}`],
    ['GET', `agora_members?select=agora_id,agoras(id,name,owner_id,created_at)&${u}`],
    [
      'GET',
      `journal_shares?select=id,from_user,journal_entry_id,created_at,journal_entries(entry_date)&to_user=eq.${uid}&order=created_at.desc&limit=4`,
    ],
    [
      'GET',
      `journal_entries?select=entry_date,custom_fields&${u}&entry_date=gte.${hace120}&entry_date=lt.${h}&order=entry_date.desc&limit=1`,
    ],
    ['GET', `journal_entries?select=entry_date&${u}&entry_date=gte.${hace120}&entry_date=lte.${h}`],
    ['GET', `journal_entries?select=*&${u}&entry_date=gte.${inicioMes}&entry_date=lte.${finMes}`],
    [
      'GET',
      `journal_entries?select=entry_date,followed_scenario&${u}&entry_date=gte.${isoLocal(lunes)}&entry_date=lte.${isoLocal(domingo)}`,
    ],
    ['GET', `journal_entries?select=id&${u}&entry_date=eq.${h}`],
    // Mismas columnas que DISCIPLINE_INPUT_COLUMNS (src/lib/disciplineInputRules.ts).
    [
      'GET',
      `journal_entries?select=entry_date,directriz,bias_correct:custom_fields->quiz->bias_correct->>answer,narrative_respected:custom_fields->quiz->narrative_respected->>answer,setup_params:custom_fields->quiz->setup_params->>answer,risk_respected:custom_fields->quiz->risk_respected->>answer,psychology_emotions:custom_fields->psychology_emotions&${u}&order=entry_date.asc&offset=0&limit=1000`,
    ],
    [
      'GET',
      `operations?select=id,entry_date,symbol,direction,model,quality,session,pnl,outcome,broke_plan&${u}&entry_date=gte.${inicioMes}&entry_date=lte.${finMes}&order=entry_date.asc`,
    ],
    ['GET', `operations?select=broke_plan&${u}&entry_date=gte.${isoLocal(lunes)}&entry_date=lte.${isoLocal(domingo)}`],
    [
      'GET',
      `operations?select=entry_date,model,session,broke_plan&${u}&order=entry_date.asc,id.asc&offset=0&limit=1000`,
    ],
    ['GET', `profiles?select=display_name,peak_virtus_total&id=eq.${uid}`],
    ['POST', 'rpc/get_my_virtus_total'],
  ];
}

export default function (datos) {
  const headers = {
    apikey: datos.anon,
    Authorization: `Bearer ${datos.token}`,
    'Content-Type': 'application/json',
  };
  const pedidos = consultasDelDashboard(datos.userId).map(([metodo, ruta]) => ({
    method: metodo,
    url: `${datos.url}/rest/v1/${ruta}`,
    body: metodo === 'POST' ? '{}' : null,
    params: { headers, tags: { name: `${metodo} ${ruta.split('?')[0]}` } },
  }));
  const respuestas = http.batch(pedidos);
  check(respuestas, {
    'todas las consultas responden 2xx': (lista) => lista.every((r) => r.status >= 200 && r.status < 300),
  });
  // Un trader mira el Dashboard un rato antes de recargar o cambiar de pantalla.
  sleep(5 + Math.random() * 5);
}
