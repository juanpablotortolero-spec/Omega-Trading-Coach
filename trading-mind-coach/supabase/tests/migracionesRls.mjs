// Revisa que toda tabla que las migraciones crean en public active RLS en una
// migración (alter table ... enable row level security).
//
// Por qué: Staging y producción tienen el trigger de evento ensure_rls
// (migración 20261220190000_rls_automatico.sql), que activa RLS solo en las
// tablas nuevas. Es una red de seguridad, no la regla: una migración que
// olvida activar RLS «funciona» igual, pero deja el esquema dependiendo de un
// trigger que puede faltar (antes faltaba en producción) y esconde el olvido.
// Este chequeo lo hace fallar en el CI.
//
// Uso: node supabase/tests/migracionesRls.mjs [carpeta de migraciones]
// Sale con código 1 si alguna tabla no activa RLS, y las lista.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Nombre de tabla con o sin esquema y con o sin comillas: notas, public.notas,
// "public"."notas". Grupo 1: esquema (si hay); grupo 2: tabla.
const NOMBRE = String.raw`(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?`;
const CREAR = new RegExp(String.raw`\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?${NOMBRE}`, 'gi');
const RLS = new RegExp(
  String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${NOMBRE}\s+(enable|disable)\s+row\s+level\s+security`,
  'gi',
);

// Deja solo el SQL que se ejecuta como sentencia: quita comentarios (-- y
// /* */), textos entre comillas simples y cuerpos entre $$ o $etiqueta$.
// Así no cuentan un «create table» citado en un comentario, el
// 'CREATE TABLE AS' de un trigger de evento ni una tabla creada dentro de una
// función (esa la vería la función, no la migración). Los nombres entre
// comillas dobles se conservan porque son identificadores.
function soloSentencias(sql) {
  let salida = '';
  let i = 0;
  while (i < sql.length) {
    const resto = sql.slice(i);
    if (resto.startsWith('--')) {
      const fin = sql.indexOf('\n', i);
      i = fin === -1 ? sql.length : fin;
    } else if (resto.startsWith('/*')) {
      const fin = sql.indexOf('*/', i + 2);
      i = fin === -1 ? sql.length : fin + 2;
      salida += ' ';
    } else if (sql[i] === "'") {
      // '' dentro de un texto es una comilla escapada, no el cierre.
      i++;
      while (i < sql.length && !(sql[i] === "'" && sql[i + 1] !== "'")) i += sql[i] === "'" ? 2 : 1;
      i++;
      salida += "''";
    } else if (sql[i] === '"') {
      const fin = sql.indexOf('"', i + 1);
      const hasta = fin === -1 ? sql.length : fin + 1;
      salida += sql.slice(i, hasta);
      i = hasta;
    } else {
      const dolar = /^\$(\w*)\$/.exec(resto);
      if (dolar) {
        const fin = sql.indexOf(dolar[0], i + dolar[0].length);
        i = fin === -1 ? sql.length : fin + dolar[0].length;
        salida += ' ';
      } else {
        salida += sql[i];
        i++;
      }
    }
  }
  return salida;
}

const esDePublic = (esquema) => !esquema || esquema.toLowerCase() === 'public';

/**
 * @param {{ nombre: string, sql: string }[]} archivos en el orden en que se aplican
 * @returns {string[]} «tabla (migración que la crea)» de cada tabla de public sin RLS
 */
export function tablasSinRls(archivos) {
  const estado = new Map(); // tabla -> { archivo, rls }
  for (const { nombre, sql } of archivos) {
    const limpio = soloSentencias(sql);
    const sentencias = [
      ...[...limpio.matchAll(CREAR)].map((m) => ({ pos: m.index, esquema: m[1], tabla: m[2], tipo: 'crear' })),
      ...[...limpio.matchAll(RLS)].map((m) => ({ pos: m.index, esquema: m[1], tabla: m[2], tipo: m[3].toLowerCase() })),
    ].sort((a, b) => a.pos - b.pos);
    for (const { esquema, tabla, tipo } of sentencias) {
      if (!esDePublic(esquema)) continue;
      const clave = tabla.toLowerCase();
      if (tipo === 'crear') estado.set(clave, { archivo: nombre, rls: false });
      else if (estado.has(clave)) estado.get(clave).rls = tipo === 'enable';
    }
  }
  return [...estado]
    .filter(([, { rls }]) => !rls)
    .map(([tabla, { archivo }]) => `${tabla} (${archivo})`)
    .sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const carpeta = process.argv[2] ?? 'supabase/migrations';
  const archivos = readdirSync(carpeta)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ nombre: f, sql: readFileSync(join(carpeta, f), 'utf8') }));
  const faltan = tablasSinRls(archivos);
  if (faltan.length > 0) {
    console.error(`Tablas de public que ninguna migración pone con RLS (${faltan.length}):`);
    for (const t of faltan) console.error(`  - ${t}`);
    console.error(
      'Agrega «alter table public.<tabla> enable row level security;» y sus políticas en la misma migración.',
    );
    process.exit(1);
  }
  console.log(`Las ${archivos.length} migraciones activan RLS en todas las tablas que crean en public.`);
}
