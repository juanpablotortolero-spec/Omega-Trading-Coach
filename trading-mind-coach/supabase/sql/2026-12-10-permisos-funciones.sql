-- 2026-12-10 — Quitar permisos de ejecución a funciones sin uso y a "anon"
-- (auditoría, punto N4).
--
-- Qué hace:
--   1) Funciones que la app ya no usa dejan de poder llamarse desde el
--      navegador. Hoy cualquiera puede ejecutarlas, incluso sin sesión (anon):
--        - get_friend_gamification (security definer, de Social): consulta la
--          tabla "trades", que ya no existe, así que hoy solo da error. Nadie
--          la llama desde la app.
--        - match_trades y match_user_rule_chunks: búsquedas por embeddings de
--          la IA que se quitó.
--      No se borran (CLAUDE.md §6.7: borrar necesita aprobación del dueño).
--      Para volver atrás: grant execute on function ... to authenticated;
--   2) Funciones que la app usa con sesión iniciada dejan de poder llamarse
--      sin sesión: get_friend_virtus_stage, get_agora_member_virtus_stage y
--      search_agoras. Siguen igual para "authenticated". De paso, sin sesión
--      search_agoras devolvía la lista de todas las Ágoras.
--
-- Qué NO toca:
--   - is_agora_member / is_agora_owner: las usan las políticas RLS; quitar
--     permisos podría convertir un resultado vacío en un error.
--   - handle_new_user: es una función de trigger; no se puede llamar por RPC.
--   - apply_goal_progress_delta, apply_mission_progress y
--     match_trade_embeddings: ya solo las ejecuta service_role.
--
-- Cómo: busca las funciones por nombre en pg_proc (todas sus versiones), así
-- no depende de escribir bien los tipos de los argumentos. Al final comprueba
-- los permisos y, si algo quedó mal, falla y no cambia nada.
--
-- Seguro de repetir: "revoke" y "grant" no fallan si el permiso ya estaba así.
--
-- Después (solo lectura), revisar el resultado:
--   select p.oid::regprocedure as funcion,
--          has_function_privilege('anon', p.oid, 'execute') as anon,
--          has_function_privilege('authenticated', p.oid, 'execute') as authenticated
--   from pg_proc p
--   where p.pronamespace = 'public'::regnamespace and p.proname in (
--     'get_friend_gamification', 'match_trades', 'match_user_rule_chunks',
--     'get_friend_virtus_stage', 'get_agora_member_virtus_stage', 'search_agoras')
--   order by 1;
-- Esperado: anon = false en las seis; authenticated = false en las tres
-- primeras y true en get_friend_virtus_stage, get_agora_member_virtus_stage
-- y search_agoras.

do $$
declare
  f regprocedure;
  v_sin_uso text[] := array['get_friend_gamification', 'match_trades', 'match_user_rule_chunks'];
  v_con_sesion text[] := array['get_friend_virtus_stage', 'get_agora_member_virtus_stage', 'search_agoras'];
begin
  -- 1) Sin uso: nadie desde el navegador.
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = any (v_sin_uso)
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  -- 2) En uso: solo con sesión iniciada.
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = any (v_con_sesion)
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;

  -- Comprobación: si algo quedó distinto de lo esperado, se deshace todo.
  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = any (v_sin_uso || v_con_sesion)
      and has_function_privilege('anon', p.oid, 'execute')
  ) then
    raise exception 'anon todavía puede ejecutar alguna de las funciones';
  end if;
  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = any (v_sin_uso)
      and has_function_privilege('authenticated', p.oid, 'execute')
  ) then
    raise exception 'authenticated todavía puede ejecutar una función sin uso';
  end if;
  if exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = any (v_con_sesion)
      and not has_function_privilege('authenticated', p.oid, 'execute')
  ) then
    raise exception 'authenticated perdió acceso a una función que la app usa';
  end if;
end;
$$;
