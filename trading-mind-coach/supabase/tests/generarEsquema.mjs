// Arma el SQL del esquema `public` (y las políticas de Storage) a partir de la
// foto de producción supabase/esquema/esquema-produccion.json, para cargarlo
// en un Postgres desechable y probar RLS (paso 8 de docs/PIRAMIDE_TESTING.md).
// Uso: node supabase/tests/generarEsquema.mjs > esquema.sql
//
// Por qué desde la foto y no desde migraciones: no hay carpeta de migraciones;
// la foto es lo único que describe la base real y se actualiza con cada .sql.
import { readFileSync } from 'node:fs';

const snapshotPath = new URL('../esquema/esquema-produccion.json', import.meta.url);
const schema = JSON.parse(readFileSync(snapshotPath, 'utf8'));

// Las vistas no se copian: una vista sin security_invoker se salta RLS, así
// que si la foto trae alguna hay que agregarla aquí antes de confiar en los tests.
if (Array.isArray(schema.vistas) && schema.vistas.length > 0) {
  console.error('La foto del esquema trae vistas y el generador todavía no las copia.');
  process.exit(1);
}
// Sin permisos de tablas en la foto, valen los de 00-entorno-supabase.sql
// (los que Supabase da por defecto): la réplica puede ser más permisiva que
// producción, nunca más estricta en lo que decide RLS. Con permisos en la
// foto, se copian tal cual (paso 3b).
if (!schema.permisos_tablas) {
  console.error('Aviso: la foto no trae permisos_tablas; se usan los permisos por defecto de Supabase.');
}

const quoteIdent = (name) => `"${name.replaceAll('"', '""')}"`;
const qualified = (name) => (name.includes('.') ? name : `public.${name}`);
const out = [];
const emit = (sql) => out.push(sql.trim().endsWith(';') ? sql.trim() : `${sql.trim()};`);

out.push(`-- Generado desde esquema-produccion.json (exportado ${schema.exportado_en}). No editar a mano.`);
out.push('set check_function_bodies = off;');

// 1. Tablas con columnas y defaults; las restricciones van después para que el
//    orden de creación no importe (una FK puede apuntar a una tabla posterior).
for (const table of schema.tablas) {
  const columns = table.columnas.map((column) => {
    const parts = [quoteIdent(column.columna), column.tipo];
    if (column.default !== null) parts.push(`default ${column.default}`);
    if (column.not_null) parts.push('not null');
    return `  ${parts.join(' ')}`;
  });
  emit(`create table public.${quoteIdent(table.tabla)} (\n${columns.join(',\n')}\n)`);
}

const constraints = schema.tablas.flatMap((table) =>
  (table.restricciones ?? []).map((constraint) => ({ table: table.tabla, ...constraint })),
);
const isForeignKey = (constraint) => constraint.definicion.startsWith('FOREIGN KEY');
for (const constraint of [...constraints.filter((c) => !isForeignKey(c)), ...constraints.filter(isForeignKey)]) {
  emit(
    `alter table public.${quoteIdent(constraint.table)} add constraint ${quoteIdent(constraint.nombre)} ${constraint.definicion}`,
  );
}

// 2. Índices que no son de una restricción (esos ya se crearon arriba).
const constraintNames = new Set(constraints.map((constraint) => constraint.nombre));
for (const index of schema.indices) {
  if (!constraintNames.has(index.indice)) emit(index.definicion);
}

// 3. RLS.
for (const table of schema.tablas) {
  if (table.rls) emit(`alter table public.${quoteIdent(table.tabla)} enable row level security`);
  if (table.rls_forzado) emit(`alter table public.${quoteIdent(table.tabla)} force row level security`);
}

// 3b. Permisos de anon y authenticated sobre cada tabla, como en producción:
//     primero se quitan los de por defecto y después se dan los de la foto.
//     MAINTAIN se omite: no existe antes de Postgres 17 y no tiene que ver con RLS.
const TABLE_GRANT_ROLES = ['anon', 'authenticated'];
if (Array.isArray(schema.permisos_tablas)) {
  for (const table of schema.tablas) {
    emit(`revoke all on public.${quoteIdent(table.tabla)} from ${TABLE_GRANT_ROLES.join(', ')}`);
  }
  for (const grant of schema.permisos_tablas) {
    if (!TABLE_GRANT_ROLES.includes(grant.rol)) continue;
    const privileges = grant.privilegios
      .split(',')
      .map((privilege) => privilege.trim())
      .filter((privilege) => privilege && privilege !== 'MAINTAIN');
    if (privileges.length === 0) continue;
    emit(`grant ${privileges.join(', ')} on public.${quoteIdent(grant.tabla)} to ${grant.rol}`);
  }
}

// 4. Funciones, con sus permisos de ejecución tal como están en producción.
const roleNames = ['public', 'anon', 'authenticated', 'service_role'];
for (const fn of schema.funciones) {
  out.push(fn.definicion.trim().replace(/\r\n/g, '\n') + ';');
  if (fn.permisos) {
    const signature = `public.${quoteIdent(fn.funcion)}(${fn.argumentos.replace(/ DEFAULT [^,]+/g, '')})`;
    emit(`revoke all on function ${signature} from ${roleNames.join(', ')}`);
    const granted = fn.permisos
      .replace(/[{}]/g, '')
      .split(',')
      .map((entry) => entry.split('=')[0] || 'public')
      .filter((role) => roleNames.includes(role));
    if (granted.length > 0) emit(`grant execute on function ${signature} to ${granted.join(', ')}`);
  }
}

// 5. Triggers.
for (const trigger of schema.triggers) {
  const target = qualified(trigger.tabla);
  emit(trigger.definicion.replace(/ ON [^\s]+ /, ` ON ${target} `));
}

// 6. Políticas de public y de storage.objects.
for (const policy of schema.politicas) {
  const parts = [
    `create policy ${quoteIdent(policy.politica)} on ${policy.esquema}.${quoteIdent(policy.tabla)}`,
    `as ${policy.tipo.toLowerCase()}`,
    `for ${policy.comando.toLowerCase()}`,
    `to ${policy.roles.join(', ')}`,
  ];
  if (policy.using) parts.push(`using (${policy.using})`);
  if (policy.with_check) parts.push(`with check (${policy.with_check})`);
  emit(parts.join(' '));
}

// 7. Buckets de Storage.
for (const bucket of schema.buckets) {
  const types = bucket.tipos_permitidos ? `array[${bucket.tipos_permitidos.map((t) => `'${t}'`).join(', ')}]` : 'null';
  emit(
    `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('${bucket.bucket}', '${bucket.bucket}', ${bucket.publico}, ${bucket.limite_bytes ?? 'null'}, ${types})`,
  );
}

out.push('reset check_function_bodies;');
process.stdout.write(`${out.join('\n\n')}\n`);
