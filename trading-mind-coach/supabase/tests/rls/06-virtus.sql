-- Virtus: los puntos no se escriben a mano. Solo entran por las funciones que
-- los validan (replace_virtus_events) o por medallas que cumplen sus reglas.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       gen_random_uuid() as journal_ana;
grant select on ids to anon, authenticated;

-- El journal de Ana tiene una directriz y el quiz sin respuestas nulas (igual
-- que computeVirtusEventsV2, una pregunta sin responder cuenta como hecha):
-- el sellado espera esos dos eventos.
insert into journal_entries (id, user_id, entry_date, directriz)
select journal_ana, ana, '2026-12-10', 'Solo NY AM' from ids;
insert into virtus_events (user_id, label, points) select beto, 'PLAN_ADHERENCE', 50 from ids;

select tests.como((select ana from ids));
select tests.debe_fallar(
  $$insert into virtus_events (user_id, label, points) select ana, 'PLAN_ADHERENCE', 100000 from ids$$,
  'Ana no puede escribir puntos Virtus directo en la tabla'
);
select tests.afirmar((select count(*) from virtus_events) = 0, 'Ana no ve los puntos de Beto');
select tests.afirmar(virtus_total_points((select beto from ids)) = 0, 'virtus_total_points no revela el total de otro');

-- replace_virtus_events
select tests.debe_fallar(
  $$select replace_virtus_events((select journal_ana from ids), '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5000}]')$$,
  'el sellado rechaza puntos inflados',
  '22023'
);
select tests.debe_fallar(
  $$select replace_virtus_events((select journal_ana from ids), '[{"label":"PLAN_ADHERENCE","points":50}]')$$,
  'el sellado rechaza un evento que el journal no justifica',
  '22023'
);
select tests.debe_fallar(
  $$select replace_virtus_events((select journal_ana from ids), '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5}]')$$,
  'el sellado rechaza una lista incompleta',
  '22023'
);
select replace_virtus_events((select journal_ana from ids),
  '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]');
select tests.afirmar(get_my_virtus_total() = 20, 'el sellado válido suma los puntos de Ana');
select replace_virtus_events((select journal_ana from ids),
  '[{"label":"MISSION_DIRECTRIZ_DEFINED","points":5},{"label":"MISSION_QUIZ_COMPLETED","points":15}]');
select tests.afirmar(get_my_virtus_total() = 20, 'volver a sellar el mismo día no duplica los puntos');

select tests.como((select beto from ids));
select tests.debe_fallar(
  $$select replace_virtus_events((select journal_ana from ids), '[]')$$,
  'Beto no puede sellar el journal de Ana'
);

-- Medallas: el trigger guard_medal_unlocks exige nivel, XP y repeticiones.
select tests.como_admin();
insert into core_mission_completions (user_id, mission_key, entry_date)
select ana, 'MISSION_JOURNAL_COMPLETED', '2026-12-10' from ids;
select tests.como((select ana from ids));
select tests.debe_fallar(
  $$insert into medal_unlocks (user_id, mission_key, tier_index, tier_name, points) select ana, 'MISSION_JOURNAL_COMPLETED', 0, 'Bronce', 9999 from ids$$,
  'una medalla con XP inflado se rechaza',
  '22023'
);
select tests.debe_fallar(
  $$insert into medal_unlocks (user_id, mission_key, tier_index, tier_name, points) select ana, 'MISSION_JOURNAL_COMPLETED', 1, 'Plata', 50 from ids$$,
  'una medalla sin las repeticiones necesarias se rechaza',
  '22023'
);
insert into medal_unlocks (user_id, mission_key, tier_index, tier_name, points)
select ana, 'MISSION_JOURNAL_COMPLETED', 0, 'Bronce', 20 from ids;
select tests.afirmar(get_my_virtus_total() = 40, 'una medalla válida suma su XP');
select tests.debe_fallar(
  $$insert into medal_unlocks (user_id, mission_key, tier_index, tier_name, points) select ana, 'MISSION_JOURNAL_COMPLETED', 0, 'Bronce', 20 from ids$$,
  'la misma medalla no se cobra dos veces',
  '23505'
);
-- El trigger corre antes que la política y cuenta las repeticiones de Beto con
-- el RLS de Ana (ve 0), así que el rechazo llega por el trigger (22023). La
-- política «insert own medal_unlocks» queda como segunda barrera.
select tests.debe_fallar(
  $$insert into medal_unlocks (user_id, mission_key, tier_index, tier_name, points) select beto, 'MISSION_JOURNAL_COMPLETED', 0, 'Bronce', 20 from ids$$,
  'Ana no puede darle medallas a Beto',
  '22023'
);

-- Funciones internas que la app no debe poder llamar.
select tests.debe_fallar(
  $$select apply_mission_progress((select ana from ids), gen_random_uuid(), 100)$$,
  'authenticated no puede llamar a apply_mission_progress'
);
select tests.como_anon();
select tests.debe_fallar($$select get_my_virtus_total()$$, 'anon no puede pedir totales Virtus');
select tests.debe_fallar(
  $$select replace_virtus_events((select journal_ana from ids), '[]')$$,
  'anon no puede sellar journals'
);

rollback;
