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
-- Se puede correr más de una vez (if exists). No usa CASCADE a propósito: si
-- alguna política, vista o función depende de la tabla o de la función, el
-- DROP falla y no se borra nada en silencio. En ese caso, avisar antes de seguir.

-- ─────────────────────────────────────────────────────────────────────────────
-- PASO 1 · Diagnóstico (solo lectura). No muestra credenciales.
-- ─────────────────────────────────────────────────────────────────────────────
-- select broker, count(*) as filas, count(distinct user_id) as usuarios,
--        min(connected_at) as primera, max(connected_at) as ultima
-- from public.broker_connections
-- group by broker;
--
-- -- ¿Algo depende de la tabla o de la función?
-- select classid::regclass as tipo, objid, deptype
-- from pg_depend
-- where refobjid = 'public.broker_connections'::regclass
--   and deptype = 'n';
--
-- select p.oid::regprocedure as funcion
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname = 'has_broker_connection';

-- ─────────────────────────────────────────────────────────────────────────────
-- PASO 2 · Borrar (solo con la aprobación del dueño)
-- ─────────────────────────────────────────────────────────────────────────────
begin;

drop function if exists public.has_broker_connection(text);
drop table if exists public.broker_connections;

commit;
