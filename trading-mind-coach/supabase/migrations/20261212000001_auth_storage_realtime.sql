-- Lo que `supabase db dump` no copia del esquema de producción: la CLI ignora
-- los esquemas auth y storage y la publicación de Realtime. Sin esto, una base
-- nueva (Staging o la del CI) quedaría sin buckets, sin las políticas de las
-- capturas y archivos de Ágoras, sin el trigger que crea el perfil al
-- registrarse y sin la barra de Ataraxia en vivo.
--
-- Copiado tal cual de supabase/esquema/esquema-produccion.json (foto del
-- 2026-12-12). Se puede correr más de una vez. En producción ya existe todo:
-- esta migración se marca como aplicada allí con `migration repair`, no se corre.
--
-- Las tablas de public dentro de las políticas van con su esquema: la foto las
-- muestra sin él porque public estaba en el search_path al exportarla.
--
-- Ojo: storage.objects tiene políticas repetidas (por ejemplo "own screenshots
-- read" y "users view their own screenshots" dicen lo mismo). Se copian igual
-- para que Staging sea idéntico a producción; limpiarlas es otra tarea.


-- 1. Buckets de Storage.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agora-files', 'agora-files', false, 26214400, null)
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('journal-screenshots', 'journal-screenshots', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;


-- 2. Políticas de storage.objects.

drop policy if exists "agora_files_storage_admin_delete" on storage."objects";
create policy "agora_files_storage_admin_delete" on storage."objects"
  as permissive for delete to public
  using (((bucket_id = 'agora-files'::text) AND (((storage.foldername(name))[1])::uuid IN ( SELECT agora_members.agora_id
   FROM public.agora_members
  WHERE ((agora_members.user_id = ( SELECT auth.uid() AS uid)) AND (agora_members.role = 'admin'::text))))));

drop policy if exists "agora_files_storage_delete" on storage."objects";
create policy "agora_files_storage_delete" on storage."objects"
  as permissive for delete to public
  using (((bucket_id = 'agora-files'::text) AND ((owner = ( SELECT auth.uid() AS uid)) OR (((storage.foldername(name))[1])::uuid IN ( SELECT agoras.id
   FROM public.agoras
  WHERE (agoras.owner_id = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "agora_files_storage_insert" on storage."objects";
create policy "agora_files_storage_insert" on storage."objects"
  as permissive for insert to public
  with check (((bucket_id = 'agora-files'::text) AND (((storage.foldername(name))[1])::uuid IN ( SELECT agora_members.agora_id
   FROM public.agora_members
  WHERE (agora_members.user_id = ( SELECT auth.uid() AS uid))))));

drop policy if exists "agora_files_storage_select" on storage."objects";
create policy "agora_files_storage_select" on storage."objects"
  as permissive for select to public
  using (((bucket_id = 'agora-files'::text) AND (((storage.foldername(name))[1])::uuid IN ( SELECT agora_members.agora_id
   FROM public.agora_members
  WHERE (agora_members.user_id = ( SELECT auth.uid() AS uid))))));

drop policy if exists "own screenshots delete" on storage."objects";
create policy "own screenshots delete" on storage."objects"
  as permissive for delete to public
  using (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "own screenshots insert" on storage."objects";
create policy "own screenshots insert" on storage."objects"
  as permissive for insert to public
  with check (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "own screenshots read" on storage."objects";
create policy "own screenshots read" on storage."objects"
  as permissive for select to public
  using (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "shared screenshots readable by recipient" on storage."objects";
create policy "shared screenshots readable by recipient" on storage."objects"
  as permissive for select to authenticated
  using (((bucket_id = 'journal-screenshots'::text) AND (EXISTS ( SELECT 1
   FROM (public.journal_entries je
     JOIN public.journal_shares js ON ((js.journal_entry_id = je.id)))
  WHERE (((je.user_id)::text = (storage.foldername(objects.name))[1]) AND ((je.entry_date)::text = (storage.foldername(objects.name))[2]) AND (js.to_user = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "users delete their own screenshots" on storage."objects";
create policy "users delete their own screenshots" on storage."objects"
  as permissive for delete to public
  using (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "users upload their own screenshots" on storage."objects";
create policy "users upload their own screenshots" on storage."objects"
  as permissive for insert to public
  with check (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "users view their own screenshots" on storage."objects";
create policy "users view their own screenshots" on storage."objects"
  as permissive for select to public
  using (((bucket_id = 'journal-screenshots'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));


-- 3. Tablas en la publicación de Realtime (la barra de Ataraxia escucha post_session_responses).

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'post_session_responses'
  ) then
    alter publication supabase_realtime add table public."post_session_responses";
  end if;
end $$;


-- 4. Triggers sobre auth.users (crean el perfil del usuario nuevo).

drop trigger if exists "on_auth_user_created" on auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
