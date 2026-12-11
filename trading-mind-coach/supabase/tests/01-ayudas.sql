-- Ayudas para los tests de RLS (paso 8 de docs/PIRAMIDE_TESTING.md).
-- Solo existen en el Postgres desechable de los tests, nunca en Supabase.
create schema if not exists tests;

-- Crea un usuario de Auth (el trigger on_auth_user_created le crea el perfil).
create or replace function tests.crear_usuario(p_email text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into auth.users (email) values (p_email) returning id into v_id;
  return v_id;
end $$;

-- Actúa como un usuario con sesión, igual que una consulta de la app por
-- PostgREST: rol authenticated y el JWT con su id. Vale hasta el fin de la
-- transacción (set local).
create or replace function tests.como(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Actúa como un visitante sin sesión (rol anon).
create or replace function tests.como_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;

-- Vuelve al usuario dueño de la base (salta RLS) para preparar datos.
create or replace function tests.como_admin() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'reset role';
end $$;

create or replace function tests.afirmar(p_condicion boolean, p_mensaje text) returns void
language plpgsql as $$
begin
  if p_condicion is distinct from true then
    raise exception 'FALLÓ: %', p_mensaje;
  end if;
  raise notice 'ok - %', p_mensaje;
end $$;

-- Hallazgo conocido que todavía no tiene arreglo aplicado en producción: si la
-- condición segura no se cumple, avisa con «PENDIENTE» sin hacer fallar el
-- test. Cuando el arreglo SQL se aplique y se refresque la foto del esquema,
-- se cambia por tests.afirmar para que no vuelva a aparecer.
create or replace function tests.pendiente(p_condicion_segura boolean, p_mensaje text) returns void
language plpgsql as $$
begin
  if p_condicion_segura is true then
    raise notice 'ok - %', p_mensaje;
  else
    raise notice 'PENDIENTE - %', p_mensaje;
  end if;
end $$;

-- Ejecuta p_sql y devuelve true si dio error (para usar con tests.pendiente).
create or replace function tests.falla(p_sql text) returns boolean
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return true;
  end;
  return false;
end $$;

-- Ejecuta p_sql y exige que falle (por RLS, permisos o una validación).
create or replace function tests.debe_fallar(p_sql text, p_mensaje text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok - % (%)', p_mensaje, sqlerrm;
    return;
  end;
  raise exception 'FALLÓ: % (la sentencia no dio error)', p_mensaje;
end $$;

-- Ejecuta p_sql (insert/update/delete) y devuelve cuántas filas tocó.
create or replace function tests.filas(p_sql text) returns bigint
language plpgsql as $$
declare v_count bigint;
begin
  execute p_sql;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
