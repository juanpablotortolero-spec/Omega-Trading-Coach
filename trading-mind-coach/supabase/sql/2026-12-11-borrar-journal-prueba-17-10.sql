-- =============================================================================
-- 2026-12-11 — Borrar el journal de PRUEBA del 17/10/2026 (cuenta de Ricardo)
--
-- Por qué: Ricardo cargó ese día para probar la plataforma (1 operación,
-- +$100, cuenta de fondeo LRB23). La app no tiene botón para borrar un
-- journal, así que se borra a mano. Es un cambio de DATOS de un solo
-- usuario, no de esquema: no hace falta regenerar database.types.ts.
--
-- Qué borra (solo de ese journal):
--   - El journal y, por ON DELETE CASCADE: sus operaciones, los vínculos
--     operación↔cuenta y journal↔cuenta, journals compartidos y feedback.
--   - Los eventos de Virtus ligados al journal (la FK es SET NULL: si no se
--     borran a mano, los puntos quedarían sumando). Incluye la XP de misiones
--     cobradas con ese journal.
--   - Las misiones base de ese día (core_mission_completions por fecha).
--   - El quiz post-sesión ligado al journal (la FK es SET NULL). Ojo: la
--     columna journal_entry_id existe desde el 9/12/2026, así que un quiz de
--     octubre seguramente la tiene en null y este paso borra 0 filas. No suma
--     puntos (solo lo usa la barra de Ataraxia), así que se deja.
--   - El briefing con fecha 17/10/2026, si existe.
--   - Los eventos de saldo 'journal_pnl_sync' de ese journal, y DEVUELVE a
--     cada cuenta de fondeo lo que ese journal le sumó (para LRB23, -100).
--
-- Qué NO toca (decidido: es residuo inofensivo o no se puede ligar al día):
--   - Medallas ya desbloqueadas y misiones semanales ya cobradas: se quedan.
--   - profiles.peak_virtus_total (pico histórico de la barra de XP) no baja.
--   - Si con ese journal se cobró una misión, su fila de ai_missions sigue
--     'completed' aunque se borre su XP.
--   - pre_session_responses: no guarda fecha de journal, no se puede ligar.
--   - balance_after de los eventos de saldo posteriores: queda con el valor
--     de entonces. La app no lo usa (solo delta y created_at).
--   - Las capturas en Storage (bucket journal-screenshots): si las hay,
--     se borran a mano desde Storage en el dashboard.
--
-- Cómo usarlo (en el SQL Editor de Supabase):
--   1. Reemplazar <TU-CORREO> por el correo de la cuenta en los DOS lugares.
--      No guardes el correo en el repo.
--   2. Correr SOLO el PASO 1 (lectura) y comprobar que ves 1 journal,
--      1 operación, pnl 100 y el saldo actual de LRB23. La resta supone que
--      el saldo actual todavía incluye ese +100: si lo corregiste a mano en
--      Conexiones después del 17/10 (eso no deja evento), no corras el PASO 2
--      y ajusta el saldo desde Conexiones con el valor real de la prop firm.
--   3. Correr el PASO 2. Si algo no cuadra (más de un journal, otra cantidad
--      de operaciones u otro P&L) lanza un error y no borra nada: todo el
--      bloque es una sola transacción.
--   Correrlo dos veces es seguro: la segunda vez no encuentra el journal
--   y termina con un aviso sin cambiar nada.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- PASO 1 — Vista previa (solo lectura)
-- -----------------------------------------------------------------------------
with u as (
  select id from auth.users where email = '<TU-CORREO>'
),
je as (
  select j.id, j.entry_date, j.custom_fields ->> 'phase2_sealed_at' as sellado
  from public.journal_entries j
  join u on u.id = j.user_id
  where j.entry_date = '2026-10-17'
)
select
  je.id as journal_id,
  je.entry_date,
  je.sellado,
  (select count(*) from public.operations o where o.journal_entry_id = je.id) as operaciones,
  (select sum(o.pnl) from public.operations o where o.journal_entry_id = je.id) as pnl_total,
  (select coalesce(sum(v.points), 0) from public.virtus_events v where v.journal_entry_id = je.id) as puntos_virtus,
  (select json_agg(json_build_object(
            'cuenta', fa.account_name,
            'numero', fa.account_number,
            'saldo_actual', fa.current_balance,
            'sumado_por_este_journal', x.aplicado,
            'saldo_despues', fa.current_balance - x.aplicado))
     from (select e.funding_account_id, sum(e.delta) as aplicado
           from public.funding_account_balance_events e
           where e.journal_entry_id = je.id and e.reason = 'journal_pnl_sync'
           group by e.funding_account_id) x
     join public.funding_accounts fa on fa.id = x.funding_account_id) as cuentas
from je;


-- -----------------------------------------------------------------------------
-- PASO 2 — Borrado (escribe; correr solo después de revisar el PASO 1)
-- -----------------------------------------------------------------------------
do $$
declare
  -- Lo esperado según el Historial: si no coincide, se aborta.
  c_fecha        constant date    := '2026-10-17';
  c_operaciones  constant integer := 1;
  c_pnl          constant numeric := 100;

  v_user_id   uuid;
  v_entry_id  uuid;
  v_journals  integer;
  v_ops       integer;
  v_pnl       numeric;
  v_cuenta    record;
  v_n         integer;
begin
  begin
    select id into strict v_user_id from auth.users where email = '<TU-CORREO>';
  exception when no_data_found then
    raise exception 'No hay ninguna cuenta con ese correo (¿reemplazaste <TU-CORREO>?)';
  end;

  select count(*) into v_journals
  from public.journal_entries
  where user_id = v_user_id and entry_date = c_fecha;

  if v_journals = 0 then
    raise notice 'No hay journal del % para esa cuenta: nada que borrar (¿ya se corrió?)', c_fecha;
    return;
  end if;
  -- Hay un unique (user_id, entry_date), pero se comprueba igual por si cambia.
  if v_journals > 1 then
    raise exception 'Hay % journals del %: se esperaba 1. No se borra nada.', v_journals, c_fecha;
  end if;

  select id into v_entry_id
  from public.journal_entries
  where user_id = v_user_id and entry_date = c_fecha
  for update;

  select count(*), coalesce(sum(pnl), 0) into v_ops, v_pnl
  from public.operations
  where journal_entry_id = v_entry_id;

  if v_ops <> c_operaciones or v_pnl <> c_pnl then
    raise exception 'El journal tiene % operaciones y P&L %; se esperaba % y %. No se borra nada.',
      v_ops, v_pnl, c_operaciones, c_pnl;
  end if;

  -- 1) Devolver a cada cuenta lo que este journal le sumó, y borrar esos eventos.
  for v_cuenta in
    select e.funding_account_id, sum(e.delta) as aplicado
    from public.funding_account_balance_events e
    where e.journal_entry_id = v_entry_id
      and e.user_id = v_user_id
      and e.reason = 'journal_pnl_sync'
    group by e.funding_account_id
  loop
    -- Solo hay 1 operación de +100: si a una cuenta se le aplicó otra cifra
    -- (por ejemplo dos veces por un reintento del código viejo), no adivinar.
    if v_cuenta.aplicado <> c_pnl then
      raise exception 'A la cuenta % se le aplicó % por este journal; se esperaba %. No se borra nada.',
        v_cuenta.funding_account_id, v_cuenta.aplicado, c_pnl;
    end if;

    update public.funding_accounts
    set current_balance = current_balance - v_cuenta.aplicado,
        updated_at = now()
    where id = v_cuenta.funding_account_id
      and user_id = v_user_id;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception 'No se pudo ajustar la cuenta % (filas: %). No se borra nada.', v_cuenta.funding_account_id, v_n;
    end if;
    raise notice 'Cuenta %: saldo ajustado en %', v_cuenta.funding_account_id, -v_cuenta.aplicado;
  end loop;

  delete from public.funding_account_balance_events
  where journal_entry_id = v_entry_id
    and user_id = v_user_id
    and reason = 'journal_pnl_sync';
  get diagnostics v_n = row_count;
  raise notice 'Eventos de saldo borrados: %', v_n;

  -- 2) Puntos Virtus ligados al journal.
  delete from public.virtus_events where journal_entry_id = v_entry_id and user_id = v_user_id;
  get diagnostics v_n = row_count;
  raise notice 'Eventos Virtus borrados: %', v_n;

  -- 3) Misiones base de ese día.
  delete from public.core_mission_completions
  where user_id = v_user_id and entry_date = c_fecha;
  get diagnostics v_n = row_count;
  raise notice 'Misiones base borradas: %', v_n;

  -- 4) Quiz post-sesión del journal y briefing del día.
  delete from public.post_session_responses where journal_entry_id = v_entry_id and user_id = v_user_id;
  get diagnostics v_n = row_count;
  raise notice 'Quiz post-sesión borrados: %', v_n;

  delete from public.omega_briefings
  where user_id = v_user_id and briefing_date = c_fecha;
  get diagnostics v_n = row_count;
  raise notice 'Briefings borrados: %', v_n;

  -- 5) El journal (cascade: operaciones, vínculos con cuentas, compartidos, feedback).
  delete from public.journal_entries where id = v_entry_id;
  raise notice 'Journal % del % borrado', v_entry_id, c_fecha;
end $$;
