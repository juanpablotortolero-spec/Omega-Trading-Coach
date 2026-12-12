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

// Reduce un esquema exportado a listas de textos comparables. Se compara lo que
// decide qué puede hacer un usuario (columnas, RLS, políticas, funciones,
// triggers, buckets, Realtime); el código de funciones y los índices quedan
// fuera para no fallar por diferencias de formato del volcado.
export function resumirFoto(esquema) {
  const tablas = esquema.tablas ?? [];
  return {
    columnas: ordenar(tablas.flatMap((t) => t.columnas.map((c) => `${t.tabla}.${c.columna} ${c.tipo}`))),
    rls: ordenar(tablas.filter((t) => t.rls).map((t) => t.tabla)),
    politicas: ordenar(
      (esquema.politicas ?? []).map((p) => `${p.esquema}.${p.tabla} "${p.politica}" ${p.comando}`),
    ),
    funciones: ordenar((esquema.funciones ?? []).map((f) => `${f.funcion}(${f.argumentos})`)),
    triggers: ordenar((esquema.triggers ?? []).map((t) => `${t.tabla} ${t.trigger}`)),
    buckets: ordenar((esquema.buckets ?? []).map((b) => b.bucket)),
    realtime: ordenar(esquema.realtime ?? []),
  };
}

// Lista, por categoría, lo que la foto tiene y la base no ("falta") y al revés ("sobra").
export function diferenciasEsquema(foto, base) {
  const diferencias = [];
  for (const categoria of Object.keys(foto)) {
    const enBase = new Set(base[categoria] ?? []);
    const enFoto = new Set(foto[categoria]);
    for (const item of foto[categoria]) if (!enBase.has(item)) diferencias.push(`${categoria}: falta en la base ${item}`);
    for (const item of base[categoria] ?? []) if (!enFoto.has(item)) diferencias.push(`${categoria}: sobra en la base ${item}`);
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
    console.error('Si el cambio es a propósito, aplica la migración en producción y refresca la foto (docs/OPERACIONES.md §6).');
    process.exit(1);
  }
  console.log('Las migraciones arman el mismo esquema que la foto de producción.');
}
