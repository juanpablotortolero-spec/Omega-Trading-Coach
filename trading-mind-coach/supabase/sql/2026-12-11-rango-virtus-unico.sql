-- 2026-12-11 — Un solo cálculo del total y del rango Virtus (auditoría, punto N5).
--
-- Problema:
--   El rango de un usuario se calculaba de tres formas distintas:
--     - La app (src/lib/api.ts getVirtusTotal + src/lib/virtus.ts) suma
--       virtus_events + weekly_missions + medal_unlocks, con umbrales
--       2.500 / 7.500 / 17.500 / 37.500.
--     - get_friend_virtus_stage sumaba solo virtus_events.
--     - get_agora_member_virtus_stage sumaba virtus_events + weekly_missions.
--     Las dos funciones usaban además los umbrales viejos 501 / 1.501 /
--     3.501 / 7.000. Ejemplo: con 3.000 puntos el usuario se ve ETHOS en su
--     perfil y un amigo lo ve PRAXIS.
--
-- Qué hace:
--   1) virtus_total_points(p_user): la suma de las tres tablas, en un solo
--      lugar. Es "security invoker": llamada desde el navegador, RLS solo
--      deja sumar las filas propias (con el id de otro devuelve 0); llamada
--      desde las funciones security definer de abajo, suma las del usuario
--      pedido.
--   2) virtus_stage_for_points(p_points): los umbrales de src/lib/virtus.ts
--      (stageBadges). Si cambian allí, hay que cambiarlos aquí.
--   3) get_my_virtus_total(): el total del usuario con sesión en un solo
--      pedido. Antes la app bajaba todas las filas de las tres tablas y las
--      sumaba (3 pedidos + 1 por cada 1.000 filas; pendiente de R1).
--   4) get_friend_virtus_stage y get_agora_member_virtus_stage: mismas
--      comprobaciones de amistad y de Ágora compartida que hoy, pero usan
--      1) y 2). Siguen devolviendo solo el rango, nunca los puntos.
--
-- Qué NO cambia: los puntos guardados de nadie, quién puede llamar a cada
-- función (create or replace conserva los permisos: authenticated sí, anon
-- no, desde 2026-12-10-permisos-funciones.sql) ni las firmas que usa la app.
--
-- Orden: aplicar ANTES de mergear el PR, porque la app pasa a llamar a
-- get_my_virtus_total. Se puede correr más de una vez.
--
-- Comprobar después (con sesión de un usuario de prueba en la app o en el
-- SQL Editor con su id):
--   select public.virtus_stage_for_points(0), public.virtus_stage_for_points(2499),
--          public.virtus_stage_for_points(2500), public.virtus_stage_for_points(37500);
--   Esperado: LOGOS, LOGOS, ETHOS, OMEGA.
--
-- Para volver atrás: las definiciones anteriores de las dos funciones de
-- rango están en supabase/esquema/esquema-produccion.json.

begin;

set local lock_timeout = '5s';

-- 1) Total de puntos ---------------------------------------------------------
create or replace function public.virtus_total_points(p_user uuid)
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce((select sum(points) from public.virtus_events where user_id = p_user), 0)
       + coalesce((select sum(points) from public.weekly_missions where user_id = p_user), 0)
       + coalesce((select sum(points) from public.medal_unlocks where user_id = p_user), 0);
$$;

-- 2) Rango por puntos (mismos umbrales que src/lib/virtus.ts) ----------------
create or replace function public.virtus_stage_for_points(p_points bigint)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_points >= 37500 then 'OMEGA'
    when p_points >= 17500 then 'KAIROS'
    when p_points >= 7500 then 'PRAXIS'
    when p_points >= 2500 then 'ETHOS'
    else 'LOGOS'
  end;
$$;

-- 3) Total del usuario con sesión ---------------------------------------------
create or replace function public.get_my_virtus_total()
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select public.virtus_total_points((select auth.uid()));
$$;

-- 4) Rango que ven amigos y miembros de Ágoras --------------------------------
create or replace function public.get_friend_virtus_stage(target_user uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or target_user is null then
    return null;
  end if;

  if target_user <> v_uid and not exists (
    select 1 from public.friend_requests
    where status = 'accepted'
      and ((from_user = v_uid and to_user = target_user)
        or (from_user = target_user and to_user = v_uid))
  ) then
    return null;
  end if;

  return public.virtus_stage_for_points(public.virtus_total_points(target_user));
end;
$$;

create or replace function public.get_agora_member_virtus_stage(target_user uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or target_user is null then
    return null;
  end if;

  if not exists (
    select 1 from public.agora_members m1
    join public.agora_members m2 on m1.agora_id = m2.agora_id
    where m1.user_id = v_uid and m2.user_id = target_user
  ) then
    return null;
  end if;

  return public.virtus_stage_for_points(public.virtus_total_points(target_user));
end;
$$;

-- Permisos de las funciones nuevas: solo usuarios con sesión. Las de rango
-- conservan los suyos.
revoke all on function public.virtus_total_points(uuid) from public, anon;
revoke all on function public.virtus_stage_for_points(bigint) from public, anon;
revoke all on function public.get_my_virtus_total() from public, anon;
grant execute on function public.virtus_total_points(uuid) to authenticated;
grant execute on function public.virtus_stage_for_points(bigint) to authenticated;
grant execute on function public.get_my_virtus_total() to authenticated;

commit;
