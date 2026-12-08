-- 2026-12-08 · Quitar la tabla broker_connections y la función has_broker_connection
--
-- Por qué: desde diciembre de 2026 Omega no se conecta con brokers (PR #7). Las
-- operaciones se cargan a mano. La tabla broker_connections guardaba las
-- credenciales de Tradovate (usuario, contraseña, cid, sec) SIN cifrar, y ya
-- nada en la app la lee ni la escribe. Las Edge Functions que la usaban
-- (tradovate-connect, tradovate-sync) ya se borraron de Supabase. Guardar
-- contraseñas que no se usan es solo riesgo.
--
-- Qué NO toca: las columnas operations.broker_source y operations.is_auto_synced
-- se quedan, porque hay operaciones viejas importadas que las usan y la app
-- todavía muestra la etiqueta "Sincronizado".
--
-- Requisitos antes de correrlo:
--   1. Aprobación escrita del dueño del proyecto (CLAUDE.md, sección 6, regla 7).
--   2. Correr primero el PASO 1 (solo lectura) y revisar el resultado.
--   3. Lo aplica una persona en el SQL Editor. Claude nunca lo ejecuta.
--
-- Cómo se usa: el PASO 1 está activo y es solo lectura; correr el archivo tal
-- cual no borra nada. El PASO 2 está comentado a propósito: se descomenta y se
-- corre aparte, solo después de revisar el PASO 1 y con la aprobación del dueño.
--
-- Ojo: las funciones plpgsql/sql NO registran en pg_depend las tablas que leen.
-- Por eso el PASO 1 también busca el nombre dentro del código de las funciones.
-- Si aparece alguna (además de has_broker_connection), avisar antes de seguir.
-- El PASO 2 no usa CASCADE: si una vista, FK o política depende de la tabla,
-- el DROP falla y no se borra nada en silencio.
--
-- Nota: los backups de Supabase siguen guardando las credenciales hasta que
-- caducan. Si había filas, conviene pedir a esos usuarios que cambien su
-- contraseña de Tradovate.

-- ─────────────────────────────────────────────────────────────────────────────
-- PASO 1 · Diagnóstico (solo lectura). No muestra credenciales.
-- Se puede repetir aunque la tabla ya no exista.
-- ─────────────────────────────────────────────────────────────────────────────

-- a) ¿Existe la tabla? (null = ya no existe)
select to_regclass('public.broker_connections') as tabla;

-- b) Cuántas filas y usuarios tiene (correr solo si (a) no es null)
-- select broker, count(*) as filas, count(distinct user_id) as usuarios,
--        min(connected_at) as primera, max(connected_at) as ultima
-- from public.broker_connections
-- group by broker;

-- c) Firma real de la función (el DROP del PASO 2 usa (text): comparar)
select p.oid::regprocedure as funcion
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'has_broker_connection';

-- d) Funciones cuyo código menciona la tabla o la función
select p.oid::regprocedure as funcion
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosrc ilike '%broker_connection%';

-- e) Objetos que dependen de la tabla (vistas, FKs de otras tablas, etc.)
select d.classid::regclass as tipo, d.objid
from pg_depend d
where d.refclassid = 'pg_class'::regclass
  and d.refobjid = to_regclass('public.broker_connections')
  and d.deptype = 'n';

-- f) Políticas RLS de cualquier tabla que mencionen la función
select schemaname, tablename, policyname
from pg_policies
where coalesce(qual, '') ilike '%has_broker_connection%'
   or coalesce(with_check, '') ilike '%has_broker_connection%';

-- ─────────────────────────────────────────────────────────────────────────────
-- PASO 2 · Borrar. Descomentar y correr solo con la aprobación del dueño.
-- Es idempotente (if exists). Ajustar la firma si (c) mostró otra.
-- ─────────────────────────────────────────────────────────────────────────────
-- begin;
-- drop function if exists public.has_broker_connection(text);
-- drop table if exists public.broker_connections;
-- commit;
