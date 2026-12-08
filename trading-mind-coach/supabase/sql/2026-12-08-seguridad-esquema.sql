-- ============================================================
-- Seguridad del esquema (auditoría del backend, 8 de diciembre de 2026)
-- ============================================================
-- Qué hace y por qué:
--   1. Quita los tres triggers de `operations` que llamaban por HTTP a las
--      Edge Functions de la IA ya eliminada (`evaluador-reglas`,
--      `generar-embeddings`, `omega-coach`). Tenían escrita la llave
--      `service_role` en su definición: quien viera el esquema obtenía
--      acceso total a la base sin RLS. Además hacían 3 llamadas por cada
--      operación guardada. DESPUÉS de aplicar esto hay que ROTAR la llave
--      (ver docs/OPERACIONES.md §7).
--   2. Pasa el bucket `journal-screenshots` a privado. Era público: con la
--      ruta cualquiera veía una captura sin iniciar sesión. La app ya usa
--      URL firmadas (createSignedUrl), así que no cambia nada para el
--      usuario. Se le pone límite de 10 MB y solo imágenes (sin SVG,
--      que puede llevar scripts).
--   3. Deja que quien recibe un journal compartido pueda firmar sus
--      capturas (antes solo funcionaba mientras duraba la URL guardada).
--   4. Agrega la política `delete` que le faltaba a
--      `core_mission_completions`: sin ella el borrado de
--      `replaceSetupMissionCompletions` no borraba nada y el sello fallaba
--      por clave duplicada.
--   5. Crea `find_profile_by_email`, para buscar amigos por correo EXACTO
--      sin poder leer la tabla `profiles` completa (se cierra en el
--      archivo 2026-12-08-limitar-lectura-profiles.sql).
--
-- Se puede correr más de una vez. Va en una transacción: si algo falla,
-- no queda nada a medias.
-- ============================================================

begin;

-- 1) Triggers con la llave service_role ----------------------------------
drop trigger if exists "Filtro_Omega_Reglas" on public.operations;
drop trigger if exists "Memoria_Omega" on public.operations;
drop trigger if exists "Omega_Coach_Evaluador" on public.operations;

-- 2) Bucket de capturas privado, con límites ------------------------------
update storage.buckets
set public = false,
    file_size_limit = 10485760, -- 10 MB
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']
where id = 'journal-screenshots';

-- 3) Quien recibe un journal compartido puede leer sus capturas ----------
--    Ruta de cada captura: <user_id>/<entry_date>/...  (ver uploadScreenshot)
drop policy if exists "shared screenshots readable by recipient" on storage.objects;
create policy "shared screenshots readable by recipient" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'journal-screenshots'
    and exists (
      select 1
      from public.journal_entries je
      join public.journal_shares js on js.journal_entry_id = je.id
      where je.user_id::text = (storage.foldername(name))[1]
        and je.entry_date::text = (storage.foldername(name))[2]
        and js.to_user = (select auth.uid())
    )
  );

-- 4) Borrar las propias misiones completadas ------------------------------
drop policy if exists "delete own core_mission_completions" on public.core_mission_completions;
create policy "delete own core_mission_completions" on public.core_mission_completions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 5) Búsqueda de perfil por correo exacto ---------------------------------
create or replace function public.find_profile_by_email(p_email text)
returns table (id uuid, email text, display_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.email, p.display_name
  from public.profiles p
  where auth.uid() is not null
    and lower(p.email) = lower(trim(p_email))
  limit 1;
$$;

revoke all on function public.find_profile_by_email(text) from public, anon;
grant execute on function public.find_profile_by_email(text) to authenticated;

commit;
