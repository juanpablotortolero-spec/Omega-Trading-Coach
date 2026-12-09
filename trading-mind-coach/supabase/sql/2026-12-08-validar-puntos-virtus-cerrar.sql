-- =============================================================================
-- Cerrar la escritura directa de puntos Virtus (auditoría, hallazgo A1, parte 2)
-- Fecha: 2026-12-08
--
-- Segunda mitad de `2026-12-08-validar-puntos-virtus.sql`. Aplicar DESPUÉS de
-- que el código que usa las RPC `replace_virtus_events` y `complete_ai_mission`
-- esté publicado en `main` (Production). Antes rompería el sellado del código
-- viejo, que todavía escribe directo en estas tablas.
--
-- Qué hace:
--   - `virtus_events`: el navegador solo lee; las escrituras van por las RPC.
--   - `ai_missions`: el navegador no puede cambiar `reward_xp`, `completed` ni
--     `xp_awarded`, ni reactivar una misión vencida, y solo puede crear
--     misiones del catálogo (CHECK_COPY de src/lib/missionCatalog.ts) con su XP.
--
-- Se puede correr más de una vez.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. virtus_events: el navegador solo lee
-- -----------------------------------------------------------------------------

drop policy if exists "own virtus events" on public.virtus_events;
drop policy if exists "select own virtus events" on public.virtus_events;
create policy "select own virtus events" on public.virtus_events
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 2. ai_missions: el navegador no toca la recompensa ni el cobro
-- -----------------------------------------------------------------------------

-- Los triggers comprueban `current_user`: dentro de las RPC security definer
-- es el dueño de la función (postgres), así que solo frenan al navegador.
create or replace function public.guard_ai_missions_rewards()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Solo misiones del catálogo (CHECK_COPY), con su XP.
    if new.reward_xp is distinct from public.ai_mission_catalog_xp(new.title) then
      raise exception 'Misión no válida.' using errcode = '22023';
    end if;
    new.completed := false;
    new.xp_awarded := false;
    return new;
  end if;

  if new.reward_xp is distinct from old.reward_xp
     or new.completed is distinct from old.completed
     or new.xp_awarded is distinct from old.xp_awarded
     or (old.expired_at is not null and new.expired_at is distinct from old.expired_at) then
    raise exception 'La recompensa de una misión solo cambia al cobrarla.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_ai_missions_rewards on public.ai_missions;
create trigger guard_ai_missions_rewards
  before insert or update on public.ai_missions
  for each row execute function public.guard_ai_missions_rewards();

commit;
