-- Deja los permisos de EXECUTE de las funciones de public como en producción.
--
-- Por qué: `supabase db dump` escribe los GRANT de cada función, pero no los
-- REVOKE de lo que Supabase da por defecto. En una base nueva, los privilegios
-- por defecto del proyecto (ALTER DEFAULT PRIVILEGES ... GRANT ALL ON
-- FUNCTIONS TO anon, authenticated) le dan EXECUTE a anon (y en dos casos a
-- authenticated) sobre funciones que en producción se les quitaron con
-- supabase/sql/2026-12-10-permisos-funciones.sql. Lo encontró el job
-- «Migraciones desde cero» al comparar con la foto: Staging quedó con, por
-- ejemplo, apply_funding_account_pnl y apply_mission_progress ejecutables sin
-- sesión.
--
-- En producción no cambia nada (esos permisos ya no existen y REVOKE de algo
-- que no está no falla). Se puede correr más de una vez.
-- Lista sacada de supabase/esquema/esquema-produccion.json (permisos de cada función).

revoke execute on function public.apply_funding_account_pnl(p_account_id uuid, p_delta numeric, p_user_id uuid, p_reason text, p_journal_entry_id uuid) from public, anon;
revoke execute on function public.apply_goal_progress_delta(p_user_id uuid, p_goal_id text, p_delta integer) from public, anon, authenticated;
revoke execute on function public.apply_mission_progress(p_user_id uuid, p_mission_id uuid, p_delta integer) from public, anon, authenticated;
revoke execute on function public.complete_ai_mission(p_mission_id uuid, p_journal_entry_id uuid) from public, anon;
revoke execute on function public.find_profile_by_email(p_email text) from public, anon;
revoke execute on function public.get_agora_member_virtus_stage(target_user uuid) from public, anon;
revoke execute on function public.get_friend_virtus_stage(target_user uuid) from public, anon;
revoke execute on function public.get_my_virtus_total() from public, anon;
revoke execute on function public.is_agora_admin(target_agora uuid) from public;
revoke execute on function public.owns_journal_entry(p_journal_entry_id uuid) from public;
revoke execute on function public.replace_virtus_events(p_journal_entry_id uuid, p_events jsonb) from public, anon;
revoke execute on function public.save_journal_operations(p_journal_entry_id uuid, p_operations jsonb, p_funding_account_ids uuid[], p_seal_phase2 boolean) from public, anon;
revoke execute on function public.search_agoras(query text) from public, anon;
revoke execute on function public.virtus_stage_for_points(p_points bigint) from public, anon;
revoke execute on function public.virtus_total_points(p_user uuid) from public, anon;
