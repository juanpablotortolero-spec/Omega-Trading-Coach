// Compara la foto de producción (supabase/esquema/esquema-produccion.json) con
// la base que arman las migraciones desde cero, para que Staging y el CI sean
// de verdad una copia de producción y no "casi".
//
// Las dos entradas tienen la misma forma porque las dos salen de
// supabase/diagnostico/exportar-esquema.sql: una corrida en producción y la
// otra en la base local del job "migraciones".
//
// Uso: node supabase/tests/compararEsquema.mjs <foto.json> <base.json>
// Sale con código 1 si hay diferencias, y las lista.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ordenar = (lista) => [...lista].sort();

// Quita el rol que otorgó cada permiso de una ACL ({rol=privs/otorgante,...}):
// en producción otorgó postgres y en una base nueva puede ser supabase_admin,
// y eso no cambia quién puede ejecutar.
function normalizarAcl(acl) {
  if (!acl) return 'default';
  return ordenar(
    acl
      .replace(/[{}"]/g, '')
      .split(',')
      .filter(Boolean)
      .map((entrada) => entrada.split('/')[0]),
  ).join(',');
}

// Reduce un esquema exportado a listas de textos comparables. Cada texto lleva
// todo lo que decide qué puede hacer un usuario (condiciones de las políticas,
// permisos, SECURITY DEFINER, límites de buckets), para que un cambio de
// contenido con el mismo nombre también se note. El cuerpo de las funciones y
// los índices quedan fuera: no cambian permisos y el volcado los reformatea.
export function resumirFoto(esquema) {
  const tablas = esquema.tablas ?? [];
  const columna = (t, c) =>
    [`${t.tabla}.${c.columna} ${c.tipo}`, c.not_null ? 'not null' : '', c.default != null ? `default ${c.default}` : '']
      .filter(Boolean)
      .join(' ');
  return {
    columnas: ordenar(tablas.flatMap((t) => t.columnas.map((c) => columna(t, c)))),
    restricciones: ordenar(
      tablas.flatMap((t) => (t.restricciones ?? []).map((r) => `${t.tabla}.${r.nombre} ${r.definicion}`)),
    ),
    rls: ordenar(tablas.filter((t) => t.rls).map((t) => t.tabla)),
    politicas: ordenar(
      (esquema.politicas ?? []).map(
        (p) =>
          `${p.esquema}.${p.tabla} "${p.politica}" ${p.comando} ${p.tipo} to ${ordenar(p.roles).join(',')} using ${p.using} check ${p.with_check}`,
      ),
    ),
    funciones: ordenar(
      (esquema.funciones ?? []).map(
        (f) =>
          `${f.funcion}(${f.argumentos}) ${f.security_definer ? 'definer' : 'invoker'} [${(f.config ?? []).join(';')}] grants ${normalizarAcl(f.permisos)}`,
      ),
    ),
    triggers: ordenar((esquema.triggers ?? []).map((t) => `${t.tabla} ${t.trigger}: ${t.definicion}`)),
    buckets: ordenar(
      (esquema.buckets ?? []).map(
        (b) =>
          `${b.bucket} publico=${b.publico} limite=${b.limite_bytes} tipos=${(b.tipos_permitidos ?? ['null']).join(',')}`,
      ),
    ),
    permisos_tablas: ordenar((esquema.permisos_tablas ?? []).map((g) => `${g.rol} ${g.tabla} ${g.privilegios}`)),
    realtime: ordenar(esquema.realtime ?? []),
    // Triggers de evento propios (hoy solo ensure_rls, que activa RLS en las
    // tablas nuevas): si faltan en un entorno, ese entorno se porta distinto.
    eventos: ordenar(
      (esquema.eventos ?? []).map(
        (e) => `${e.evento} ${e.cuando} [${ordenar(e.etiquetas ?? []).join(',')}] -> ${e.funcion} activo=${e.activo}`,
      ),
    ),
  };
}

// Lista, por categoría, lo que la foto tiene y la base no ("falta") y al revés ("sobra").
export function diferenciasEsquema(foto, base) {
  const diferencias = [];
  for (const categoria of Object.keys(foto)) {
    const enBase = new Set(base[categoria] ?? []);
    const enFoto = new Set(foto[categoria]);
    for (const item of foto[categoria])
      if (!enBase.has(item)) diferencias.push(`${categoria}: falta en la base ${item}`);
    for (const item of base[categoria] ?? [])
      if (!enFoto.has(item)) diferencias.push(`${categoria}: sobra en la base ${item}`);
  }
  return diferencias;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [fotoPath, basePath] = process.argv.slice(2);
  const leer = (ruta) => resumirFoto(JSON.parse(readFileSync(ruta, 'utf8')));
  const diferencias = diferenciasEsquema(leer(fotoPath), leer(basePath));
  if (diferencias.length > 0) {
    console.error(`La base de las migraciones no coincide con la foto de producción (${diferencias.length}):`);
    for (const d of diferencias) console.error(`  - ${d}`);
    console.error(
      'Si el cambio es a propósito, aplica la migración en producción y refresca la foto (docs/OPERACIONES.md §6).',
    );
    process.exit(1);
  }
  console.log('Las migraciones arman el mismo esquema que la foto de producción.');
}
