-- =============================================================================
-- Validar en la base los puntos Virtus (auditoría del backend, hallazgo A1)
-- Fecha: 2026-12-08
--
-- Problema: el navegador escribía directo en las tres tablas que suman puntos
-- (`virtus_events`, `weekly_missions`, `medal_unlocks`) y en
-- `core_mission_completions` (que define las medallas). Con la llave pública
-- cualquiera podía insertar, por ejemplo, +100.000 puntos, borrar sus
-- penalizaciones o subir el `reward_xp` de una misión antes de cobrarla.
--
-- Qué hace (la app sigue calculando; la base rechaza lo que no cuadra):
--   1. `virtus_events`: el navegador deja de escribir directo (archivo 2). Dos RPC:
--      - `replace_virtus_events(entry, events)`: reemplaza los eventos del
--        sellado de un día. La base calcula qué etiquetas corresponden con lo
--        guardado en el journal y sus operaciones y exige exactamente esas
--        (no se pueden omitir penalizaciones). El valor de cada una tiene que
--        ser uno de los posibles (base × Flujo, Tilt y Carga del Rango). Ya no
--        borra los MISSION_COMPLETED (antes, volver a sellar el día hacía
--        perder la XP de las misiones).
--      - `complete_ai_mission(mission, entry)`: cobra una misión del catálogo
--        una sola vez, con la XP del catálogo, y como mucho una vez por título
--        y día.
--   2. `ai_missions` (archivo 2): el navegador no puede cambiar `reward_xp`,
--      `completed` ni `xp_awarded`, y al crear una misión su XP va de 0 a 20.
--   3. `weekly_missions`: solo insertar, con la clave y los puntos del
--      catálogo, y la base comprueba que la semana se cumplió.
--   4. `medal_unlocks`: tier, nombre y puntos tienen que coincidir, y el
--      usuario tiene que tener las repeticiones que esa medalla exige.
--   5. `core_mission_completions`: solo claves conocidas, para un día con
--      journal, y comprobadas contra lo guardado ese día.
--
-- Valores duplicados con el código (si cambian allí, cambiarlos aquí):
--   src/lib/api.ts  computeVirtusEventsV2, weeklyMissionDefinitions,
--                   coreDailyMissionDefinitions, OPERATOR_PSYCH_MISSION_KEYS
--   src/lib/virtus.ts  RANK_PENALTY_MULTIPLIERS
--   src/lib/medals.ts  MEDAL_TIER_STEPS, MEDAL_TIER_XP
--   src/lib/missionCatalog.ts  CHECK_COPY (missionTask y missionXp)
--   src/lib/api.ts  postMarketQuizQuestions (claves) y constructiveEmotionsSet
--
-- Límites conocidos (no los cierra este archivo):
--   - Las respuestas del quiz, "rompí el plan" y las fechas de los journals las
--     escribe el usuario. Esto evita que invente puntos, no que mienta ahí ni
--     que cree journals de días pasados.
--   - Los multiplicadores (Flujo, Tilt, Carga del Rango) los calcula la app;
--     la base solo comprueba que el valor sea uno de los posibles.
--   - DISCIPLINE_85 depende de la Ataraxia, que se calcula en la app.
--
-- Orden (dos archivos, como con `profiles`):
--   1. Este archivo, ANTES de mergear el PR: crea las RPC y valida
--      `weekly_missions`, `medal_unlocks` y `core_mission_completions`. Es
--      compatible con el código que hoy está en producción.
--   2. `2026-12-08-validar-puntos-virtus-cerrar.sql`, DESPUÉS de publicar el
--      código en `main`: quita la escritura directa en `virtus_events` y
--      protege `reward_xp`/`completed`/`xp_awarded` de `ai_missions`. Antes de
--      publicar, rompería el sellado del código viejo.
-- Se puede correr más de una vez.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Catálogo de puntos del sellado
-- -----------------------------------------------------------------------------

create or replace function public.virtus_seal_base_points(p_label text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_label
    when 'PLAN_ADHERENCE' then 50
    when 'BROKE_PLAN' then -50
    when 'RISK_MANAGED' then 40
    when 'RISK_NOT_RESPECTED' then -40
    when 'CONSTRUCTIVE_EMOTIONAL_STATE' then 20
    when 'DESTRUCTIVE_EMOTIONAL_STATE' then -20
    when 'OPTIMAL_TIME_DELIVERY' then 30
    when 'OUTSIDE_TIME_WINDOW' then -30
    when 'CORRECT_BIAS' then 15
    when 'WRONG_BIAS' then -15
    when 'VALID_SETUP_EXECUTED' then 25
    when 'INVALID_SETUP_EXECUTED' then -25
    when 'NARRATIVE_RESPECTED' then 20
    when 'NARRATIVE_NOT_RESPECTED' then -20
    when 'MISSION_EMOTIONAL_STATE' then 5
    when 'MISSION_JOURNAL_COMPLETED' then 10
    when 'MISSION_DIRECTRIZ_DEFINED' then 5
    when 'MISSION_QUIZ_COMPLETED' then 15
    else null
  end
$$;

-- Positivos: ×1 o ×1,2 (Buff de Flujo). Negativos: Carga del Rango (1; 1,1;
-- 1,25; 1,45; 1,7) por 1 o 1,5 (Tilt). Se acepta ±0,5 porque el navegador
-- redondea con Math.round sobre números de punto flotante.
create or replace function public.virtus_points_allowed(p_label text, p_points integer)
returns boolean
language sql
immutable
set search_path = public
as $$
  select exists (
    select 1
    from (select public.virtus_seal_base_points(p_label) as base) b
    cross join lateral unnest(
      case
        when b.base > 0 then array[1.0, 1.2]::numeric[]
        else array[1.0, 1.1, 1.25, 1.45, 1.7, 1.5, 1.65, 1.875, 2.175, 2.55]::numeric[]
      end
    ) as m(multiplier)
    where b.base is not null
      and p_points is not null
      and abs(p_points - b.base * m.multiplier) <= 0.5
  )
$$;

-- Misma regla que `postMarketQuizQuestions.every(q => quiz[q.key]?.answer !== null)`:
-- una pregunta cuenta como respondida si su respuesta no es null (si falta la
-- clave, en TypeScript da `undefined !== null`, o sea respondida).
create or replace function public.virtus_quiz_completed(p_quiz jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select bool_and(jsonb_typeof(coalesce(p_quiz, '{}'::jsonb) -> k -> 'answer') is distinct from 'null')
  from unnest(array[
    'bias_correct', 'dol_liquidated', 'price_reading', 'narrative_respected',
    'setup_params', 'risk_respected', 'psychology'
  ]) as q(k)
$$;

-- `constructiveEmotionsSet` de src/lib/api.ts (y `constructiveEmotions` de disciplineScore.ts).
create or replace function public.virtus_emotion_counts(p_emotions jsonb, out constructive integer, out total integer)
language sql
immutable
set search_path = public
as $$
  select
    count(*) filter (where e in ('Calma', 'Disciplina', 'Seguridad', 'Paciencia'))::integer,
    count(*)::integer
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_emotions) = 'array' then p_emotions else '[]'::jsonb end
  ) as x(e)
$$;

-- -----------------------------------------------------------------------------
-- 2. RPC: reemplazar los eventos del sellado de un día
-- -----------------------------------------------------------------------------

-- La base calcula qué etiquetas corresponden con lo guardado (misma regla que
-- computeVirtusEventsV2) y exige que la lista enviada sea exactamente esa: no
-- se pueden omitir penalizaciones ni agregar premios. El valor de cada una sí
-- lo calcula la app (multiplicadores), y la base comprueba que sea posible.
create or replace function public.replace_virtus_events(p_journal_entry_id uuid, p_events jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.journal_entries%rowtype;
  v_quiz jsonb;
  v_ops_count integer;
  v_ops_broke boolean;
  v_ops_in_window boolean;
  v_ops_outside boolean;
  v_constructive integer;
  v_emotions integer;
  v_expected text[] := '{}';
  v_event jsonb;
  v_label text;
  v_points integer;
  v_labels text[] := '{}';
begin
  if v_uid is null then
    raise exception 'No autenticado.' using errcode = '42501';
  end if;

  -- `for update` serializa dos sellados del mismo día: sin esto, dos llamadas
  -- en paralelo borran a la vez y después insertan las dos (puntos dobles).
  select * into v_entry
  from public.journal_entries
  where id = p_journal_entry_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'El journal no existe o no es tuyo.' using errcode = '42501';
  end if;

  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'Lista de eventos Virtus no válida.' using errcode = '22023';
  end if;

  v_quiz := coalesce(v_entry.custom_fields -> 'quiz', '{}'::jsonb);

  select
    count(*),
    coalesce(bool_or(o.broke_plan), false),
    coalesce(bool_or(nullif(o.session, '') is not null and o.session <> 'outside_window'), false),
    coalesce(bool_or(o.session = 'outside_window'), false)
  into v_ops_count, v_ops_broke, v_ops_in_window, v_ops_outside
  from public.operations o
  where o.journal_entry_id = p_journal_entry_id and o.user_id = v_uid;

  select constructive, total into v_constructive, v_emotions
  from public.virtus_emotion_counts(v_entry.custom_fields -> 'psychology_emotions');

  -- Etiquetas que corresponden, en el mismo orden que computeVirtusEventsV2.
  if v_ops_count > 0 then
    v_expected := v_expected || case when v_ops_broke then 'BROKE_PLAN' else 'PLAN_ADHERENCE' end;
  end if;
  v_expected := v_expected || case v_quiz -> 'risk_respected' ->> 'answer'
    when 'Sí' then 'RISK_MANAGED' when 'No' then 'RISK_NOT_RESPECTED' end;
  if v_emotions > 0 then
    v_expected := v_expected || case when v_constructive >= v_emotions - v_constructive
      then 'CONSTRUCTIVE_EMOTIONAL_STATE' else 'DESTRUCTIVE_EMOTIONAL_STATE' end;
  end if;
  if v_ops_in_window then v_expected := v_expected || 'OPTIMAL_TIME_DELIVERY'::text; end if;
  if v_ops_outside then v_expected := v_expected || 'OUTSIDE_TIME_WINDOW'::text; end if;
  v_expected := v_expected || case v_quiz -> 'bias_correct' ->> 'answer'
    when 'Sí' then 'CORRECT_BIAS' when 'No' then 'WRONG_BIAS' end;
  v_expected := v_expected || case v_quiz -> 'setup_params' ->> 'answer'
    when 'Sí' then 'VALID_SETUP_EXECUTED' when 'No' then 'INVALID_SETUP_EXECUTED' end;
  v_expected := v_expected || case v_quiz -> 'narrative_respected' ->> 'answer'
    when 'Sí' then 'NARRATIVE_RESPECTED' when 'No' then 'NARRATIVE_NOT_RESPECTED' end;
  if nullif(v_entry.emotional_state, '') is not null then
    v_expected := v_expected || 'MISSION_EMOTIONAL_STATE'::text;
  end if;
  if v_ops_count > 0 then v_expected := v_expected || 'MISSION_JOURNAL_COMPLETED'::text; end if;
  if coalesce(v_entry.directriz, '') ~ '\S' then
    v_expected := v_expected || 'MISSION_DIRECTRIZ_DEFINED'::text;
  end if;
  if public.virtus_quiz_completed(v_quiz) then
    v_expected := v_expected || 'MISSION_QUIZ_COMPLETED'::text;
  end if;
  v_expected := array_remove(v_expected, null);

  for v_event in select value from jsonb_array_elements(p_events) loop
    v_label := v_event ->> 'label';
    if jsonb_typeof(v_event -> 'points') is distinct from 'number' then
      raise exception 'Puntos Virtus no válidos para %.', coalesce(v_label, '(sin etiqueta)') using errcode = '22023';
    end if;
    v_points := (v_event ->> 'points')::numeric::integer;

    if not public.virtus_points_allowed(v_label, v_points) then
      raise exception 'Puntos Virtus no válidos para %.', coalesce(v_label, '(sin etiqueta)') using errcode = '22023';
    end if;
    if v_label = any (v_labels) then
      raise exception 'Evento Virtus repetido: %.', v_label using errcode = '22023';
    end if;
    if not (v_label = any (v_expected)) then
      raise exception 'El evento Virtus % no coincide con el journal guardado.', v_label using errcode = '22023';
    end if;
    v_labels := v_labels || v_label;
  end loop;

  if cardinality(v_labels) <> cardinality(v_expected) then
    raise exception 'Faltan eventos Virtus del journal guardado.' using errcode = '22023';
  end if;

  -- Los MISSION_COMPLETED se conservan: se cobran una sola vez (complete_ai_mission).
  delete from public.virtus_events
  where user_id = v_uid
    and journal_entry_id = p_journal_entry_id
    and label <> 'MISSION_COMPLETED';

  insert into public.virtus_events (user_id, journal_entry_id, label, points)
  select v_uid, p_journal_entry_id, e ->> 'label', (e ->> 'points')::numeric::integer
  from jsonb_array_elements(p_events) as e;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. RPC: cobrar una misión determinista
-- -----------------------------------------------------------------------------

-- `missionTask` → `missionXp` de CHECK_COPY (src/lib/missionCatalog.ts). Solo
-- estas misiones existen; cualquier otro título no paga.
create or replace function public.ai_mission_catalog_xp(p_title text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_title
    when 'Escribí tu directriz operativa completa antes de tu primera operación de mañana.' then 15
    when 'Antes de tu próxima entrada, nombrá por escrito qué setup de tu plan estás ejecutando.' then 15
    when 'Definí por escrito el nivel que invalida tu bias de mañana, antes de la apertura.' then 15
    when 'Anotá tu narrativa antes de la sesión y releela antes de cada entrada de mañana.' then 15
    when 'Antes de tu próxima entrada, verificá por escrito que el setup cumple TODOS los parámetros de tu plan.' then 20
    when 'Calculá y escribí tu riesgo en $ antes de cada entrada de mañana, antes de poner la orden.' then 20
    when 'Contá tus operaciones en vivo mañana y parate en seco al llegar a tu máximo definido.' then 15
    when 'Marcá la hora de cierre de tu ventana operativa en una alarma y respetala mañana.' then 15
    when 'Identificá por escrito, antes de operar mañana, la regla que más rompiste hoy — y no la rompas mañana.' then 20
    when 'Escribí, antes de operar mañana, qué emoción destructiva predominó hoy y su disparador concreto.' then 15
    else null
  end
$$;

-- Paga la XP del catálogo (no la de la fila), una sola vez por misión y como
-- mucho una vez por título y día: crear copias de una misión no suma más.
create or replace function public.complete_ai_mission(p_mission_id uuid, p_journal_entry_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mission public.ai_missions%rowtype;
  v_xp integer;
begin
  if v_uid is null then
    raise exception 'No autenticado.' using errcode = '42501';
  end if;

  perform 1 from public.journal_entries
  where id = p_journal_entry_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'El journal no existe o no es tuyo.' using errcode = '42501';
  end if;

  select * into v_mission
  from public.ai_missions
  where id = p_mission_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'La misión no existe o no es tuya.' using errcode = '42501';
  end if;

  v_xp := public.ai_mission_catalog_xp(v_mission.title);
  if v_xp is null or v_mission.xp_awarded or v_mission.completed or v_mission.expired_at is not null then
    return false;
  end if;
  if exists (
    select 1 from public.virtus_events
    where journal_entry_id = p_journal_entry_id
      and label = 'MISSION_COMPLETED'
      and detail = v_mission.title
  ) then
    return false;
  end if;

  update public.ai_missions
  set completed = true, progress_pct = 100, xp_awarded = true
  where id = p_mission_id;

  insert into public.virtus_events (user_id, journal_entry_id, label, points, detail)
  values (v_uid, p_journal_entry_id, 'MISSION_COMPLETED', v_xp, v_mission.title);

  return true;
end;
$$;

revoke all on function public.replace_virtus_events(uuid, jsonb) from public, anon;
revoke all on function public.complete_ai_mission(uuid, uuid) from public, anon;
grant execute on function public.replace_virtus_events(uuid, jsonb) to authenticated;
grant execute on function public.complete_ai_mission(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. weekly_missions: solo insertar, con catálogo y semana comprobada
-- -----------------------------------------------------------------------------

-- Los triggers comprueban `current_user`: dentro de una RPC security definer
-- es el dueño de la función (postgres), así que solo frenan al navegador.

create or replace function public.guard_weekly_missions()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_expected integer;
  v_days integer;
  v_broke boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  v_expected := case new.mission_key
    when 'WEEKLY_CLEAN_WEEK' then 30
    when 'WEEKLY_FULL_WEEK' then 50
    else null
  end;
  if v_expected is null or new.points is distinct from v_expected then
    raise exception 'Misión semanal no válida.' using errcode = '22023';
  end if;
  if extract(isodow from new.week_start) <> 1 or new.week_start > current_date + 1 then
    raise exception 'Semana no válida.' using errcode = '22023';
  end if;

  -- Misma regla que getWeeklyMissionsStatus.
  select count(distinct je.entry_date), coalesce(bool_or(je.followed_scenario = false), false)
  into v_days, v_broke
  from public.journal_entries je
  where je.user_id = new.user_id
    and je.entry_date between new.week_start and new.week_start + 6;

  v_broke := v_broke or exists (
    select 1 from public.operations o
    where o.user_id = new.user_id
      and o.entry_date between new.week_start and new.week_start + 6
      and o.broke_plan
  );

  if (new.mission_key = 'WEEKLY_FULL_WEEK' and v_days < 5)
     or (new.mission_key = 'WEEKLY_CLEAN_WEEK' and (v_days = 0 or v_broke)) then
    raise exception 'La misión semanal todavía no se cumplió.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_weekly_missions on public.weekly_missions;
create trigger guard_weekly_missions
  before insert on public.weekly_missions
  for each row execute function public.guard_weekly_missions();

drop policy if exists "own weekly missions" on public.weekly_missions;
drop policy if exists "select own weekly missions" on public.weekly_missions;
drop policy if exists "insert own weekly missions" on public.weekly_missions;
create policy "select own weekly missions" on public.weekly_missions
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own weekly missions" on public.weekly_missions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 5. medal_unlocks: tier, puntos y repeticiones comprobados
-- -----------------------------------------------------------------------------

create or replace function public.guard_medal_unlocks()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- MEDAL_TIER_STEPS / MEDAL_TIER_XP de src/lib/medals.ts. El umbral es el
  -- acumulado de repeticiones (1, 1+15, 1+15+50, ...).
  v_names text[] := array['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Rubí', 'Esmeralda'];
  v_xp integer[] := array[20, 50, 100, 200, 400, 800, 1500];
  v_needed integer[] := array[1, 16, 66, 166, 416, 916, 1916];
  v_i integer;
  v_count integer;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  v_i := new.tier_index + 1;
  if new.tier_index is null or v_i < 1 or v_i > 7
     or new.tier_name is distinct from v_names[v_i]
     or new.points is distinct from v_xp[v_i] then
    raise exception 'Medalla no válida.' using errcode = '22023';
  end if;

  if new.mission_key like 'WEEKLY\_%' then
    select count(*) into v_count from public.weekly_missions
    where user_id = new.user_id and mission_key = new.mission_key;
  else
    select count(*) into v_count from public.core_mission_completions
    where user_id = new.user_id and mission_key = new.mission_key;
  end if;

  if v_count < v_needed[v_i] then
    raise exception 'Todavía no tienes las repeticiones para esa medalla.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_medal_unlocks on public.medal_unlocks;
create trigger guard_medal_unlocks
  before insert or update on public.medal_unlocks
  for each row execute function public.guard_medal_unlocks();

-- -----------------------------------------------------------------------------
-- 6. core_mission_completions: claves conocidas y comprobadas contra el día
-- -----------------------------------------------------------------------------

create or replace function public.guard_core_mission_completions()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_entry public.journal_entries%rowtype;
  v_quiz jsonb;
  v_ok boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  select * into v_entry
  from public.journal_entries
  where user_id = new.user_id and entry_date = new.entry_date;
  if not found then
    raise exception 'No hay journal para ese día.' using errcode = '22023';
  end if;
  v_quiz := coalesce(v_entry.custom_fields -> 'quiz', '{}'::jsonb);

  if new.mission_key like 'setup:%' then
    -- Misma regla que replaceSetupMissionCompletions: el setup está en el plan
    -- y ese día hubo una operación válida con ese modelo que no rompió el plan.
    v_ok := exists (
      select 1
      from public.trading_plan tp
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(tp.setups) = 'array' then tp.setups else '[]'::jsonb end
      ) as s(setup)
      join public.operations o
        on o.journal_entry_id = v_entry.id
       and o.model = s.setup ->> 'name'
      where tp.user_id = new.user_id
        -- Un setup guardado sin `id` recibe uno nuevo en cada carga
        -- (getTradingPlan), así que en ese caso basta con el nombre.
        and coalesce(s.setup ->> 'id', substr(new.mission_key, 7)) = substr(new.mission_key, 7)
        and o.quality is not null
        and o.quality <> 'No ejecuté'
        and not o.broke_plan
    );
  else
    v_ok := case new.mission_key
      when 'MISSION_EMOTIONAL_STATE' then nullif(v_entry.emotional_state, '') is not null
      when 'MISSION_DIRECTRIZ_DEFINED' then coalesce(v_entry.directriz, '') ~ '\S'
      when 'MISSION_JOURNAL_COMPLETED' then exists (
        select 1 from public.operations o where o.journal_entry_id = v_entry.id
      )
      when 'MISSION_QUIZ_COMPLETED' then public.virtus_quiz_completed(v_quiz)
      when 'ANALYSIS_CORRECT' then v_quiz -> 'bias_correct' ->> 'answer' = 'Sí'
      when 'RISK_MANAGEMENT_MISSION' then v_quiz -> 'risk_respected' ->> 'answer' = 'Sí'
      when 'RESPECT_ANALYSIS' then v_quiz -> 'narrative_respected' ->> 'answer' = 'Sí'
      when 'NO_NEGATIVE_EMOTIONS' then (
        select c.total > 0 and c.constructive = c.total
        from public.virtus_emotion_counts(v_entry.custom_fields -> 'psychology_emotions') c
      )
      -- La Ataraxia se calcula en la app; aquí solo se exige que haya journal.
      when 'DISCIPLINE_85' then true
      else false
    end;
  end if;

  if not coalesce(v_ok, false) then
    raise exception 'La misión % no coincide con el journal de ese día.', new.mission_key using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_core_mission_completions on public.core_mission_completions;
create trigger guard_core_mission_completions
  before insert or update on public.core_mission_completions
  for each row execute function public.guard_core_mission_completions();

commit;
