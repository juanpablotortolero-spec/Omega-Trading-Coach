-- ============================================================
-- Exportar el esquema real de producción (SOLO LECTURA)
-- ============================================================
-- Qué hace: lee el catálogo de Postgres y devuelve UNA fila con UNA
-- columna (`esquema`) que trae, en JSON, todo lo que define la base:
-- tablas y columnas, restricciones, RLS, políticas (public y storage),
-- funciones RPC con su código, triggers, índices, vistas, enums,
-- permisos de anon/authenticated, buckets, tablas en Realtime,
-- triggers de evento propios y extensiones.
--
-- Por qué: el repo solo tenía el SQL de unas pocas tablas; el resto
-- existe únicamente en producción y no se podía revisar en un PR
-- (hallazgo C2 de la auditoría del backend, diciembre de 2026).
--
-- Es seguro: solo hace SELECT sobre el catálogo. No lee filas de
-- usuarios ni cambia nada. Se puede correr las veces que haga falta.
-- Tapa los JWT (eyJ...) y los encabezados *secret que aparezcan dentro
-- de funciones y triggers, para que el JSON se pueda subir a Git.
--
-- Cómo usarlo (ver docs/OPERACIONES.md, «Exportar el esquema»):
--   1. Pegar este archivo completo en el SQL Editor de Supabase y Run.
--   2. Copiar el valor de la celda `esquema` y guardarlo como
--      trading-mind-coach/supabase/esquema/esquema-produccion.json
-- ============================================================

with
tablas as (
  select n.nspname as esquema, c.relname as tabla, c.oid,
         c.relrowsecurity as rls, c.relforcerowsecurity as rls_forzado
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
),
funciones as (
  select p.oid, p.proname, n.nspname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind in ('f', 'p')
    -- deja fuera las funciones que trae una extensión (pgvector, etc.)
    and not exists (
      select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
    )
)
select jsonb_pretty(jsonb_build_object(
  'exportado_en', now(),
  'postgres', current_setting('server_version'),

  'tablas', (
    select jsonb_agg(jsonb_build_object(
      'tabla', t.tabla,
      'rls', t.rls,
      'rls_forzado', t.rls_forzado,
      'columnas', (
        select jsonb_agg(jsonb_build_object(
          'columna', a.attname,
          'tipo', format_type(a.atttypid, a.atttypmod),
          'not_null', a.attnotnull,
          'default', pg_get_expr(d.adbin, d.adrelid)
        ) order by a.attnum)
        from pg_attribute a
        left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      ),
      'restricciones', (
        select jsonb_agg(jsonb_build_object(
          'nombre', co.conname,
          'definicion', pg_get_constraintdef(co.oid)
        ) order by co.conname)
        from pg_constraint co
        where co.conrelid = t.oid
      )
    ) order by t.tabla)
    from tablas t
  ),

  'politicas', (
    select jsonb_agg(jsonb_build_object(
      'esquema', pol.schemaname,
      'tabla', pol.tablename,
      'politica', pol.policyname,
      'tipo', pol.permissive,
      'comando', pol.cmd,
      'roles', pol.roles,
      'using', pol.qual,
      'with_check', pol.with_check
    ) order by pol.schemaname, pol.tablename, pol.policyname)
    from pg_policies pol
    where pol.schemaname in ('public', 'storage')
  ),

  'funciones', (
    select jsonb_agg(jsonb_build_object(
      'funcion', f.proname,
      'argumentos', pg_get_function_identity_arguments(f.oid),
      'security_definer', p.prosecdef,
      'config', p.proconfig,
      'permisos', p.proacl::text,
      'definicion', regexp_replace(regexp_replace(pg_get_functiondef(f.oid), 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '<JWT-REDACTADO>', 'g'), '(secret"\s*:\s*")[^"]+', '\1<REDACTADO>', 'gi')
    ) order by f.proname)
    from funciones f
    join pg_proc p on p.oid = f.oid
  ),

  'triggers', (
    select jsonb_agg(jsonb_build_object(
      'tabla', n.nspname || '.' || c.relname,
      'trigger', tg.tgname,
      'definicion', regexp_replace(regexp_replace(pg_get_triggerdef(tg.oid), 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '<JWT-REDACTADO>', 'g'), '(secret"\s*:\s*")[^"]+', '\1<REDACTADO>', 'gi')
    ) order by n.nspname, c.relname, tg.tgname)
    from pg_trigger tg
    join pg_class c on c.oid = tg.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not tg.tgisinternal
      and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))
  ),

  'indices', (
    select jsonb_agg(jsonb_build_object(
      'tabla', i.tablename,
      'indice', i.indexname,
      'definicion', i.indexdef
    ) order by i.tablename, i.indexname)
    from pg_indexes i
    where i.schemaname = 'public'
  ),

  'vistas', (
    select jsonb_agg(jsonb_build_object(
      'vista', v.viewname,
      'definicion', v.definition
    ) order by v.viewname)
    from pg_views v
    where v.schemaname = 'public'
  ),

  'enums', (
    select jsonb_agg(jsonb_build_object(
      'tipo', ty.typname,
      'valores', (
        select jsonb_agg(e.enumlabel order by e.enumsortorder)
        from pg_enum e where e.enumtypid = ty.oid
      )
    ) order by ty.typname)
    from pg_type ty
    join pg_namespace n on n.oid = ty.typnamespace
    where n.nspname = 'public' and ty.typtype = 'e'
  ),

  'permisos_tablas', (
    -- Se lee de pg_class.relacl y no de information_schema, porque esa vista
    -- solo muestra los permisos de los roles a los que pertenece quien consulta.
    select jsonb_agg(jsonb_build_object(
      'tabla', c.relname,
      'rol', acl.grantee::regrole::text,
      'privilegios', acl.privilegios
    ) order by c.relname, acl.grantee::regrole::text)
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral (
      select a.grantee, string_agg(a.privilege_type, ', ' order by a.privilege_type) as privilegios
      from aclexplode(c.relacl) a
      where a.grantee in ('anon'::regrole, 'authenticated'::regrole)
      group by a.grantee
    ) acl
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v')
  ),

  'buckets', (
    select jsonb_agg(jsonb_build_object(
      'bucket', b.id,
      'publico', b.public,
      'limite_bytes', b.file_size_limit,
      'tipos_permitidos', b.allowed_mime_types
    ) order by b.id)
    from storage.buckets b
  ),

  'realtime', (
    select jsonb_agg(pt.schemaname || '.' || pt.tablename order by pt.tablename)
    from pg_publication_tables pt
    where pt.pubname = 'supabase_realtime'
  ),

  -- Triggers de evento cuya función está en public (ensure_rls). Los de
  -- Supabase (pgrst_*, graphql, pg_net…) usan funciones de otros esquemas y
  -- quedan fuera.
  'eventos', (
    select jsonb_agg(jsonb_build_object(
      'evento', e.evtname,
      'cuando', e.evtevent,
      'funcion', p.proname,
      'etiquetas', e.evttags,
      'activo', e.evtenabled
    ) order by e.evtname)
    from pg_event_trigger e
    join pg_proc p on p.oid = e.evtfoid
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  ),

  'extensiones', (
    select jsonb_agg(jsonb_build_object('extension', x.extname, 'version', x.extversion) order by x.extname)
    from pg_extension x
  )
)) as esquema;
