-- RLS automático en las tablas nuevas de public, igual en todos los entornos.
--
-- Por qué: Staging (omega-staging) traía de Supabase la función rls_auto_enable
-- y el trigger de evento ensure_rls, que activan RLS solo en cada tabla nueva
-- de public; producción no los tenía y las migraciones tampoco. Así, una
-- migración que olvidara «enable row level security» se veía bien en Staging
-- y dejaba la tabla abierta en producción (se vio al aplicar el PR 76).
-- Con esta migración la red de seguridad (la recomienda Supabase: docs
-- «Event Triggers») está en los tres entornos (producción, Staging y la base
-- del CI), que así se portan igual (ADR 0010).
--
-- La red no reemplaza la regla: toda migración que crea una tabla sigue
-- activando RLS y creando sus políticas de forma explícita. Lo comprueba el
-- CI con supabase/tests/migracionesRls.mjs. Con la red, un olvido deja la
-- tabla cerrada (RLS sin políticas: nadie la lee) en vez de abierta.
--
-- Falla cerrado, como la versión de Supabase: si no puede activar RLS en una
-- tabla nueva de public, la creación de esa tabla falla entera en vez de
-- dejarla abierta.
--
-- En Staging reemplaza la versión que puso Supabase por esta; en producción
-- la crea. Se puede correr más de una vez. Solo el rol postgres puede crear
-- triggers de evento en Supabase (extensión supautils): db push corre como
-- postgres.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  cmd record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    -- Solo public: es el esquema que expone la API de datos. Las tablas
    -- temporales (pg_temp_N) y las de auth/storage quedan como están.
    if cmd.schema_name = 'public' then
      execute format('alter table if exists %s enable row level security', cmd.object_identity);
      raise log 'rls_auto_enable: RLS activado en %', cmd.object_identity;
    end if;
  end loop;
end;
$$;

-- Nadie la llama directo: solo la dispara el trigger de evento (que no mira
-- el permiso EXECUTE). Se quita el que dan por defecto los privilegios del
-- proyecto, también a service_role: en Staging la función ya existía sin ese
-- permiso (create or replace conserva los permisos), y así los tres entornos
-- quedan iguales.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated, service_role;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();
