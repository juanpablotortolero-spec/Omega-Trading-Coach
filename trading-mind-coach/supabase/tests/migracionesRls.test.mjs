// Tests de migracionesRls.mjs: toda tabla que una migración crea en public
// tiene que activar RLS en una migración, sin depender del trigger de evento
// ensure_rls. Se corren con node --test (job "migraciones" del CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tablasSinRls } from './migracionesRls.mjs';

const migracion = (nombre, sql) => ({ nombre, sql });

test('una tabla nueva con su enable row level security pasa', () => {
  const archivos = [
    migracion(
      '1_notas.sql',
      'create table if not exists public.notas (id uuid);\nalter table public.notas enable row level security;',
    ),
  ];
  assert.deepEqual(tablasSinRls(archivos), []);
});

test('una tabla nueva sin RLS se informa con su migración', () => {
  const archivos = [migracion('2_notas.sql', 'create table public.notas (id uuid);')];
  assert.deepEqual(tablasSinRls(archivos), ['notas (2_notas.sql)']);
});

test('acepta el formato del volcado de la CLI (comillas, mayúsculas y ONLY)', () => {
  const archivos = [
    migracion(
      '0_base.sql',
      'CREATE TABLE IF NOT EXISTS "public"."agoras" (\n "id" uuid\n);\nALTER TABLE ONLY "public"."agoras" ENABLE ROW LEVEL SECURITY;',
    ),
  ];
  assert.deepEqual(tablasSinRls(archivos), []);
});

test('el RLS puede activarse en una migración posterior', () => {
  const archivos = [
    migracion('1.sql', 'create table notas (id uuid);'),
    migracion('2.sql', 'alter table notas enable row level security;'),
  ];
  assert.deepEqual(tablasSinRls(archivos), []);
});

test('una tabla sin esquema es de public; las de otros esquemas y las temporales no cuentan', () => {
  const archivos = [
    migracion(
      '1.sql',
      [
        'create table notas (id uuid);',
        'create table storage.cosas (id uuid);',
        'create temp table ids as select 1;',
        'create temporary table ids2 (id int);',
      ].join('\n'),
    ),
  ];
  assert.deepEqual(tablasSinRls(archivos), ['notas (1.sql)']);
});

test('ignora tablas creadas dentro de comentarios', () => {
  const archivos = [
    migracion('1.sql', '-- antes: create table public.vieja (id uuid);\n/* create table public.otra (id int); */'),
  ];
  assert.deepEqual(tablasSinRls(archivos), []);
});

test('disable row level security no cuenta como activarlo', () => {
  const archivos = [
    migracion('1.sql', 'create table public.notas (id uuid);\nalter table public.notas disable row level security;'),
  ];
  assert.deepEqual(tablasSinRls(archivos), ['notas (1.sql)']);
});

test('no lee «create table» dentro de textos ni de cuerpos de función', () => {
  const archivos = [
    migracion(
      '1.sql',
      [
        "create event trigger t on ddl_command_end when tag in ('CREATE TABLE', 'CREATE TABLE AS') execute function f();",
        'create function g() returns void language plpgsql as $$ begin create table public.dentro (id int); end $$;',
        'create function h() returns void language sql as $cuerpo$ create table public.otra (id int) $cuerpo$;',
      ].join('\n'),
    ),
  ];
  assert.deepEqual(tablasSinRls(archivos), []);
});

test('un enable row level security dentro de un texto no cuenta', () => {
  const archivos = [
    migracion(
      '1.sql',
      "create table public.notas (id uuid);\nselect 'alter table public.notas enable row level security';",
    ),
  ];
  assert.deepEqual(tablasSinRls(archivos), ['notas (1.sql)']);
});
