-- ============================================================
-- Limitar quién puede leer `profiles` (auditoría del backend, 8/12/2026)
-- ============================================================
-- Qué hace y por qué: hoy cualquier usuario con sesión puede leer el
-- correo de TODOS los usuarios (`select email from profiles`). Esto deja
-- leer solo los perfiles con los que hay relación: el propio, quien tiene
-- una solicitud de amistad conmigo (pendiente o aceptada), quien comparte
-- un Ágora conmigo y quien pidió entrar a un Ágora mía.
--
-- ORDEN: aplicar SOLO cuando el código que usa `find_profile_by_email`
-- (PR de seguridad) ya esté publicado en `main`. Antes, la búsqueda de
-- amigos por correo dejaría de encontrar a nadie.
--
-- Requiere 2026-12-08-seguridad-esquema.sql aplicado. Se puede correr más
-- de una vez. Va en una transacción: si algo falla, no queda nada a medias.
-- ============================================================

begin;

drop policy if exists "profiles are viewable by any authenticated user" on public.profiles;
drop policy if exists "profiles viewable by related users" on public.profiles;

create policy "profiles viewable by related users" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.friend_requests fr
      where fr.status in ('pending', 'accepted')
        and ((fr.from_user = (select auth.uid()) and fr.to_user = profiles.id)
          or (fr.to_user = (select auth.uid()) and fr.from_user = profiles.id))
    )
    -- is_agora_member es security definer: la política SELECT de
    -- agora_members solo deja ver la propia fila a quien no es dueño, así
    -- que un join directo no encontraría a los otros miembros.
    or exists (
      select 1 from public.agora_members m1
      where m1.user_id = (select auth.uid())
        and public.is_agora_member(m1.agora_id, profiles.id)
    )
    or exists (
      select 1 from public.agora_join_requests r
      join public.agoras a on a.id = r.agora_id
      where a.owner_id = (select auth.uid()) and r.user_id = profiles.id
    )
  );

commit;
