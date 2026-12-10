-- 2026-12-10 — Calcular auth.uid() una sola vez por consulta en las políticas RLS
-- (auditoría, punto R5, segunda parte).
--
-- Qué hace: en cada política del esquema public que llama a auth.uid() o
-- auth.role() "a secas", cambia la llamada por (select auth.uid()) /
-- (select auth.role()). No cambia quién puede leer o escribir qué: la
-- condición es exactamente la misma.
--
-- Por qué: escrito a secas, Postgres vuelve a llamar a auth.uid() por cada
-- fila que revisa. Envuelto en un select, lo calcula una vez por consulta y
-- reutiliza el resultado (es la recomendación de Supabase para RLS). Con
-- tablas grandes, la diferencia es de órdenes de magnitud.
--
-- Cómo: lee las políticas tal como están HOY en la base (pg_policies) y las
-- reescribe con "alter policy", que conserva nombre, tipo (permisiva o
-- restrictiva), comando y roles. Por eso no depende de la foto del esquema
-- del repo, que puede estar desactualizada.
--
-- Seguro de repetir: las llamadas ya envueltas aparecen en pg_policies como
-- "( SELECT auth.uid() AS uid)" y se dejan igual; una segunda corrida no
-- encuentra nada que cambiar.
--
-- No toca las políticas de Storage (storage.objects): su dueño es otro rol y
-- "alter policy" fallaría. Se pueden revisar aparte.
--
-- Aplicarlo en horario de poco uso: cada "alter policy" bloquea su tabla
-- (lecturas incluidas) hasta que termina el script, unos segundos.
--
-- Antes de aplicarlo (solo lectura):
--   1) Guardar la salida de esta consulta: es la copia para volver atrás a
--      mano si algo sale raro.
--        select tablename, policyname, qual, with_check from pg_policies
--        where schemaname = 'public' order by 1, 2;
--   2) Tiene que dar 0 filas. Si una tabla no es de "postgres", el script
--      falla y no cambia nada; avisar antes de seguir.
--        select tablename, tableowner from pg_tables
--        where schemaname = 'public' and tableowner <> 'postgres';
--   3) Las políticas que va a cambiar (las ya envueltas no salen):
--        select tablename, policyname, cmd from pg_policies
--        where schemaname = 'public'
--          and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''),
--                'SELECT auth\.(uid|role)\(\) AS (uid|role)', '', 'g') ~ 'auth\.(uid|role)\(\)'
--        order by 1, 2;
--
-- Límite conocido: el reemplazo es de texto. Si una política tuviera el texto
-- 'auth.uid()' dentro de un literal, también se cambiaría. Hoy no hay ninguna
-- así (revisado en la foto del esquema y en los .sql del 8 y 9 de diciembre).
--
-- Después (solo lectura), tiene que dar 0:
--   select count(*) from pg_policies
--   where schemaname = 'public'
--     and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''),
--           'SELECT auth\.(uid|role)\(\) AS (uid|role)', '', 'g') ~ 'auth\.(uid|role)\(\)';

-- "set local": solo para esta transacción, no queda puesto en la conexión.
set local lock_timeout = '2s';

create or replace function pg_temp.envolver_auth(expr text)
returns text
language sql
immutable
as $$
  -- 1) Protege las llamadas que ya están envueltas, 2) envuelve las demás,
  -- 3) restaura las protegidas. Así no queda (select (select auth.uid())).
  select replace(replace(
    regexp_replace(
      replace(replace(expr,
        'SELECT auth.uid() AS uid', 'SELECT __AUTH_UID__ AS uid'),
        'SELECT auth.role() AS role', 'SELECT __AUTH_ROLE__ AS role'),
      'auth\.(uid|role)\(\)', '(select auth.\1())', 'g'),
    '__AUTH_UID__', 'auth.uid()'),
    '__AUTH_ROLE__', 'auth.role()');
$$;

do $$
declare
  p record;
  v_sql text;
  v_cambiadas integer := 0;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'auth\.(uid|role)\(\)'
  loop
    if pg_temp.envolver_auth(coalesce(p.qual, '')) = coalesce(p.qual, '')
       and pg_temp.envolver_auth(coalesce(p.with_check, '')) = coalesce(p.with_check, '') then
      continue; -- ya estaba envuelta
    end if;

    v_sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if p.qual is not null then
      v_sql := v_sql || format(' using (%s)', pg_temp.envolver_auth(p.qual));
    end if;
    if p.with_check is not null then
      v_sql := v_sql || format(' with check (%s)', pg_temp.envolver_auth(p.with_check));
    end if;

    execute v_sql;
    v_cambiadas := v_cambiadas + 1;
  end loop;

  raise notice 'Políticas reescritas: %', v_cambiadas;
end;
$$;
