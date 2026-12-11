-- 2026-12-10 — Borrar los restos de la IA en la base (auditoría, punto B6).
--
-- Las dos tablas están vacías: 0 filas cada una, consultado en solo lectura
-- el 10/12/2026. Por eso no aplica CLAUDE.md §6.7 (borrar tablas CON datos
-- necesita al dueño). Igual conviene repetir el conteo de abajo antes de
-- aplicar: si alguna tiene filas, no aplicar y avisar.
--
-- Qué borra:
--   - Tablas trade_embeddings y user_rule_chunks: guardaban los "embeddings"
--     (vectores) que usaba la IA para buscar operaciones y reglas parecidas.
--     La app no las lee ni las escribe desde que se quitó la IA (sept. 2026),
--     y desde la auditoría tampoco las llena ningún trigger.
--   - Funciones match_trades, match_user_rule_chunks y match_trade_embeddings
--     (búsquedas sobre esas tablas) y get_friend_gamification (consulta la
--     tabla "trades", que ya no existe: hoy solo da error). Desde el PR #23
--     nadie puede llamarlas desde el navegador.
--
-- Qué NO toca:
--   - La extensión "vector": dejarla no cuesta nada y quitarla es otro paso.
--   - ai_missions: el nombre es heredado, pero la tabla la usan las misiones
--     por reglas. Renombrarla obligaría a cambiar la app en el mismo instante.
--
-- Por qué se borra en vez de dejarlo: tablas y funciones sin uso son
-- superficie que hay que revisar en cada auditoría y confunden al leer el
-- esquema.
--
-- Antes (solo lectura), las dos deben dar 0:
--   select count(*) from public.trade_embeddings;
--   select count(*) from public.user_rule_chunks;
--
-- Cómo: todo en una transacción (el SQL Editor la abre solo). "drop" sin
-- "cascade": si algo que no conocemos depende de estas tablas o funciones,
-- falla y no borra nada. Se puede correr más de una vez ("if exists").
--
-- Después (solo lectura), debe devolver 0 filas:
--   select relname from pg_class
--   where relnamespace = 'public'::regnamespace
--     and relname in ('trade_embeddings', 'user_rule_chunks')
--   union all
--   select proname from pg_proc
--   where pronamespace = 'public'::regnamespace
--     and proname in ('match_trades', 'match_user_rule_chunks',
--                     'match_trade_embeddings', 'get_friend_gamification');

set local lock_timeout = '5s';

do $$
declare
  f regprocedure;
  v_filas bigint;
begin
  -- Si alguna tabla tiene filas, no se borra nada (CLAUDE.md §6.7).
  if to_regclass('public.trade_embeddings') is not null then
    execute 'select count(*) from public.trade_embeddings' into v_filas;
    if v_filas > 0 then
      raise exception 'trade_embeddings tiene % filas: no se borra nada', v_filas;
    end if;
  end if;
  if to_regclass('public.user_rule_chunks') is not null then
    execute 'select count(*) from public.user_rule_chunks' into v_filas;
    if v_filas > 0 then
      raise exception 'user_rule_chunks tiene % filas: no se borra nada', v_filas;
    end if;
  end if;

  -- Funciones primero: algunas leen las tablas. Se buscan por nombre en
  -- pg_proc (todas sus versiones) para no depender de escribir el tipo
  -- "vector" de los argumentos.
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('match_trades', 'match_user_rule_chunks',
                        'match_trade_embeddings', 'get_friend_gamification')
  loop
    execute format('drop function %s', f);
  end loop;
end;
$$;

drop table if exists public.trade_embeddings;
drop table if exists public.user_rule_chunks;
