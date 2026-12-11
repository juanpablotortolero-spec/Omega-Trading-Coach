-- 2026-12-10 — Calcular auth.uid() una sola vez por consulta en las políticas
-- de Storage (auditoría, punto R5, tercera parte).
--
-- Qué hace: lo mismo que 2026-12-10-rls-auth-uid-una-vez.sql, pero para las
-- políticas de storage.objects (buckets journal-screenshots y agora-files):
-- cambia auth.uid() / auth.role() a secas por (select auth.uid()) /
-- (select auth.role()). No cambia quién puede ver, subir o borrar archivos.
--
-- Por qué: cada vez que se listan o leen archivos, Postgres revisa la
-- política en cada fila de storage.objects, que guarda los archivos de TODOS
-- los usuarios. Envuelto en un select, auth.uid() se calcula una vez por
-- consulta. Es la recomendación de Supabase.
--
-- Cómo: lee las políticas vivas de storage.objects (pg_policies) y las
-- reescribe con "alter policy", que conserva nombre, tipo, comando y roles.
-- Si el rol del SQL Editor no pudiera alterarlas, el script falla y no
-- cambia nada (todo corre en una transacción). Ya se pudo crear una política
-- en storage.objects con 2026-12-08-seguridad-esquema.sql, así que no se
-- espera ese error.
--
-- Seguro de repetir: las llamadas ya envueltas se dejan igual.
--
-- Aplicarlo en horario de poco uso: "alter policy" bloquea storage.objects
-- (subir y ver capturas) hasta que termina, menos de un segundo.
--
-- Antes de aplicarlo (solo lectura), guardar la salida como respaldo:
--   select policyname, cmd, qual, with_check from pg_policies
--   where schemaname = 'storage' and tablename = 'objects' order by 1;
--
-- Las que va a cambiar (solo lectura; hoy deberían ser 10):
--   select policyname, cmd from pg_policies
--   where schemaname = 'storage' and tablename = 'objects'
--     and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''),
--           'SELECT auth\.(uid|role)\(\) AS (uid|role)', '', 'g') ~ 'auth\.(uid|role)\(\)'
--   order by 1;
--
-- Después (solo lectura), tiene que dar 0:
--   select count(*) from pg_policies
--   where schemaname = 'storage' and tablename = 'objects'
--     and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''),
--           'SELECT auth\.(uid|role)\(\) AS (uid|role)', '', 'g') ~ 'auth\.(uid|role)\(\)';
--
-- Límite conocido: el reemplazo es de texto; un 'auth.uid()' dentro de un
-- literal también se cambiaría. Hoy ninguna política de Storage tiene eso.
--
-- Nota: hay pares de políticas repetidas para journal-screenshots (por
-- ejemplo "own screenshots read" y "users view their own screenshots") con la
-- misma condición. No hacen daño; se dejan porque borrarlas es otra decisión.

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
    select policyname, qual, with_check
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'auth\.(uid|role)\(\)'
  loop
    if pg_temp.envolver_auth(coalesce(p.qual, '')) = coalesce(p.qual, '')
       and pg_temp.envolver_auth(coalesce(p.with_check, '')) = coalesce(p.with_check, '') then
      continue; -- ya estaba envuelta
    end if;

    v_sql := format('alter policy %I on storage.objects', p.policyname);
    if p.qual is not null then
      v_sql := v_sql || format(' using (%s)', pg_temp.envolver_auth(p.qual));
    end if;
    if p.with_check is not null then
      v_sql := v_sql || format(' with check (%s)', pg_temp.envolver_auth(p.with_check));
    end if;

    execute v_sql;
    v_cambiadas := v_cambiadas + 1;
  end loop;

  raise notice 'Políticas de Storage reescritas: %', v_cambiadas;
end;
$$;
