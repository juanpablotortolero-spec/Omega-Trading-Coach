-- Sello final del journal (Fase 3) en una sola transacción: seal_journal_final.
--
-- Antes el navegador hacía ~8 llamadas sueltas (Virtus, misiones, post-sesión,
-- sealed_at) y un fallo a mitad de camino dejaba el día a medias (TLA-ts, #75).
-- Ahora es una sola función: o se guarda todo o no se guarda nada.
--
-- Propiedades que se prueban:
-- - Todo o nada: si cualquier paso falla (puntos inflados, una misión que el
--   journal no justifica), no queda nada escrito y el día sigue abierto.
-- - Reintento limpio: después de un intento fallido, el siguiente intento
--   con otros datos deja solo lo suyo (nada del intento anterior).
-- - Una sola vez: un día ya sellado no se vuelve a sellar.
-- - Dueño: nadie sella el journal de otro.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       gen_random_uuid() as journal_ana,
       gen_random_uuid() as journal_sin_fase2,
       gen_random_uuid() as journal_setup,
       gen_random_uuid() as mision_activa;
grant select on ids to anon, authenticated;

-- Journal de Ana listo para el sello final: Fase 2 sellada, con directriz y
-- el quiz sin respuestas nulas (igual que 06-virtus.sql). Le corresponden
-- MISSION_DIRECTRIZ_DEFINED (5) y MISSION_QUIZ_COMPLETED (15).
insert into journal_entries (id, user_id, entry_date, directriz, custom_fields)
select journal_ana, ana, '2026-12-10'::date, 'Solo NY AM',
       jsonb_build_object('phase1_sealed_at', now(), 'phase2_sealed_at', now()) from ids
union all
select journal_sin_fase2, ana, '2026-12-11', 'Solo NY AM', '{}'::jsonb from ids
union all
select journal_setup, ana, '2026-12-12', 'Solo NY AM',
       jsonb_build_object('phase1_sealed_at', now(), 'phase2_sealed_at', now()) from ids;

-- Día con dos operaciones válidas del mismo setup del plan («ICT 2022», id s1),
-- sin sesión marcada: le corresponden PLAN_ADHERENCE (50),
-- MISSION_DIRECTRIZ_DEFINED (5), MISSION_JOURNAL_COMPLETED (10) y
-- MISSION_QUIZ_COMPLETED (15), y la misión de setup «setup:s1» una sola vez.
insert into trading_plan (user_id, setups)
select ana, '[{"id":"s1","name":"ICT 2022"}]'::jsonb from ids;
insert into operations (journal_entry_id, user_id, entry_date, symbol, direction, model, quality, broke_plan)
select journal_setup, ana, '2026-12-12'::date, 'NQ', 'long', 'ICT 2022', 'A+', false from ids
union all
select journal_setup, ana, '2026-12-12', 'ES', 'short', 'ICT 2022', 'A', false from ids;

-- Una misión determinista activa de Ana (15 XP del catálogo) que este sello cobra.
insert into ai_missions (id, user_id, title, description, reward_xp, frequency)
select mision_activa, ana,
       'Escribí tu directriz operativa completa antes de tu primera operación de mañana.',
       'Escribí tu directriz operativa completa antes de tu primera operación de mañana.',
       15, 'unica' from ids;

-- Llama al sello como lo hará la app.
create or replace function pg_temp.sellar(
  p_journal uuid,
  p_events jsonb,
  p_core text[],
  p_completar uuid[] default '{}',
  p_asignar jsonb default '[]'
) returns timestamptz
language sql as $$
  select seal_journal_final(
    p_journal,
    p_events,
    p_core,
    '{}'::text[],
    jsonb_build_object('bias_correct', true, 'ataraxia_score', 90, 'user_id', (select beto from ids),
                       'predominant_emotions', jsonb_build_array('Calma', 'Disciplina')),
    p_completar,
    p_asignar
  )
$$;
create or replace function pg_temp.nada_escrito() returns boolean
language sql as $$
  select (select custom_fields ->> 'sealed_at' from journal_entries where id = (select journal_ana from ids)) is null
     and (select count(*) from virtus_events) = 0
     and (select count(*) from core_mission_completions) = 0
     and (select count(*) from post_session_responses) = 0
     and (select count(*) from ai_missions) = 1
     and not (select completed from ai_missions where id = (select mision_activa from ids))
$$;
grant execute on all functions in schema pg_temp to authenticated;

select tests.como((select ana from ids));

-- Sin la Fase 2 sellada no hay sello final (la pantalla tampoco lo permite).
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_sin_fase2 from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['MISSION_DIRECTRIZ_DEFINED'])$$,
  'no se puede sellar un día sin la Fase 2 sellada',
  '55000'
);

-- Todo o nada (1): puntos inflados en un evento → falla y no queda nada.
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_ana from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5000},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['MISSION_DIRECTRIZ_DEFINED', 'MISSION_QUIZ_COMPLETED'],
      array[(select mision_activa from ids)])$$,
  'un evento Virtus con puntos inflados hace fallar el sello entero',
  '22023'
);
select tests.afirmar(pg_temp.nada_escrito(),
  'tras el fallo por puntos: sin sealed_at, sin Virtus, sin misiones, sin post-sesión y la misión sin cobrar');

-- Todo o nada (2): el primer intento declara una misión que el journal no
-- justifica (el quiz no dice que el bias fue correcto). Los eventos Virtus
-- eran válidos, pero tampoco quedan: es el caso «intento viejo con otro quiz».
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_ana from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['MISSION_DIRECTRIZ_DEFINED', 'ANALYSIS_CORRECT'],
      array[(select mision_activa from ids)])$$,
  'una misión que el journal no justifica hace fallar el sello entero',
  '22023'
);
select tests.afirmar(pg_temp.nada_escrito(),
  'tras el fallo por misión: tampoco quedan los eventos Virtus válidos de ese intento');

-- Todo o nada (3): falla en el último paso (una misión nueva con XP que no es
-- la del catálogo), después de que ya se escribieron Virtus, misiones, la
-- post-sesión y se cobró la misión activa. Nada de eso queda.
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_ana from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['MISSION_DIRECTRIZ_DEFINED', 'MISSION_QUIZ_COMPLETED'],
      array[(select mision_activa from ids)],
      '[{"title":"Calculá y escribí tu riesgo en $ antes de cada entrada de mañana, antes de poner la orden.","reward_xp":999}]')$$,
  'una misión nueva con XP inventada hace fallar el sello en el último paso',
  '22023'
);
select tests.afirmar(pg_temp.nada_escrito(),
  'tras el fallo en el último paso: se deshace también la post-sesión y la misión cobrada');

-- Una clave de setup no puede ir como misión core.
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_ana from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['setup:s1'])$$,
  'una clave setup: en la lista de misiones core se rechaza',
  '22023'
);

-- Reintento válido: queda exactamente lo de este intento.
select tests.afirmar(
  pg_temp.sellar((select journal_ana from ids),
    '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
    array['MISSION_DIRECTRIZ_DEFINED', 'MISSION_QUIZ_COMPLETED'],
    array[(select mision_activa from ids)],
    '[{"title":"Calculá y escribí tu riesgo en $ antes de cada entrada de mañana, antes de poner la orden.","reward_xp":20}]'
  ) is not null,
  'el sello válido devuelve la fecha de sellado');
select tests.afirmar(
  (select custom_fields ->> 'sealed_at' from journal_entries where id = (select journal_ana from ids)) is not null,
  'el journal queda sellado');
select tests.afirmar(get_my_virtus_total() = 35,
  'Virtus = 5 (directriz) + 15 (quiz) + 15 (misión cobrada) = 35');
select tests.afirmar(
  (select string_agg(mission_key, ',' order by mission_key) from core_mission_completions)
    = 'MISSION_DIRECTRIZ_DEFINED,MISSION_QUIZ_COMPLETED',
  'solo quedan las misiones de este intento (nada de ANALYSIS_CORRECT)');
select tests.afirmar(
  (select ataraxia_score = 90 and bias_correct and user_id = (select ana from ids)
     and journal_entry_id = (select journal_ana from ids)
   from post_session_responses),
  'la post-sesión se guarda a nombre de Ana aunque el payload diga otro user_id');
select tests.afirmar(
  (select predominant_emotions = array['Calma', 'Disciplina'] from post_session_responses),
  'las emociones de la post-sesión llegan como lista');
select tests.afirmar(
  (select completed and xp_awarded from ai_missions where id = (select mision_activa from ids)),
  'la misión activa queda cobrada');
select tests.afirmar(
  (select count(*) from ai_missions where not completed and reward_xp = 20) = 1,
  'la misión nueva por la regla rota queda asignada');

-- Una sola vez.
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_ana from ids),
      '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      array['MISSION_DIRECTRIZ_DEFINED', 'MISSION_QUIZ_COMPLETED'])$$,
  'un día ya sellado no se vuelve a sellar',
  '55000'
);
select tests.afirmar(get_my_virtus_total() = 35, 'el segundo intento no suma puntos (sigue en 35)');

-- Un journal sellado no se puede des-sellar con un update (por ejemplo, el
-- guardado de una pestaña vieja que no tiene sealed_at).
select tests.debe_fallar(
  $$update journal_entries set custom_fields = custom_fields - 'sealed_at' where id = (select journal_ana from ids)$$,
  'quitar sealed_at de un journal sellado se rechaza',
  '55000'
);
select tests.debe_fallar(
  $$update journal_entries set custom_fields = custom_fields - 'phase2_sealed_at' where id = (select journal_setup from ids)$$,
  'quitar phase2_sealed_at se rechaza',
  '55000'
);
select tests.afirmar(
  tests.funciona($$update journal_entries set post_market_analysis = 'nota' where id = (select journal_setup from ids)$$),
  'guardar otros campos de un día con fases selladas sigue funcionando');
select tests.afirmar(
  tests.funciona($$update journal_entries
    set custom_fields = jsonb_set(custom_fields, '{sealed_at}',
      to_jsonb(to_char((custom_fields ->> 'sealed_at')::timestamptz at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"+00:00"')))
    where id = (select journal_ana from ids)$$),
  'volver a guardar la misma fecha de sello con otro formato no cuenta como cambio');

-- Misiones de setup: un setup que no está en el plan hace fallar el sello;
-- dos operaciones del mismo setup cuentan una vez por día.
select tests.debe_fallar(
  $$select seal_journal_final((select journal_setup from ids),
      '[{"label":"PLAN_ADHERENCE","points":50},{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_JOURNAL_COMPLETED","points":10},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
      '{}', array['setup:otro'], '{}', '{}', '[]')$$,
  'una misión de un setup que no está en el plan se rechaza',
  '22023'
);
select seal_journal_final((select journal_setup from ids),
  '[{"label":"PLAN_ADHERENCE","points":50},{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_JOURNAL_COMPLETED","points":10},{"label":"MISSION_QUIZ_COMPLETED","points":15}]',
  '{}', array['setup:s1', 'setup:s1'], '{}', '{}', '[]');
select tests.afirmar(
  (select count(*) from core_mission_completions where entry_date = '2026-12-12' and mission_key = 'setup:s1') = 1,
  'dos operaciones del mismo setup dejan una sola misión setup:s1 ese día');

-- Sin sesión no se puede llamar.
select tests.como_anon();
select tests.debe_fallar(
  $$select seal_journal_final(gen_random_uuid(), '[]', '{}', '{}', '{}', '{}', '[]')$$,
  'un visitante sin sesión no puede ejecutar seal_journal_final'
);

-- Dueño.
select tests.como((select beto from ids));
select tests.debe_fallar(
  $$select pg_temp.sellar((select journal_sin_fase2 from ids), '[]', '{}')$$,
  'Beto no puede sellar el journal de Ana'
);

rollback;
