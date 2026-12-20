-- Sello final del journal (Fase 3) en una sola transacción: seal_journal_final.
--
-- Por qué: el navegador hacía el sello final con ~8 llamadas sueltas (eventos
-- Virtus, misiones core/operador/setup, misiones deterministas, post-sesión y
-- sealed_at). Un corte de red, una recarga o un error a mitad de camino dejaba
-- el día a medias: con puntos pero sin sellar, o con misiones de un intento
-- viejo (lo encontró la verificación con TLA-ts, issue #75). Esta función hace
-- todo en una transacción: si cualquier paso falla, Postgres deshace todo y el
-- día queda exactamente como antes del clic.
--
-- SECURITY INVOKER a propósito: corre con los permisos del usuario, así cada
-- escritura pasa por las mismas políticas RLS y triggers guard_* que cuando el
-- navegador las hacía una por una (los guard_* solo validan si current_user es
-- authenticated; con SECURITY DEFINER se los saltaría). No da ningún permiso
-- nuevo: solo junta en una transacción lo que el usuario ya podía hacer.
-- Los puntos y las misiones se siguen calculando en TypeScript
-- (computeVirtusEventsV2, missions.ts); la base los valida como antes
-- (replace_virtus_events, complete_ai_mission, guard_core_mission_completions,
-- guard_ai_missions_rewards).
--
-- Las operaciones no se tocan: el sello final exige la Fase 2 sellada, y las
-- operaciones (con su P&L) ya se guardaron en save_journal_operations.
--
-- Compatible con el código de main: es una función nueva, nadie la llama
-- todavía. Se puede correr más de una vez (create or replace).

create or replace function public.seal_journal_final(
  p_journal_entry_id uuid,
  p_virtus_events jsonb,
  p_core_mission_keys text[],
  p_setup_mission_keys text[],
  p_post_session jsonb,
  p_missions_to_complete uuid[],
  p_missions_to_assign jsonb
) returns timestamptz
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.journal_entries%rowtype;
  v_post public.post_session_responses%rowtype;
  v_mission uuid;
  v_sealed_at timestamptz := now();
begin
  if v_uid is null then
    raise exception 'No autenticado.' using errcode = '42501';
  end if;

  -- `for update` serializa dos sellos del mismo día (dos pestañas): el
  -- segundo espera al primero y después ve sealed_at.
  select * into v_entry
  from public.journal_entries
  where id = p_journal_entry_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'El journal no existe o no es tuyo.' using errcode = '42501';
  end if;
  if v_entry.custom_fields ->> 'sealed_at' is not null then
    raise exception 'Este día ya está sellado.' using errcode = '55000';
  end if;
  if v_entry.custom_fields ->> 'phase2_sealed_at' is null then
    raise exception 'Sella la Fase 2 antes del sello final.' using errcode = '55000';
  end if;

  if p_missions_to_assign is not null and jsonb_typeof(p_missions_to_assign) <> 'array' then
    raise exception 'Lista de misiones no válida.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_setup_mission_keys, '{}')) k where k not like 'setup:%')
     or exists (select 1 from unnest(coalesce(p_core_mission_keys, '{}')) k where k like 'setup:%') then
    raise exception 'Clave de misión no válida.' using errcode = '22023';
  end if;

  -- 1. Eventos Virtus del día (valida etiquetas y puntos contra el journal).
  perform public.replace_virtus_events(p_journal_entry_id, coalesce(p_virtus_events, '[]'::jsonb));

  -- 2. Misiones core y de operador/psicología (antes logCoreMissionCompletions
  --    y logOperatorAndPsychMissionCompletions, upsert con ignoreDuplicates).
  insert into public.core_mission_completions (user_id, mission_key, entry_date)
  select v_uid, k, v_entry.entry_date
  from unnest(coalesce(p_core_mission_keys, '{}')) as k
  on conflict (user_id, mission_key, entry_date) do nothing;

  -- 3. Misiones de setup: se reemplazan las del día (antes
  --    replaceSetupMissionCompletions).
  delete from public.core_mission_completions
  where user_id = v_uid and entry_date = v_entry.entry_date and mission_key like 'setup:%';
  insert into public.core_mission_completions (user_id, mission_key, entry_date)
  select distinct v_uid, k, v_entry.entry_date
  from unnest(coalesce(p_setup_mission_keys, '{}')) as k;

  -- 4. Respuesta post-sesión (antes savePostSessionResponse). user_id y
  --    journal_entry_id salen de la sesión y del journal, no del payload.
  v_post := jsonb_populate_record(null::public.post_session_responses, coalesce(p_post_session, '{}'::jsonb));
  insert into public.post_session_responses (
    user_id, journal_entry_id, bias_correct, notes_bias, dol_swept, notes_dol,
    price_reading, notes_price, narrative_followed, notes_narrative,
    setup_compliant, notes_setup, risk_respected, notes_risk,
    psychology_rating, notes_psychology, predominant_emotions, additional_comments,
    ataraxia_score, decision_making, process_consistency, hardest_moment,
    mental_energy, next_morning_plan, next_move
  ) values (
    v_uid, p_journal_entry_id, v_post.bias_correct, v_post.notes_bias, v_post.dol_swept, v_post.notes_dol,
    v_post.price_reading, v_post.notes_price, v_post.narrative_followed, v_post.notes_narrative,
    v_post.setup_compliant, v_post.notes_setup, v_post.risk_respected, v_post.notes_risk,
    v_post.psychology_rating, v_post.notes_psychology, v_post.predominant_emotions, v_post.additional_comments,
    v_post.ataraxia_score, v_post.decision_making, v_post.process_consistency, v_post.hardest_moment,
    v_post.mental_energy, v_post.next_morning_plan, v_post.next_move
  )
  on conflict (user_id, journal_entry_id) do update set
    bias_correct = excluded.bias_correct, notes_bias = excluded.notes_bias,
    dol_swept = excluded.dol_swept, notes_dol = excluded.notes_dol,
    price_reading = excluded.price_reading, notes_price = excluded.notes_price,
    narrative_followed = excluded.narrative_followed, notes_narrative = excluded.notes_narrative,
    setup_compliant = excluded.setup_compliant, notes_setup = excluded.notes_setup,
    risk_respected = excluded.risk_respected, notes_risk = excluded.notes_risk,
    psychology_rating = excluded.psychology_rating, notes_psychology = excluded.notes_psychology,
    predominant_emotions = excluded.predominant_emotions, additional_comments = excluded.additional_comments,
    ataraxia_score = excluded.ataraxia_score, decision_making = excluded.decision_making,
    process_consistency = excluded.process_consistency, hardest_moment = excluded.hardest_moment,
    mental_energy = excluded.mental_energy, next_morning_plan = excluded.next_morning_plan,
    next_move = excluded.next_move;

  -- 5. Misiones deterministas (antes reconcileDeterministicMissions): cobrar
  --    las cumplidas y asignar las de las reglas rotas que no tengan una activa.
  foreach v_mission in array coalesce(p_missions_to_complete, '{}') loop
    perform public.complete_ai_mission(v_mission, p_journal_entry_id);
  end loop;

  insert into public.ai_missions (user_id, title, description, reward_xp, frequency)
  select v_uid, m ->> 'title', m ->> 'title', (m ->> 'reward_xp')::integer, 'unica'
  from jsonb_array_elements(coalesce(p_missions_to_assign, '[]'::jsonb)) as m
  where not exists (
    select 1 from public.ai_missions a
    where a.user_id = v_uid and a.title = m ->> 'title' and not a.completed and a.expired_at is null
  );

  -- 6. Al final, el sello: si algo de arriba falló, nunca se llega aquí.
  --    Mismo formato que toISOString() del navegador.
  update public.journal_entries
  set custom_fields = coalesce(custom_fields, '{}'::jsonb)
    || jsonb_build_object('sealed_at', to_char(v_sealed_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  where id = p_journal_entry_id;

  return v_sealed_at;
end;
$$;

revoke execute on function public.seal_journal_final(uuid, jsonb, text[], text[], jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.seal_journal_final(uuid, jsonb, text[], text[], jsonb, uuid[], jsonb) to authenticated, service_role;
