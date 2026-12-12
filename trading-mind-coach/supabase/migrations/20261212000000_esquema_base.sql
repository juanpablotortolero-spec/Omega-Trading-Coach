-- Migración base: esquema de producción (public) sacado con `supabase db dump`
-- el 2026-12-12. En producción se marcó como aplicada con `migration repair`;
-- en una base nueva (Staging, CI) crea todo desde cero. No editar: los cambios
-- van en migraciones nuevas.




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA "public";






CREATE OR REPLACE FUNCTION "public"."ai_mission_catalog_xp"("p_title" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $_$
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
$_$;


ALTER FUNCTION "public"."ai_mission_catalog_xp"("p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_funding_account_pnl"("p_account_id" "uuid", "p_delta" numeric, "p_user_id" "uuid", "p_reason" "text", "p_journal_entry_id" "uuid" DEFAULT NULL::"uuid") RETURNS numeric
    LANGUAGE "plpgsql"
    AS $$
declare
  v_new_balance numeric;
begin
  if p_user_id is distinct from auth.uid() then
    raise exception 'No autorizado: p_user_id no coincide con el usuario autenticado';
  end if;

  update public.funding_accounts
  set current_balance = current_balance + p_delta,
      updated_at = now()
  where id = p_account_id
    and user_id = auth.uid()
  returning current_balance into v_new_balance;

  if v_new_balance is null then
    raise exception 'Cuenta % no encontrada o no pertenece al usuario', p_account_id;
  end if;

  insert into public.funding_account_balance_events (
    funding_account_id, user_id, delta, balance_after, reason, journal_entry_id
  ) values (
    p_account_id, auth.uid(), p_delta, v_new_balance, p_reason, p_journal_entry_id
  );

  return v_new_balance;
end;
$$;


ALTER FUNCTION "public"."apply_funding_account_pnl"("p_account_id" "uuid", "p_delta" numeric, "p_user_id" "uuid", "p_reason" "text", "p_journal_entry_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_goal_progress_delta"("p_user_id" "uuid", "p_goal_id" "text", "p_delta" integer) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_new_pct integer;
begin
  update public.trading_plan
  set goals = (
    select jsonb_agg(
      case
        when g ->> 'id' = p_goal_id and g ->> 'type' = 'automatic'
          then jsonb_set(
            g,
            '{progressPct}',
            to_jsonb(greatest(0, least(100, coalesce((g ->> 'progressPct')::integer, 0) + p_delta)))
          )
        else g
      end
    )
    from jsonb_array_elements(goals) as g
  )
  where user_id = p_user_id;

  select (g ->> 'progressPct')::integer
  into v_new_pct
  from public.trading_plan, jsonb_array_elements(goals) as g
  where trading_plan.user_id = p_user_id
    and g ->> 'id' = p_goal_id
    and g ->> 'type' = 'automatic';

  return v_new_pct;
end;
$$;


ALTER FUNCTION "public"."apply_goal_progress_delta"("p_user_id" "uuid", "p_goal_id" "text", "p_delta" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_mission_progress"("p_user_id" "uuid", "p_mission_id" "uuid", "p_delta" integer) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_new_pct integer; v_reward_xp integer; v_xp_awarded boolean; v_title text;
begin
  select reward_xp, xp_awarded, title into v_reward_xp, v_xp_awarded, v_title
    from public.ai_missions where id = p_mission_id and user_id = p_user_id for update;
  if not found then return null; end if;

  update public.ai_missions
     set progress_pct = greatest(0, least(100, progress_pct + p_delta)),
         completed = (greatest(0, least(100, progress_pct + p_delta)) >= 100)
   where id = p_mission_id
   returning progress_pct into v_new_pct;

  if v_new_pct >= 100 and not v_xp_awarded then
    insert into public.virtus_ai_events (user_id, points, reason)
      values (p_user_id, v_reward_xp, 'Misión completada: ' || v_title);
    update public.ai_missions set xp_awarded = true where id = p_mission_id;
  end if;
  return v_new_pct;
end;
$$;


ALTER FUNCTION "public"."apply_mission_progress"("p_user_id" "uuid", "p_mission_id" "uuid", "p_delta" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_ai_mission"("p_mission_id" "uuid", "p_journal_entry_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."complete_ai_mission"("p_mission_id" "uuid", "p_journal_entry_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."find_profile_by_email"("p_email" "text") RETURNS TABLE("id" "uuid", "email" "text", "display_name" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select p.id, p.email, p.display_name
  from public.profiles p
  where auth.uid() is not null
    and lower(p.email) = lower(trim(p_email))
  limit 1;
$$;


ALTER FUNCTION "public"."find_profile_by_email"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_agora_member_virtus_stage"("target_user" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or target_user is null then
    return null;
  end if;

  if not exists (
    select 1 from public.agora_members m1
    join public.agora_members m2 on m1.agora_id = m2.agora_id
    where m1.user_id = v_uid and m2.user_id = target_user
  ) then
    return null;
  end if;

  return public.virtus_stage_for_points(public.virtus_total_points(target_user));
end;
$$;


ALTER FUNCTION "public"."get_agora_member_virtus_stage"("target_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_friend_virtus_stage"("target_user" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or target_user is null then
    return null;
  end if;

  if target_user <> v_uid and not exists (
    select 1 from public.friend_requests
    where status = 'accepted'
      and ((from_user = v_uid and to_user = target_user)
        or (from_user = target_user and to_user = v_uid))
  ) then
    return null;
  end if;

  return public.virtus_stage_for_points(public.virtus_total_points(target_user));
end;
$$;


ALTER FUNCTION "public"."get_friend_virtus_stage"("target_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_virtus_total"() RETURNS bigint
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select public.virtus_total_points((select auth.uid()));
$$;


ALTER FUNCTION "public"."get_my_virtus_total"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_ai_missions_rewards"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."guard_ai_missions_rewards"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_core_mission_completions"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."guard_core_mission_completions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_friend_requests"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "public"."guard_friend_requests"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_medal_unlocks"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."guard_medal_unlocks"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_weekly_missions"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."guard_weekly_missions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_agora_admin"("target_agora" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.agora_members m
    where m.agora_id = target_agora and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;


ALTER FUNCTION "public"."is_agora_admin"("target_agora" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_agora_member"("target_agora" "uuid", "target_user" "uuid") RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.agora_members m
    where m.agora_id = target_agora and m.user_id = target_user
  );
$$;


ALTER FUNCTION "public"."is_agora_member"("target_agora" "uuid", "target_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_agora_owner"("target_agora" "uuid", "target_user" "uuid") RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.agoras a
    where a.id = target_agora and a.owner_id = target_user
  );
$$;


ALTER FUNCTION "public"."is_agora_owner"("target_agora" "uuid", "target_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.journal_entries j
    where j.id = p_journal_entry_id and j.user_id = (select auth.uid())
  );
$$;


ALTER FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replace_virtus_events"("p_journal_entry_id" "uuid", "p_events" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."replace_virtus_events"("p_journal_entry_id" "uuid", "p_events" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_journal_operations"("p_journal_entry_id" "uuid", "p_operations" "jsonb", "p_funding_account_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_seal_phase2" boolean DEFAULT false) RETURNS timestamp with time zone
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_entry_date date;
  v_custom jsonb;
  v_sealed_at timestamptz;
  v_op jsonb;
  v_ord bigint;
  v_op_id uuid;
  v_account_ids uuid[];
  v_diff record;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  -- Bloquea el journal: dos sellados en paralelo del mismo día se ejecutan
  -- uno detrás del otro y no pueden duplicar el P&L.
  select entry_date, coalesce(custom_fields, '{}'::jsonb)
    into v_entry_date, v_custom
  from public.journal_entries
  where id = p_journal_entry_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Journal no encontrado';
  end if;

  if p_operations is null or jsonb_typeof(p_operations) <> 'array' then
    raise exception 'Las operaciones deben ser una lista';
  end if;
  if jsonb_array_length(p_operations) > 50 then
    raise exception 'Demasiadas operaciones en un día (máximo 50)';
  end if;

  -- Solo cuentas de fondeo del usuario. Un id que no es suyo (o de una cuenta
  -- que ya borró y sigue en el borrador del navegador) se descarta en silencio
  -- en vez de trabar el sellado: no hay nada que vincular. (La política de
  -- operation_funding_accounts solo mira la operación, no la cuenta.)
  select coalesce(array_agg(f.id), '{}')
    into v_account_ids
  from public.funding_accounts f
  where f.user_id = v_uid
    and f.id in (
      select (jsonb_array_elements_text(coalesce(op -> 'funding_account_ids', '[]'::jsonb)))::uuid
      from jsonb_array_elements(p_operations) as op
      union all
      select unnest(coalesce(p_funding_account_ids, '{}'::uuid[]))
    );

  -- Reemplazar las operaciones. Los vínculos con cuentas se van por CASCADE.
  delete from public.operations
  where journal_entry_id = p_journal_entry_id and user_id = v_uid;

  for v_op, v_ord in
    select value, ordinality from jsonb_array_elements(p_operations) with ordinality
  loop
    -- Misma regla que isPersistableOperation: sin símbolo o sin dirección la
    -- fila no se guarda (la app tampoco la cuenta).
    continue when coalesce(btrim(v_op ->> 'symbol'), '') = ''
      or coalesce(v_op ->> 'direction', '') = '';

    insert into public.operations (
      journal_entry_id, user_id, entry_date, symbol, direction, model, quality,
      session, entry_price, stop_loss, take_profit, risk_reward, pnl, outcome,
      lesson, broke_plan, screenshots, lot_size, entry_time, exit_time,
      broker_source, is_auto_synced, account_label, created_at
    ) values (
      p_journal_entry_id, v_uid, v_entry_date,
      upper(btrim(v_op ->> 'symbol')),
      v_op ->> 'direction',
      nullif(v_op ->> 'model', ''),
      v_op ->> 'quality',
      v_op ->> 'session',
      (v_op ->> 'entry_price')::numeric,
      (v_op ->> 'stop_loss')::numeric,
      (v_op ->> 'take_profit')::numeric,
      nullif(v_op ->> 'risk_reward', ''),
      (v_op ->> 'pnl')::numeric,
      v_op ->> 'outcome',
      nullif(v_op ->> 'lesson', ''),
      coalesce((v_op ->> 'broke_plan')::boolean, false),
      -- Un null de JSON no es NULL de SQL: sin este case quedaría `null` en una
      -- columna que las pantallas recorren como lista.
      case when jsonb_typeof(v_op -> 'screenshots') = 'array' then v_op -> 'screenshots' else '[]'::jsonb end,
      (v_op ->> 'lot_size')::numeric,
      (v_op ->> 'entry_time')::timestamptz,
      (v_op ->> 'exit_time')::timestamptz,
      v_op ->> 'broker_source',
      coalesce((v_op ->> 'is_auto_synced')::boolean, false),
      v_op ->> 'account_label',
      -- Todas las filas de una transacción comparten now(); el microsegundo
      -- extra conserva el orden en que el usuario las cargó (getOperations
      -- ordena por created_at).
      now() + make_interval(secs => v_ord / 1000000.0)
    )
    returning id into v_op_id;

    insert into public.operation_funding_accounts (operation_id, funding_account_id)
    select distinct v_op_id, (x)::uuid
    from jsonb_array_elements_text(coalesce(v_op -> 'funding_account_ids', '[]'::jsonb)) as x
    where (x)::uuid = any (v_account_ids);
  end loop;

  -- Cuentas asociadas al journal (null = no tocarlas).
  if p_funding_account_ids is not null then
    delete from public.journal_funding_accounts
    where journal_entry_id = p_journal_entry_id and user_id = v_uid;

    insert into public.journal_funding_accounts (user_id, journal_entry_id, funding_account_id)
    select distinct v_uid, p_journal_entry_id, a
    from unnest(p_funding_account_ids) as a
    where a = any (v_account_ids);
  end if;

  if not p_seal_phase2 then
    return null;
  end if;

  -- P&L por diferencia: lo que dicen las operaciones guardadas menos lo que
  -- ya se aplicó por este journal a cada cuenta.
  for v_diff in
    with objetivo as (
      select ofa.funding_account_id as account_id, sum(o.pnl) as amount
      from public.operations o
      join public.operation_funding_accounts ofa on ofa.operation_id = o.id
      where o.journal_entry_id = p_journal_entry_id
        and o.user_id = v_uid
        and o.pnl is not null
      group by ofa.funding_account_id
    ),
    aplicado as (
      select e.funding_account_id as account_id, sum(e.delta) as amount
      from public.funding_account_balance_events e
      where e.journal_entry_id = p_journal_entry_id
        and e.user_id = v_uid
        and e.reason = 'journal_pnl_sync'
      group by e.funding_account_id
    )
    select coalesce(o.account_id, a.account_id) as account_id,
           coalesce(o.amount, 0) - coalesce(a.amount, 0) as delta
    from objetivo o
    full join aplicado a on a.account_id = o.account_id
    order by 1
  loop
    if v_diff.delta <> 0 then
      perform public.apply_funding_account_pnl(
        v_diff.account_id, v_diff.delta, v_uid, 'journal_pnl_sync', p_journal_entry_id
      );
    end if;
  end loop;

  -- Marca de Fase 2 sellada, en la misma transacción: nunca queda un día
  -- "sellado" sin sus operaciones. Si ya estaba sellada se conserva la fecha.
  v_sealed_at := coalesce((v_custom ->> 'phase2_sealed_at')::timestamptz, now());
  update public.journal_entries
  set custom_fields = v_custom || jsonb_build_object('phase2_sealed_at', v_sealed_at)
  where id = p_journal_entry_id;

  return v_sealed_at;
end;
$$;


ALTER FUNCTION "public"."save_journal_operations"("p_journal_entry_id" "uuid", "p_operations" "jsonb", "p_funding_account_ids" "uuid"[], "p_seal_phase2" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_agoras"("query" "text") RETURNS TABLE("id" "uuid", "name" "text", "member_count" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select a.id, a.name, (select count(*) from agora_members m where m.agora_id = a.id) as member_count
  from agoras a
  where a.name ilike '%' || query || '%'
    and a.id not in (select agora_id from agora_members where user_id = auth.uid())
  order by a.name asc
  limit 20;
$$;


ALTER FUNCTION "public"."search_agoras"("query" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_emotion_counts"("p_emotions" "jsonb", OUT "constructive" integer, OUT "total" integer) RETURNS "record"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  select
    count(*) filter (where e in ('Calma', 'Disciplina', 'Seguridad', 'Paciencia'))::integer,
    count(*)::integer
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_emotions) = 'array' then p_emotions else '[]'::jsonb end
  ) as x(e)
$$;


ALTER FUNCTION "public"."virtus_emotion_counts"("p_emotions" "jsonb", OUT "constructive" integer, OUT "total" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_points_allowed"("p_label" "text", "p_points" integer) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."virtus_points_allowed"("p_label" "text", "p_points" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_quiz_completed"("p_quiz" "jsonb") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  select bool_and(jsonb_typeof(coalesce(p_quiz, '{}'::jsonb) -> k -> 'answer') is distinct from 'null')
  from unnest(array[
    'bias_correct', 'dol_liquidated', 'price_reading', 'narrative_respected',
    'setup_params', 'risk_respected', 'psychology'
  ]) as q(k)
$$;


ALTER FUNCTION "public"."virtus_quiz_completed"("p_quiz" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_seal_base_points"("p_label" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."virtus_seal_base_points"("p_label" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_stage_for_points"("p_points" bigint) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  select case
    when p_points >= 37500 then 'OMEGA'
    when p_points >= 17500 then 'KAIROS'
    when p_points >= 7500 then 'PRAXIS'
    when p_points >= 2500 then 'ETHOS'
    else 'LOGOS'
  end;
$$;


ALTER FUNCTION "public"."virtus_stage_for_points"("p_points" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."virtus_total_points"("p_user" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select coalesce((select sum(points) from public.virtus_events where user_id = p_user), 0)
       + coalesce((select sum(points) from public.weekly_missions where user_id = p_user), 0)
       + coalesce((select sum(points) from public.medal_unlocks where user_id = p_user), 0);
$$;


ALTER FUNCTION "public"."virtus_total_points"("p_user" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."agora_files" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "agora_id" "uuid" NOT NULL,
    "uploader_id" "uuid" NOT NULL,
    "file_name" "text" NOT NULL,
    "storage_path" "text" NOT NULL,
    "size_bytes" bigint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "title" "text"
);


ALTER TABLE "public"."agora_files" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."agora_join_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "agora_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "responded_at" timestamp with time zone,
    CONSTRAINT "agora_join_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."agora_join_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."agora_members" (
    "agora_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "joined_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "role" "text" DEFAULT 'member'::"text" NOT NULL,
    CONSTRAINT "agora_members_role_check" CHECK (("role" = ANY (ARRAY['member'::"text", 'admin'::"text"])))
);


ALTER TABLE "public"."agora_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."agora_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "agora_id" "uuid" NOT NULL,
    "author_id" "uuid" NOT NULL,
    "message" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."agora_messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."agoras" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."agoras" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ai_missions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "description" "text" NOT NULL,
    "reward_xp" integer DEFAULT 0 NOT NULL,
    "completed" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "frequency" "text" DEFAULT 'unica'::"text" NOT NULL,
    "xp_awarded" boolean DEFAULT false NOT NULL,
    "audit_date" "date",
    "progress_pct" integer DEFAULT 0 NOT NULL,
    "expires_at" timestamp with time zone,
    "requires_reflection" boolean DEFAULT false NOT NULL,
    "reflection_answer" "text",
    "reflection_answered_at" timestamp with time zone,
    "expired_at" timestamp with time zone,
    CONSTRAINT "ai_missions_progress_pct_check" CHECK ((("progress_pct" >= 0) AND ("progress_pct" <= 100)))
);


ALTER TABLE "public"."ai_missions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."core_mission_completions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "mission_key" "text" NOT NULL,
    "entry_date" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."core_mission_completions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."entry_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "journal_entry_id" "uuid" NOT NULL,
    "author_id" "uuid" NOT NULL,
    "message" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."entry_feedback" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."friend_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "from_user" "uuid" NOT NULL,
    "to_user" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "responded_at" timestamp with time zone,
    CONSTRAINT "friend_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text", 'declined'::"text"])))
);


ALTER TABLE "public"."friend_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."funding_account_balance_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "funding_account_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "delta" numeric NOT NULL,
    "balance_after" numeric NOT NULL,
    "reason" "text" NOT NULL,
    "journal_entry_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."funding_account_balance_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."funding_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "account_name" "text" NOT NULL,
    "starting_balance" numeric NOT NULL,
    "current_balance" numeric NOT NULL,
    "profit_target" numeric NOT NULL,
    "drawdown_limit" numeric NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "account_type" "text" DEFAULT 'PA'::"text" NOT NULL,
    "account_number" "text",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "drawdown_type" "text" DEFAULT 'EOD'::"text" NOT NULL,
    "daily_loss_limit" numeric,
    CONSTRAINT "funding_accounts_account_type_check" CHECK (("account_type" = ANY (ARRAY['EVAL'::"text", 'PA'::"text"]))),
    CONSTRAINT "funding_accounts_drawdown_type_check" CHECK (("drawdown_type" = ANY (ARRAY['EOD'::"text", 'TRAILING'::"text", 'DAILY'::"text"]))),
    CONSTRAINT "funding_accounts_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'breached'::"text", 'passed'::"text", 'inactive'::"text"])))
);


ALTER TABLE "public"."funding_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."funding_payouts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "funding_account_id" "uuid",
    "amount" numeric NOT NULL,
    "payout_date" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."funding_payouts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."goal_notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "goal_id" "text" NOT NULL,
    "goal_text" "text" NOT NULL,
    "note" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."goal_notes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "entry_date" "date" NOT NULL,
    "ami_winrate" numeric,
    "x2c_winrate" numeric,
    "directriz" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "emotional_state" "text",
    "market_context" "text",
    "top_down" "jsonb",
    "custom_fields" "jsonb",
    "screenshots" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "post_market_analysis" "text",
    "scenario_id" "text",
    "followed_scenario" boolean,
    "discipline_break_reason" "text",
    "discipline_break_note" "text"
);


ALTER TABLE "public"."journal_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_funding_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "journal_entry_id" "uuid" NOT NULL,
    "funding_account_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."journal_funding_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_shares" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "journal_entry_id" "uuid" NOT NULL,
    "from_user" "uuid" NOT NULL,
    "to_user" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "agora_id" "uuid"
);


ALTER TABLE "public"."journal_shares" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."journal_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "sections" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."journal_templates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."medal_unlocks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "mission_key" "text" NOT NULL,
    "tier_index" smallint NOT NULL,
    "tier_name" "text" NOT NULL,
    "points" integer NOT NULL,
    "unlocked_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."medal_unlocks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."omega_briefings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "briefing_date" "date" NOT NULL,
    "content" "text" NOT NULL,
    "acknowledged_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."omega_briefings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."operation_funding_accounts" (
    "operation_id" "uuid" NOT NULL,
    "funding_account_id" "uuid" NOT NULL
);


ALTER TABLE "public"."operation_funding_accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."operations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "journal_entry_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "entry_date" "date" NOT NULL,
    "symbol" "text" NOT NULL,
    "direction" "text",
    "model" "text",
    "quality" "text",
    "session" "text",
    "entry_price" numeric,
    "stop_loss" numeric,
    "take_profit" numeric,
    "risk_reward" "text",
    "pnl" numeric,
    "lesson" "text",
    "broke_plan" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "outcome" "text",
    "screenshots" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "lot_size" numeric,
    "entry_time" timestamp with time zone,
    "exit_time" timestamp with time zone,
    "broker_source" "text",
    "is_auto_synced" boolean DEFAULT false NOT NULL,
    "account_label" "text",
    CONSTRAINT "operations_direction_check" CHECK (("direction" = ANY (ARRAY['long'::"text", 'short'::"text"]))),
    CONSTRAINT "operations_outcome_check" CHECK (("outcome" = ANY (ARRAY['TP'::"text", 'SL'::"text", 'BE'::"text"]))),
    CONSTRAINT "operations_quality_check" CHECK (("quality" = ANY (ARRAY['A+'::"text", 'A'::"text", 'B'::"text"]))),
    CONSTRAINT "operations_session_check" CHECK (("session" = ANY (ARRAY['london_open'::"text", 'ny_am'::"text", 'ny_pm'::"text", 'outside_window'::"text"])))
);


ALTER TABLE "public"."operations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."post_session_responses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "bias_correct" boolean,
    "dol_swept" boolean,
    "price_reading" integer,
    "narrative_followed" boolean,
    "setup_compliant" "text",
    "risk_respected" "text",
    "psychology_rating" "text",
    "predominant_emotions" "text"[],
    "notes_bias" "text",
    "notes_dol" "text",
    "notes_price" "text",
    "notes_narrative" "text",
    "notes_setup" "text",
    "notes_risk" "text",
    "notes_psychology" "text",
    "additional_comments" "text",
    "ataraxia_score" integer,
    "decision_making" "text",
    "process_consistency" "text",
    "hardest_moment" "text",
    "mental_energy" "text",
    "next_morning_plan" "text",
    "next_move" "text",
    "journal_entry_id" "uuid",
    CONSTRAINT "post_session_responses_price_reading_check" CHECK ((("price_reading" >= 1) AND ("price_reading" <= 5)))
);


ALTER TABLE "public"."post_session_responses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pre_session_responses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "timezone"('utc'::"text", "now"()) NOT NULL,
    "why_trading" "text" NOT NULL,
    "mindset" "text" NOT NULL,
    "feeling" "text" NOT NULL,
    "intentions" "text"[],
    "sleep_hours" numeric(3,1),
    "caffeine_mg" integer,
    "exercised" boolean DEFAULT false,
    "life_stressors" "text"
);


ALTER TABLE "public"."pre_session_responses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "display_name" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "last_seen_at" timestamp with time zone,
    "peak_virtus_total" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."trading_plan" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "trader_type" "text",
    "session_time" "text",
    "schedule_start" "text",
    "schedule_end" "text",
    "max_trades_per_session" "text",
    "no_trade_days" "text",
    "setups" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "risk_management" "text",
    "position_management" "text",
    "max_weekly_drawdown" "text",
    "losing_streak_plan" "text",
    "macro_event_plan" "text",
    "psychological_rules" "text",
    "market_analysis_rules" "text",
    "capital_preservation_rules" "text",
    "payout_plan" "text",
    "goals" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "extra_notes" "text",
    "onboarding_completed" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "terms_accepted_at" timestamp with time zone,
    "terms_version" "text",
    "scenarios" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "quality_tiers" "jsonb" DEFAULT '["A+", "A", "B", "No ejecuté"]'::"jsonb" NOT NULL,
    "trades_crypto" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."trading_plan" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."virtus_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "journal_entry_id" "uuid",
    "label" "text" NOT NULL,
    "points" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "detail" "text"
);


ALTER TABLE "public"."virtus_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."weekday_playbook" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "weekday" smallint NOT NULL,
    "leading_model" "text",
    "ami_target_winrate" numeric,
    "x2c_target_winrate" numeric,
    "ipda_profile" "text",
    "directriz_titulo" "text",
    "directriz_detalle" "text",
    "nota_secundaria" "text",
    "tags" "text"[],
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "weekday_playbook_leading_model_check" CHECK (("leading_model" = ANY (ARRAY['A.M.I.'::"text", 'X-2C'::"text"]))),
    CONSTRAINT "weekday_playbook_weekday_check" CHECK ((("weekday" >= 1) AND ("weekday" <= 5)))
);


ALTER TABLE "public"."weekday_playbook" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."weekly_missions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "week_start" "date" NOT NULL,
    "mission_key" "text" NOT NULL,
    "points" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."weekly_missions" OWNER TO "postgres";


ALTER TABLE ONLY "public"."agora_files"
    ADD CONSTRAINT "agora_files_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."agora_join_requests"
    ADD CONSTRAINT "agora_join_requests_agora_id_user_id_key" UNIQUE ("agora_id", "user_id");



ALTER TABLE ONLY "public"."agora_join_requests"
    ADD CONSTRAINT "agora_join_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."agora_members"
    ADD CONSTRAINT "agora_members_pkey" PRIMARY KEY ("agora_id", "user_id");



ALTER TABLE ONLY "public"."agora_messages"
    ADD CONSTRAINT "agora_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."agoras"
    ADD CONSTRAINT "agoras_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."ai_missions"
    ADD CONSTRAINT "ai_missions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."core_mission_completions"
    ADD CONSTRAINT "core_mission_completions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."core_mission_completions"
    ADD CONSTRAINT "core_mission_completions_user_id_mission_key_entry_date_key" UNIQUE ("user_id", "mission_key", "entry_date");



ALTER TABLE ONLY "public"."entry_feedback"
    ADD CONSTRAINT "entry_feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_from_user_to_user_key" UNIQUE ("from_user", "to_user");



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."funding_account_balance_events"
    ADD CONSTRAINT "funding_account_balance_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."funding_accounts"
    ADD CONSTRAINT "funding_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."funding_payouts"
    ADD CONSTRAINT "funding_payouts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."goal_notes"
    ADD CONSTRAINT "goal_progress_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_user_id_entry_date_key" UNIQUE ("user_id", "entry_date");



ALTER TABLE ONLY "public"."journal_funding_accounts"
    ADD CONSTRAINT "journal_funding_accounts_journal_entry_id_funding_account_i_key" UNIQUE ("journal_entry_id", "funding_account_id");



ALTER TABLE ONLY "public"."journal_funding_accounts"
    ADD CONSTRAINT "journal_funding_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_journal_entry_id_to_user_key" UNIQUE ("journal_entry_id", "to_user");



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_templates"
    ADD CONSTRAINT "journal_templates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."journal_templates"
    ADD CONSTRAINT "journal_templates_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."medal_unlocks"
    ADD CONSTRAINT "medal_unlocks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."medal_unlocks"
    ADD CONSTRAINT "medal_unlocks_user_id_mission_key_tier_index_key" UNIQUE ("user_id", "mission_key", "tier_index");



ALTER TABLE ONLY "public"."omega_briefings"
    ADD CONSTRAINT "omega_briefings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."omega_briefings"
    ADD CONSTRAINT "omega_briefings_user_id_briefing_date_key" UNIQUE ("user_id", "briefing_date");



ALTER TABLE ONLY "public"."operation_funding_accounts"
    ADD CONSTRAINT "operation_funding_accounts_pkey" PRIMARY KEY ("operation_id", "funding_account_id");



ALTER TABLE ONLY "public"."operations"
    ADD CONSTRAINT "operations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."post_session_responses"
    ADD CONSTRAINT "post_session_responses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pre_session_responses"
    ADD CONSTRAINT "pre_session_responses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."trading_plan"
    ADD CONSTRAINT "trading_plan_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."trading_plan"
    ADD CONSTRAINT "trading_plan_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."virtus_events"
    ADD CONSTRAINT "virtus_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."weekday_playbook"
    ADD CONSTRAINT "weekday_playbook_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."weekday_playbook"
    ADD CONSTRAINT "weekday_playbook_user_id_weekday_key" UNIQUE ("user_id", "weekday");



ALTER TABLE ONLY "public"."weekly_missions"
    ADD CONSTRAINT "weekly_missions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."weekly_missions"
    ADD CONSTRAINT "weekly_missions_user_id_week_start_mission_key_key" UNIQUE ("user_id", "week_start", "mission_key");



CREATE INDEX "agora_files_agora_id_idx" ON "public"."agora_files" USING "btree" ("agora_id");



CREATE INDEX "agora_files_uploader_id_idx" ON "public"."agora_files" USING "btree" ("uploader_id");



CREATE INDEX "agora_join_requests_user_id_idx" ON "public"."agora_join_requests" USING "btree" ("user_id");



CREATE INDEX "agora_members_user_id_idx" ON "public"."agora_members" USING "btree" ("user_id");



CREATE INDEX "agora_messages_agora_id_created_at_idx" ON "public"."agora_messages" USING "btree" ("agora_id", "created_at");



CREATE INDEX "agora_messages_author_id_idx" ON "public"."agora_messages" USING "btree" ("author_id");



CREATE INDEX "agoras_owner_id_idx" ON "public"."agoras" USING "btree" ("owner_id");



CREATE INDEX "ai_missions_user_id_created_at_idx" ON "public"."ai_missions" USING "btree" ("user_id", "created_at");



CREATE INDEX "entry_feedback_author_id_idx" ON "public"."entry_feedback" USING "btree" ("author_id");



CREATE INDEX "entry_feedback_journal_entry_id_idx" ON "public"."entry_feedback" USING "btree" ("journal_entry_id");



CREATE INDEX "friend_requests_to_user_idx" ON "public"."friend_requests" USING "btree" ("to_user");



CREATE INDEX "funding_account_balance_events_funding_account_id_idx" ON "public"."funding_account_balance_events" USING "btree" ("funding_account_id");



CREATE INDEX "funding_account_balance_events_journal_entry_id_idx" ON "public"."funding_account_balance_events" USING "btree" ("journal_entry_id");



CREATE INDEX "funding_account_balance_events_user_id_idx" ON "public"."funding_account_balance_events" USING "btree" ("user_id");



CREATE INDEX "funding_accounts_user_id_idx" ON "public"."funding_accounts" USING "btree" ("user_id");



CREATE INDEX "funding_payouts_funding_account_id_idx" ON "public"."funding_payouts" USING "btree" ("funding_account_id");



CREATE INDEX "funding_payouts_user_id_idx" ON "public"."funding_payouts" USING "btree" ("user_id");



CREATE INDEX "goal_notes_user_id_goal_id_idx" ON "public"."goal_notes" USING "btree" ("user_id", "goal_id");



CREATE INDEX "journal_funding_accounts_funding_account_id_idx" ON "public"."journal_funding_accounts" USING "btree" ("funding_account_id");



CREATE INDEX "journal_funding_accounts_user_id_idx" ON "public"."journal_funding_accounts" USING "btree" ("user_id");



CREATE INDEX "journal_shares_agora_id_idx" ON "public"."journal_shares" USING "btree" ("agora_id");



CREATE INDEX "journal_shares_from_user_idx" ON "public"."journal_shares" USING "btree" ("from_user");



CREATE INDEX "journal_shares_to_user_created_at_idx" ON "public"."journal_shares" USING "btree" ("to_user", "created_at");



CREATE INDEX "operation_funding_accounts_funding_account_id_idx" ON "public"."operation_funding_accounts" USING "btree" ("funding_account_id");



CREATE INDEX "operations_journal_entry_id_idx" ON "public"."operations" USING "btree" ("journal_entry_id");



CREATE INDEX "operations_user_id_entry_date_idx" ON "public"."operations" USING "btree" ("user_id", "entry_date");



CREATE INDEX "post_session_responses_journal_entry_id_idx" ON "public"."post_session_responses" USING "btree" ("journal_entry_id");



CREATE UNIQUE INDEX "post_session_responses_user_journal_key" ON "public"."post_session_responses" USING "btree" ("user_id", "journal_entry_id");



CREATE INDEX "pre_session_responses_user_id_created_at_idx" ON "public"."pre_session_responses" USING "btree" ("user_id", "created_at");



CREATE INDEX "virtus_events_journal_entry_id_idx" ON "public"."virtus_events" USING "btree" ("journal_entry_id");



CREATE INDEX "virtus_events_user_id_created_at_idx" ON "public"."virtus_events" USING "btree" ("user_id", "created_at");



CREATE OR REPLACE TRIGGER "guard_ai_missions_rewards" BEFORE INSERT OR UPDATE ON "public"."ai_missions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_ai_missions_rewards"();



CREATE OR REPLACE TRIGGER "guard_core_mission_completions" BEFORE INSERT OR UPDATE ON "public"."core_mission_completions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_core_mission_completions"();



CREATE OR REPLACE TRIGGER "guard_friend_requests" BEFORE UPDATE ON "public"."friend_requests" FOR EACH ROW EXECUTE FUNCTION "public"."guard_friend_requests"();



CREATE OR REPLACE TRIGGER "guard_medal_unlocks" BEFORE INSERT OR UPDATE ON "public"."medal_unlocks" FOR EACH ROW EXECUTE FUNCTION "public"."guard_medal_unlocks"();



CREATE OR REPLACE TRIGGER "guard_weekly_missions" BEFORE INSERT ON "public"."weekly_missions" FOR EACH ROW EXECUTE FUNCTION "public"."guard_weekly_missions"();



ALTER TABLE ONLY "public"."agora_files"
    ADD CONSTRAINT "agora_files_agora_id_fkey" FOREIGN KEY ("agora_id") REFERENCES "public"."agoras"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_files"
    ADD CONSTRAINT "agora_files_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_join_requests"
    ADD CONSTRAINT "agora_join_requests_agora_id_fkey" FOREIGN KEY ("agora_id") REFERENCES "public"."agoras"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_join_requests"
    ADD CONSTRAINT "agora_join_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_members"
    ADD CONSTRAINT "agora_members_agora_id_fkey" FOREIGN KEY ("agora_id") REFERENCES "public"."agoras"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_members"
    ADD CONSTRAINT "agora_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_messages"
    ADD CONSTRAINT "agora_messages_agora_id_fkey" FOREIGN KEY ("agora_id") REFERENCES "public"."agoras"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agora_messages"
    ADD CONSTRAINT "agora_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."agoras"
    ADD CONSTRAINT "agoras_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ai_missions"
    ADD CONSTRAINT "ai_missions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."core_mission_completions"
    ADD CONSTRAINT "core_mission_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."entry_feedback"
    ADD CONSTRAINT "entry_feedback_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."entry_feedback"
    ADD CONSTRAINT "entry_feedback_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_from_user_fkey" FOREIGN KEY ("from_user") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friend_requests"
    ADD CONSTRAINT "friend_requests_to_user_fkey" FOREIGN KEY ("to_user") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."funding_account_balance_events"
    ADD CONSTRAINT "funding_account_balance_events_funding_account_id_fkey" FOREIGN KEY ("funding_account_id") REFERENCES "public"."funding_accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."funding_account_balance_events"
    ADD CONSTRAINT "funding_account_balance_events_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."funding_account_balance_events"
    ADD CONSTRAINT "funding_account_balance_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."funding_accounts"
    ADD CONSTRAINT "funding_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."funding_payouts"
    ADD CONSTRAINT "funding_payouts_funding_account_id_fkey" FOREIGN KEY ("funding_account_id") REFERENCES "public"."funding_accounts"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."funding_payouts"
    ADD CONSTRAINT "funding_payouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."goal_notes"
    ADD CONSTRAINT "goal_progress_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_entries"
    ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_funding_accounts"
    ADD CONSTRAINT "journal_funding_accounts_funding_account_id_fkey" FOREIGN KEY ("funding_account_id") REFERENCES "public"."funding_accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_funding_accounts"
    ADD CONSTRAINT "journal_funding_accounts_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_funding_accounts"
    ADD CONSTRAINT "journal_funding_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_agora_id_fkey" FOREIGN KEY ("agora_id") REFERENCES "public"."agoras"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_from_user_fkey" FOREIGN KEY ("from_user") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_shares"
    ADD CONSTRAINT "journal_shares_to_user_fkey" FOREIGN KEY ("to_user") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."journal_templates"
    ADD CONSTRAINT "journal_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."medal_unlocks"
    ADD CONSTRAINT "medal_unlocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."omega_briefings"
    ADD CONSTRAINT "omega_briefings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operation_funding_accounts"
    ADD CONSTRAINT "operation_funding_accounts_funding_account_id_fkey" FOREIGN KEY ("funding_account_id") REFERENCES "public"."funding_accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operation_funding_accounts"
    ADD CONSTRAINT "operation_funding_accounts_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "public"."operations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operations"
    ADD CONSTRAINT "operations_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."operations"
    ADD CONSTRAINT "operations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."post_session_responses"
    ADD CONSTRAINT "post_session_responses_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."post_session_responses"
    ADD CONSTRAINT "post_session_responses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pre_session_responses"
    ADD CONSTRAINT "pre_session_responses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."trading_plan"
    ADD CONSTRAINT "trading_plan_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."virtus_events"
    ADD CONSTRAINT "virtus_events_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."virtus_events"
    ADD CONSTRAINT "virtus_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."weekday_playbook"
    ADD CONSTRAINT "weekday_playbook_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."weekly_missions"
    ADD CONSTRAINT "weekly_missions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Users can manage their own post_session_responses" ON "public"."post_session_responses" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "Users can manage their own pre_session_responses" ON "public"."pre_session_responses" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "acknowledge own omega_briefings" ON "public"."omega_briefings" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "add feedback on visible entries" ON "public"."entry_feedback" FOR INSERT WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "author_id") AND (EXISTS ( SELECT 1
   FROM "public"."journal_entries" "je"
  WHERE ("je"."id" = "entry_feedback"."journal_entry_id")))));



ALTER TABLE "public"."agora_files" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "agora_files_admin_delete" ON "public"."agora_files" FOR DELETE USING (("agora_id" IN ( SELECT "agora_members"."agora_id"
   FROM "public"."agora_members"
  WHERE (("agora_members"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("agora_members"."role" = 'admin'::"text")))));



CREATE POLICY "agora_files_delete" ON "public"."agora_files" FOR DELETE USING ((("uploader_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("agora_id" IN ( SELECT "agoras"."id"
   FROM "public"."agoras"
  WHERE ("agoras"."owner_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "agora_files_insert" ON "public"."agora_files" FOR INSERT WITH CHECK ((("uploader_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("agora_id" IN ( SELECT "agora_members"."agora_id"
   FROM "public"."agora_members"
  WHERE ("agora_members"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "agora_files_select" ON "public"."agora_files" FOR SELECT USING (("agora_id" IN ( SELECT "agora_members"."agora_id"
   FROM "public"."agora_members"
  WHERE ("agora_members"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."agora_join_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "agora_join_requests_insert" ON "public"."agora_join_requests" FOR INSERT WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "agora_join_requests_select" ON "public"."agora_join_requests" FOR SELECT USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("agora_id" IN ( SELECT "agoras"."id"
   FROM "public"."agoras"
  WHERE ("agoras"."owner_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "agora_join_requests_update" ON "public"."agora_join_requests" FOR UPDATE USING (("agora_id" IN ( SELECT "agoras"."id"
   FROM "public"."agoras"
  WHERE ("agoras"."owner_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."agora_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "agora_members_admin_delete" ON "public"."agora_members" FOR DELETE USING (("public"."is_agora_admin"("agora_id") AND ("user_id" <> ( SELECT "a"."owner_id"
   FROM "public"."agoras" "a"
  WHERE ("a"."id" = "agora_members"."agora_id")))));



CREATE POLICY "agora_members_admin_insert" ON "public"."agora_members" FOR INSERT WITH CHECK ((("role" = 'member'::"text") AND "public"."is_agora_admin"("agora_id")));



CREATE POLICY "agora_members_owner_update_role" ON "public"."agora_members" FOR UPDATE USING (("agora_id" IN ( SELECT "agoras"."id"
   FROM "public"."agoras"
  WHERE ("agoras"."owner_id" = ( SELECT "auth"."uid"() AS "uid"))))) WITH CHECK (("agora_id" IN ( SELECT "agoras"."id"
   FROM "public"."agoras"
  WHERE ("agoras"."owner_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."agora_messages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "agora_messages_insert" ON "public"."agora_messages" FOR INSERT WITH CHECK ((("author_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("agora_id" IN ( SELECT "agora_members"."agora_id"
   FROM "public"."agora_members"
  WHERE ("agora_members"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "agora_messages_select" ON "public"."agora_messages" FOR SELECT USING (("agora_id" IN ( SELECT "agora_members"."agora_id"
   FROM "public"."agora_members"
  WHERE ("agora_members"."user_id" = ( SELECT "auth"."uid"() AS "uid")))));



ALTER TABLE "public"."agoras" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ai_missions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "answer own mission reflection" ON "public"."ai_missions" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "balance events own journal and account" ON "public"."funding_account_balance_events" AS RESTRICTIVE FOR INSERT WITH CHECK (((("journal_entry_id" IS NULL) OR "public"."owns_journal_entry"("journal_entry_id")) AND (EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "funding_account_balance_events"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."core_mission_completions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "create shares with accepted friends" ON "public"."journal_shares" FOR INSERT WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "from_user") AND "public"."owns_journal_entry"("journal_entry_id") AND ((EXISTS ( SELECT 1
   FROM "public"."friend_requests" "fr"
  WHERE (("fr"."status" = 'accepted'::"text") AND ((("fr"."from_user" = ( SELECT "auth"."uid"() AS "uid")) AND ("fr"."to_user" = "journal_shares"."to_user")) OR (("fr"."to_user" = ( SELECT "auth"."uid"() AS "uid")) AND ("fr"."from_user" = "journal_shares"."to_user")))))) OR (("agora_id" IS NOT NULL) AND "public"."is_agora_member"("agora_id", ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_agora_member"("agora_id", "to_user")))));



CREATE POLICY "delete own core_mission_completions" ON "public"."core_mission_completions" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "delete own feedback" ON "public"."entry_feedback" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "author_id"));



CREATE POLICY "delete own friend requests" ON "public"."friend_requests" FOR DELETE USING (((( SELECT "auth"."uid"() AS "uid") = "from_user") OR (( SELECT "auth"."uid"() AS "uid") = "to_user")));



CREATE POLICY "delete own funding_accounts" ON "public"."funding_accounts" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "delete own funding_payouts" ON "public"."funding_payouts" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "delete own journal_entries" ON "public"."journal_entries" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "delete own journal_funding_accounts" ON "public"."journal_funding_accounts" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "delete own shares" ON "public"."journal_shares" FOR DELETE USING ((( SELECT "auth"."uid"() AS "uid") = "from_user"));



ALTER TABLE "public"."entry_feedback" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "friend requests start pending" ON "public"."friend_requests" AS RESTRICTIVE FOR INSERT WITH CHECK (("status" = 'pending'::"text"));



ALTER TABLE "public"."friend_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."funding_account_balance_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."funding_accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."funding_payouts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "funding_payouts own account" ON "public"."funding_payouts" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((("funding_account_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "funding_payouts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "funding_payouts own account update" ON "public"."funding_payouts" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING (true) WITH CHECK ((("funding_account_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "funding_payouts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."goal_notes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "insert own ai_missions" ON "public"."ai_missions" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own core_mission_completions" ON "public"."core_mission_completions" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own funding_account_balance_events" ON "public"."funding_account_balance_events" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own funding_accounts" ON "public"."funding_accounts" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own funding_payouts" ON "public"."funding_payouts" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own goal_notes" ON "public"."goal_notes" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own journal_entries" ON "public"."journal_entries" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own journal_funding_accounts" ON "public"."journal_funding_accounts" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own medal_unlocks" ON "public"."medal_unlocks" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own omega_briefings" ON "public"."omega_briefings" FOR INSERT WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "insert own weekly missions" ON "public"."weekly_missions" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



ALTER TABLE "public"."journal_entries" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."journal_funding_accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "journal_funding_accounts own journal and account" ON "public"."journal_funding_accounts" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."journal_entries" "j"
  WHERE (("j"."id" = "journal_funding_accounts"."journal_entry_id") AND ("j"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "journal_funding_accounts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "journal_funding_accounts own journal and account update" ON "public"."journal_funding_accounts" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING (true) WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."journal_entries" "j"
  WHERE (("j"."id" = "journal_funding_accounts"."journal_entry_id") AND ("j"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))) AND (EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "journal_funding_accounts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."journal_shares" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."journal_templates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "leave or owner removes" ON "public"."agora_members" FOR DELETE USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_agora_owner"("agora_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "manage own operation_funding_accounts" ON "public"."operation_funding_accounts" USING ((( SELECT "auth"."uid"() AS "uid") = ( SELECT "operations"."user_id"
   FROM "public"."operations"
  WHERE ("operations"."id" = "operation_funding_accounts"."operation_id")))) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = ( SELECT "operations"."user_id"
   FROM "public"."operations"
  WHERE ("operations"."id" = "operation_funding_accounts"."operation_id"))));



ALTER TABLE "public"."medal_unlocks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "members can view membership of their agoras" ON "public"."agora_members" FOR SELECT USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_agora_member"("agora_id", ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_agora_owner"("agora_id", ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "members can view their agoras" ON "public"."agoras" FOR SELECT USING ((("owner_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_agora_member"("id", ( SELECT "auth"."uid"() AS "uid"))));



ALTER TABLE "public"."omega_briefings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."operation_funding_accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "operation_funding_accounts own account insert" ON "public"."operation_funding_accounts" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "operation_funding_accounts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "operation_funding_accounts own account update" ON "public"."operation_funding_accounts" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING (true) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."funding_accounts" "f"
  WHERE (("f"."id" = "operation_funding_accounts"."funding_account_id") AND ("f"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



ALTER TABLE "public"."operations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "operations own journal insert" ON "public"."operations" AS RESTRICTIVE FOR INSERT WITH CHECK ("public"."owns_journal_entry"("journal_entry_id"));



CREATE POLICY "operations own journal update" ON "public"."operations" AS RESTRICTIVE FOR UPDATE USING (true) WITH CHECK ("public"."owns_journal_entry"("journal_entry_id"));



CREATE POLICY "own operations" ON "public"."operations" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "owner can add members" ON "public"."agora_members" FOR INSERT WITH CHECK ("public"."is_agora_owner"("agora_id", ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "owner can create agoras" ON "public"."agoras" FOR INSERT WITH CHECK (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "owner can delete own agoras" ON "public"."agoras" FOR DELETE USING (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."post_session_responses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "post_session_responses insert own journal" ON "public"."post_session_responses" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((("journal_entry_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."journal_entries" "j"
  WHERE (("j"."id" = "post_session_responses"."journal_entry_id") AND ("j"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "post_session_responses update own journal" ON "public"."post_session_responses" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING (true) WITH CHECK ((("journal_entry_id" IS NULL) OR (EXISTS ( SELECT 1
   FROM "public"."journal_entries" "j"
  WHERE (("j"."id" = "post_session_responses"."journal_entry_id") AND ("j"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



ALTER TABLE "public"."pre_session_responses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles viewable by related users" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR (EXISTS ( SELECT 1
   FROM "public"."friend_requests" "fr"
  WHERE (("fr"."status" = ANY (ARRAY['pending'::"text", 'accepted'::"text"])) AND ((("fr"."from_user" = ( SELECT "auth"."uid"() AS "uid")) AND ("fr"."to_user" = "profiles"."id")) OR (("fr"."to_user" = ( SELECT "auth"."uid"() AS "uid")) AND ("fr"."from_user" = "profiles"."id")))))) OR (EXISTS ( SELECT 1
   FROM "public"."agora_members" "m1"
  WHERE (("m1"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND "public"."is_agora_member"("m1"."agora_id", "profiles"."id")))) OR (EXISTS ( SELECT 1
   FROM ("public"."agora_join_requests" "r"
     JOIN "public"."agoras" "a" ON (("a"."id" = "r"."agora_id")))
  WHERE (("a"."owner_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("r"."user_id" = "profiles"."id"))))));



CREATE POLICY "respond to friend requests" ON "public"."friend_requests" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "to_user")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "to_user"));



CREATE POLICY "select own ai_missions" ON "public"."ai_missions" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own core_mission_completions" ON "public"."core_mission_completions" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own funding_account_balance_events" ON "public"."funding_account_balance_events" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own funding_accounts" ON "public"."funding_accounts" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own funding_payouts" ON "public"."funding_payouts" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own goal_progress_events" ON "public"."goal_notes" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own journal_entries" ON "public"."journal_entries" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own journal_funding_accounts" ON "public"."journal_funding_accounts" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own medal_unlocks" ON "public"."medal_unlocks" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own omega_briefings" ON "public"."omega_briefings" FOR SELECT USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own virtus events" ON "public"."virtus_events" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "select own weekly missions" ON "public"."weekly_missions" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "send friend requests" ON "public"."friend_requests" FOR INSERT WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "from_user") AND ("from_user" <> "to_user")));



CREATE POLICY "shared entries readable by recipient" ON "public"."journal_entries" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."journal_shares" "js"
  WHERE (("js"."journal_entry_id" = "journal_entries"."id") AND ("js"."to_user" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "shared operations readable by recipient" ON "public"."operations" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."journal_shares" "js"
  WHERE (("js"."journal_entry_id" = "operations"."journal_entry_id") AND ("js"."to_user" = ( SELECT "auth"."uid"() AS "uid"))))));



ALTER TABLE "public"."trading_plan" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "update own ai_missions" ON "public"."ai_missions" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "update own funding_accounts" ON "public"."funding_accounts" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "update own journal_entries" ON "public"."journal_entries" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "update own omega_briefings" ON "public"."omega_briefings" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "users can update own profile" ON "public"."profiles" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "id"));



CREATE POLICY "users manage their own journal entries" ON "public"."journal_entries" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "users manage their own journal template" ON "public"."journal_templates" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "users manage their own playbook" ON "public"."weekday_playbook" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "users manage their own profile" ON "public"."profiles" FOR UPDATE USING ((( SELECT "auth"."uid"() AS "uid") = "id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "id"));



CREATE POLICY "users manage their own trading plan" ON "public"."trading_plan" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "view feedback on visible entries" ON "public"."entry_feedback" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."journal_entries" "je"
  WHERE ("je"."id" = "entry_feedback"."journal_entry_id"))));



CREATE POLICY "view own friend requests" ON "public"."friend_requests" FOR SELECT USING (((( SELECT "auth"."uid"() AS "uid") = "from_user") OR (( SELECT "auth"."uid"() AS "uid") = "to_user")));



CREATE POLICY "view own shares" ON "public"."journal_shares" FOR SELECT USING (((( SELECT "auth"."uid"() AS "uid") = "from_user") OR (( SELECT "auth"."uid"() AS "uid") = "to_user")));



ALTER TABLE "public"."virtus_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."weekday_playbook" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."weekly_missions" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."post_session_responses";






GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_out"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_send"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_out"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_send"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_in"("cstring", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_out"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_recv"("internal", "oid", integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_send"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_typmod_in"("cstring"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(real[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(double precision[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(integer[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_halfvec"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_sparsevec"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."array_to_vector"(numeric[], integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_float4"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_sparsevec"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_to_vector"("public"."halfvec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_to_halfvec"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_to_vector"("public"."sparsevec", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_float4"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_halfvec"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_to_sparsevec"("public"."vector", integer, boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector"("public"."vector", integer, boolean) TO "service_role";






















































































































































GRANT ALL ON FUNCTION "public"."ai_mission_catalog_xp"("p_title" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."ai_mission_catalog_xp"("p_title" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ai_mission_catalog_xp"("p_title" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_funding_account_pnl"("p_account_id" "uuid", "p_delta" numeric, "p_user_id" "uuid", "p_reason" "text", "p_journal_entry_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_funding_account_pnl"("p_account_id" "uuid", "p_delta" numeric, "p_user_id" "uuid", "p_reason" "text", "p_journal_entry_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_funding_account_pnl"("p_account_id" "uuid", "p_delta" numeric, "p_user_id" "uuid", "p_reason" "text", "p_journal_entry_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_goal_progress_delta"("p_user_id" "uuid", "p_goal_id" "text", "p_delta" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_goal_progress_delta"("p_user_id" "uuid", "p_goal_id" "text", "p_delta" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_mission_progress"("p_user_id" "uuid", "p_mission_id" "uuid", "p_delta" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_mission_progress"("p_user_id" "uuid", "p_mission_id" "uuid", "p_delta" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."binary_quantize"("public"."vector") TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_ai_mission"("p_mission_id" "uuid", "p_journal_entry_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_ai_mission"("p_mission_id" "uuid", "p_journal_entry_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."complete_ai_mission"("p_mission_id" "uuid", "p_journal_entry_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cosine_distance"("public"."vector", "public"."vector") TO "service_role";



REVOKE ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."find_profile_by_email"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_agora_member_virtus_stage"("target_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_agora_member_virtus_stage"("target_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_agora_member_virtus_stage"("target_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_friend_virtus_stage"("target_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_friend_virtus_stage"("target_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_friend_virtus_stage"("target_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_virtus_total"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_virtus_total"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_virtus_total"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_ai_missions_rewards"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_ai_missions_rewards"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_ai_missions_rewards"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_core_mission_completions"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_core_mission_completions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_core_mission_completions"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_friend_requests"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_friend_requests"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_friend_requests"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_medal_unlocks"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_medal_unlocks"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_medal_unlocks"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_weekly_missions"() TO "anon";
GRANT ALL ON FUNCTION "public"."guard_weekly_missions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_weekly_missions"() TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_accum"(double precision[], "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_add"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_avg"(double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_cmp"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_combine"(double precision[], double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_concat"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_eq"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_ge"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_gt"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_l2_squared_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_le"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_lt"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_mul"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_ne"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_negative_inner_product"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_spherical_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."halfvec_sub"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "postgres";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "anon";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "authenticated";
GRANT ALL ON FUNCTION "public"."hamming_distance"(bit, bit) TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_bit_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_halfvec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnsw_sparsevec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hnswhandler"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."inner_product"("public"."vector", "public"."vector") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_agora_admin"("target_agora" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_agora_admin"("target_agora" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_agora_admin"("target_agora" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_agora_admin"("target_agora" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_agora_member"("target_agora" "uuid", "target_user" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_agora_member"("target_agora" "uuid", "target_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_agora_member"("target_agora" "uuid", "target_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_agora_owner"("target_agora" "uuid", "target_user" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_agora_owner"("target_agora" "uuid", "target_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_agora_owner"("target_agora" "uuid", "target_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflat_bit_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflat_halfvec_support"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."ivfflathandler"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "postgres";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "anon";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "authenticated";
GRANT ALL ON FUNCTION "public"."jaccard_distance"(bit, bit) TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l1_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."halfvec", "public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_norm"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."l2_normalize"("public"."vector") TO "service_role";



REVOKE ALL ON FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."owns_journal_entry"("p_journal_entry_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."replace_virtus_events"("p_journal_entry_id" "uuid", "p_events" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_virtus_events"("p_journal_entry_id" "uuid", "p_events" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."replace_virtus_events"("p_journal_entry_id" "uuid", "p_events" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_journal_operations"("p_journal_entry_id" "uuid", "p_operations" "jsonb", "p_funding_account_ids" "uuid"[], "p_seal_phase2" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_journal_operations"("p_journal_entry_id" "uuid", "p_operations" "jsonb", "p_funding_account_ids" "uuid"[], "p_seal_phase2" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_journal_operations"("p_journal_entry_id" "uuid", "p_operations" "jsonb", "p_funding_account_ids" "uuid"[], "p_seal_phase2" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_agoras"("query" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_agoras"("query" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_agoras"("query" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_cmp"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_eq"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_ge"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_gt"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_l2_squared_distance"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_le"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_lt"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_ne"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "anon";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sparsevec_negative_inner_product"("public"."sparsevec", "public"."sparsevec") TO "service_role";



GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "anon";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."subvector"("public"."halfvec", integer, integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "postgres";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "anon";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."subvector"("public"."vector", integer, integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_accum"(double precision[], "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_add"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_avg"(double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_cmp"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "anon";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_combine"(double precision[], double precision[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_concat"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_dims"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_eq"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_ge"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_gt"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_l2_squared_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_le"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_lt"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_mul"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_ne"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_negative_inner_product"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_norm"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_spherical_distance"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vector_sub"("public"."vector", "public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."virtus_emotion_counts"("p_emotions" "jsonb", OUT "constructive" integer, OUT "total" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."virtus_emotion_counts"("p_emotions" "jsonb", OUT "constructive" integer, OUT "total" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_emotion_counts"("p_emotions" "jsonb", OUT "constructive" integer, OUT "total" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."virtus_points_allowed"("p_label" "text", "p_points" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."virtus_points_allowed"("p_label" "text", "p_points" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_points_allowed"("p_label" "text", "p_points" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."virtus_quiz_completed"("p_quiz" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."virtus_quiz_completed"("p_quiz" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_quiz_completed"("p_quiz" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."virtus_seal_base_points"("p_label" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."virtus_seal_base_points"("p_label" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_seal_base_points"("p_label" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."virtus_stage_for_points"("p_points" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."virtus_stage_for_points"("p_points" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_stage_for_points"("p_points" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."virtus_total_points"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."virtus_total_points"("p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."virtus_total_points"("p_user" "uuid") TO "service_role";












GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."avg"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."avg"("public"."vector") TO "service_role";



GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "postgres";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "anon";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sum"("public"."halfvec") TO "service_role";



GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "postgres";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "anon";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sum"("public"."vector") TO "service_role";









GRANT ALL ON TABLE "public"."agora_files" TO "anon";
GRANT ALL ON TABLE "public"."agora_files" TO "authenticated";
GRANT ALL ON TABLE "public"."agora_files" TO "service_role";



GRANT ALL ON TABLE "public"."agora_join_requests" TO "anon";
GRANT ALL ON TABLE "public"."agora_join_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."agora_join_requests" TO "service_role";



GRANT ALL ON TABLE "public"."agora_members" TO "anon";
GRANT ALL ON TABLE "public"."agora_members" TO "authenticated";
GRANT ALL ON TABLE "public"."agora_members" TO "service_role";



GRANT ALL ON TABLE "public"."agora_messages" TO "anon";
GRANT ALL ON TABLE "public"."agora_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."agora_messages" TO "service_role";



GRANT ALL ON TABLE "public"."agoras" TO "anon";
GRANT ALL ON TABLE "public"."agoras" TO "authenticated";
GRANT ALL ON TABLE "public"."agoras" TO "service_role";



GRANT ALL ON TABLE "public"."ai_missions" TO "anon";
GRANT ALL ON TABLE "public"."ai_missions" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_missions" TO "service_role";



GRANT ALL ON TABLE "public"."core_mission_completions" TO "anon";
GRANT ALL ON TABLE "public"."core_mission_completions" TO "authenticated";
GRANT ALL ON TABLE "public"."core_mission_completions" TO "service_role";



GRANT ALL ON TABLE "public"."entry_feedback" TO "anon";
GRANT ALL ON TABLE "public"."entry_feedback" TO "authenticated";
GRANT ALL ON TABLE "public"."entry_feedback" TO "service_role";



GRANT ALL ON TABLE "public"."friend_requests" TO "anon";
GRANT ALL ON TABLE "public"."friend_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."friend_requests" TO "service_role";



GRANT ALL ON TABLE "public"."funding_account_balance_events" TO "anon";
GRANT ALL ON TABLE "public"."funding_account_balance_events" TO "authenticated";
GRANT ALL ON TABLE "public"."funding_account_balance_events" TO "service_role";



GRANT ALL ON TABLE "public"."funding_accounts" TO "anon";
GRANT ALL ON TABLE "public"."funding_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."funding_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."funding_payouts" TO "anon";
GRANT ALL ON TABLE "public"."funding_payouts" TO "authenticated";
GRANT ALL ON TABLE "public"."funding_payouts" TO "service_role";



GRANT ALL ON TABLE "public"."goal_notes" TO "anon";
GRANT ALL ON TABLE "public"."goal_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."goal_notes" TO "service_role";



GRANT ALL ON TABLE "public"."journal_entries" TO "anon";
GRANT ALL ON TABLE "public"."journal_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_entries" TO "service_role";



GRANT ALL ON TABLE "public"."journal_funding_accounts" TO "anon";
GRANT ALL ON TABLE "public"."journal_funding_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_funding_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."journal_shares" TO "anon";
GRANT ALL ON TABLE "public"."journal_shares" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_shares" TO "service_role";



GRANT ALL ON TABLE "public"."journal_templates" TO "anon";
GRANT ALL ON TABLE "public"."journal_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."journal_templates" TO "service_role";



GRANT ALL ON TABLE "public"."medal_unlocks" TO "anon";
GRANT ALL ON TABLE "public"."medal_unlocks" TO "authenticated";
GRANT ALL ON TABLE "public"."medal_unlocks" TO "service_role";



GRANT ALL ON TABLE "public"."omega_briefings" TO "anon";
GRANT ALL ON TABLE "public"."omega_briefings" TO "authenticated";
GRANT ALL ON TABLE "public"."omega_briefings" TO "service_role";



GRANT ALL ON TABLE "public"."operation_funding_accounts" TO "anon";
GRANT ALL ON TABLE "public"."operation_funding_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."operation_funding_accounts" TO "service_role";



GRANT ALL ON TABLE "public"."operations" TO "anon";
GRANT ALL ON TABLE "public"."operations" TO "authenticated";
GRANT ALL ON TABLE "public"."operations" TO "service_role";



GRANT ALL ON TABLE "public"."post_session_responses" TO "anon";
GRANT ALL ON TABLE "public"."post_session_responses" TO "authenticated";
GRANT ALL ON TABLE "public"."post_session_responses" TO "service_role";



GRANT ALL ON TABLE "public"."pre_session_responses" TO "anon";
GRANT ALL ON TABLE "public"."pre_session_responses" TO "authenticated";
GRANT ALL ON TABLE "public"."pre_session_responses" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."trading_plan" TO "anon";
GRANT ALL ON TABLE "public"."trading_plan" TO "authenticated";
GRANT ALL ON TABLE "public"."trading_plan" TO "service_role";



GRANT ALL ON TABLE "public"."virtus_events" TO "anon";
GRANT ALL ON TABLE "public"."virtus_events" TO "authenticated";
GRANT ALL ON TABLE "public"."virtus_events" TO "service_role";



GRANT ALL ON TABLE "public"."weekday_playbook" TO "anon";
GRANT ALL ON TABLE "public"."weekday_playbook" TO "authenticated";
GRANT ALL ON TABLE "public"."weekday_playbook" TO "service_role";



GRANT ALL ON TABLE "public"."weekly_missions" TO "anon";
GRANT ALL ON TABLE "public"."weekly_missions" TO "authenticated";
GRANT ALL ON TABLE "public"."weekly_missions" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































