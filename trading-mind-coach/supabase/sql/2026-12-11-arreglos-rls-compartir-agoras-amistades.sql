-- 2026-12-11 — Arreglos de RLS que encontraron los tests del paso 8
-- (trading-mind-coach/supabase/tests/, docs/TESTING.md «Hallazgos del 11/12/2026»).
--
-- Problemas:
--   1) Compartir un journal da error. La política de insert de journal_shares
--      lee journal_entries, y la política «shared entries readable by
--      recipient» de journal_entries vuelve a leer journal_shares. Postgres
--      corta ese ciclo con «infinite recursion detected in policy for
--      relation journal_shares» (42P17).
--   2) Ágoras: agora_members_admin_insert y agora_members_admin_delete leen
--      agora_members desde una política de agora_members: mismo error. Nadie
--      puede sumar miembros (la dueña al crear el Ágora, ni al aceptar una
--      solicitud) ni salir de un Ágora.
--   3) Rechazar una amistad da error: la app guarda status = 'rejected' y la
--      restricción solo admite 'pending', 'accepted' y 'declined'.
--   4) La política de insert de friend_requests no mira status: alguien puede
--      crear una amistad ya aceptada sin que la otra persona diga que sí.
--   5) Quien recibe una solicitud puede cambiar from_user al responder: otra
--      forma de forzar una amistad con un tercero.
--   6) La política de operations solo mira user_id: alguien puede colgar una
--      operación suya del journal de otro. Lo mismo en
--      funding_account_balance_events (journal y cuenta de otro).
--   7) Compartir con un Ágora exige amistad con cada miembro, y un miembro que
--      no es dueño solo ve su propia fila de agora_members: no puede listar a
--      los demás (ni para compartir ni en la pantalla del Ágora), y un admin
--      no puede quitar miembros porque no ve sus filas.
--   8) Al quitar la recursión, agora_members_admin_insert dejaría a un admin
--      crear otros admins (el cambio de rol es solo de la dueña).
--
-- Qué hace:
--   - Dos funciones security definer (leen sin pasar por RLS, así que cortan
--     el ciclo, igual que is_agora_member e is_agora_owner):
--     owns_journal_entry(entrada) e is_agora_admin(ágora). Las dos preguntan
--     solo por quien llama (auth.uid()), así que no revelan datos de otros.
--   - 1) La política de insert de journal_shares usa owns_journal_entry.
--   - 2) Las dos políticas admin de agora_members usan is_agora_admin, y el
--        admin solo puede sumar con rol 'member' (8).
--   - 7) Compartir: amistad aceptada o, si la fila trae agora_id, que quien
--        comparte y quien recibe sean miembros de ese Ágora. Lectura de
--        agora_members: cada miembro ve a los miembros de sus Ágoras.
--        Ojo: a partir de aquí un miembro ve el perfil (correo incluido) de
--        los demás miembros; eso ya pasaba por la política de profiles.
--   - 3) La restricción de friend_requests también admite 'rejected' (la app
--        y agora_join_requests ya usan esa palabra; 'declined' se conserva por
--        si hay filas viejas).
--   - 4) Política RESTRICTIVE: una solicitud nueva solo puede nacer 'pending'.
--   - 5) Trigger: from_user y to_user no se pueden cambiar desde la app.
--   - 6) Políticas RESTRICTIVE de insert y update en operations y de insert en
--        funding_account_balance_events: el journal (y la cuenta) tienen que
--        ser de quien escribe.
--
-- Se puede correr más de una vez. Antes de aplicarlo, probar con
-- `OMEGA_TESTS_EXTRA=supabase/sql/2026-12-11-arreglos-rls-compartir-agoras-amistades.sql
-- bash supabase/tests/correr.sh`: los PENDIENTE de 02 y 04 tienen que pasar a ok.
-- Después de aplicarlo: refrescar la foto del esquema y cambiar esos
-- tests.pendiente por tests.afirmar o tests.debe_fallar.
--
-- Paso 0 (solo lectura, antes de aplicar): ver si alguien ya usó los huecos 4
-- y 6. Este SQL cierra la puerta pero no limpia filas viejas.
--   select count(*) from public.operations o
--     join public.journal_entries j on j.id = o.journal_entry_id
--    where o.user_id <> j.user_id;
--   select count(*) from public.friend_requests
--    where status = 'accepted' and responded_at is null;
-- Si alguno da más de 0, avisar antes de seguir.

begin;

-- Funciones -----------------------------------------------------------------
create or replace function public.owns_journal_entry(p_journal_entry_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.journal_entries j
    where j.id = p_journal_entry_id and j.user_id = (select auth.uid())
  );
$$;

drop function if exists public.is_agora_admin(uuid, uuid);
create or replace function public.is_agora_admin(target_agora uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.agora_members m
    where m.agora_id = target_agora and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;

-- anon también las necesita: las políticas son para todos los roles y Postgres
-- pide permiso de ejecución aunque el resultado sea false.
revoke all on function public.owns_journal_entry(uuid) from public;
revoke all on function public.is_agora_admin(uuid) from public;
grant execute on function public.owns_journal_entry(uuid) to anon, authenticated, service_role;
grant execute on function public.is_agora_admin(uuid) to anon, authenticated, service_role;

-- 1) Compartir journals -----------------------------------------------------
drop policy if exists "create shares with accepted friends" on public.journal_shares;
create policy "create shares with accepted friends" on public.journal_shares
  for insert
  with check (
    (select auth.uid()) = from_user
    and public.owns_journal_entry(journal_entry_id)
    and (
      exists (
        select 1 from public.friend_requests fr
        where fr.status = 'accepted'
          and (
            (fr.from_user = (select auth.uid()) and fr.to_user = journal_shares.to_user)
            or (fr.to_user = (select auth.uid()) and fr.from_user = journal_shares.to_user)
          )
      )
      or (
        agora_id is not null
        and public.is_agora_member(agora_id, (select auth.uid()))
        and public.is_agora_member(agora_id, to_user)
      )
    )
  );

-- 2) Admins de Ágoras -------------------------------------------------------
drop policy if exists agora_members_admin_insert on public.agora_members;
create policy agora_members_admin_insert on public.agora_members
  for insert
  with check (role = 'member' and public.is_agora_admin(agora_id));

drop policy if exists agora_members_admin_delete on public.agora_members;
create policy agora_members_admin_delete on public.agora_members
  for delete
  using (
    public.is_agora_admin(agora_id)
    and user_id <> (select a.owner_id from public.agoras a where a.id = agora_members.agora_id)
  );

-- 7) Cada miembro ve a los miembros de sus Ágoras --------------------------
drop policy if exists "members can view membership of their agoras" on public.agora_members;
create policy "members can view membership of their agoras" on public.agora_members
  for select
  using (
    user_id = (select auth.uid())
    or public.is_agora_member(agora_id, (select auth.uid()))
    or public.is_agora_owner(agora_id, (select auth.uid()))
  );

-- 3) 'rejected' en friend_requests -----------------------------------------
alter table public.friend_requests drop constraint if exists friend_requests_status_check;
alter table public.friend_requests add constraint friend_requests_status_check
  check (status in ('pending', 'accepted', 'rejected', 'declined'));

-- 4) Una solicitud nueva nace pendiente --------------------------------------
drop policy if exists "friend requests start pending" on public.friend_requests;
create policy "friend requests start pending" on public.friend_requests
  as restrictive
  for insert
  with check (status = 'pending');

-- 5) Nadie cambia quién mandó ni a quién va una solicitud ---------------------
create or replace function public.guard_friend_requests()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Solo frena a la app (PostgREST); el SQL Editor y service_role pueden
  -- corregir filas.
  if current_user in ('authenticated', 'anon')
     and (new.from_user is distinct from old.from_user or new.to_user is distinct from old.to_user) then
    raise exception 'No se puede cambiar quién envió o recibe la solicitud.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_friend_requests on public.friend_requests;
create trigger guard_friend_requests
  before update on public.friend_requests
  for each row execute function public.guard_friend_requests();

-- 6) Operaciones solo en journals propios ------------------------------------
drop policy if exists "operations own journal insert" on public.operations;
create policy "operations own journal insert" on public.operations
  as restrictive
  for insert
  with check (public.owns_journal_entry(journal_entry_id));

drop policy if exists "operations own journal update" on public.operations;
create policy "operations own journal update" on public.operations
  as restrictive
  for update
  using (true)
  with check (public.owns_journal_entry(journal_entry_id));

drop policy if exists "balance events own journal and account" on public.funding_account_balance_events;
create policy "balance events own journal and account" on public.funding_account_balance_events
  as restrictive
  for insert
  with check (
    (journal_entry_id is null or public.owns_journal_entry(journal_entry_id))
    and exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_balance_events.funding_account_id
        and f.user_id = (select auth.uid())
    )
  );

commit;
