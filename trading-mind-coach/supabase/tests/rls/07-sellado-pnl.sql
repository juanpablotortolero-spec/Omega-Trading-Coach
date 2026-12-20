-- Sellar la Fase 2 (save_journal_operations) aplica el P&L de las operaciones
-- a las cuentas de fondeo una sola vez. Es el dinero del usuario: el E2E
-- e2e/journal-fondeo.spec.ts comprueba lo que manda el navegador, y este test
-- comprueba, en un Postgres de verdad, lo que la base hace con eso.
--
-- Propiedades que se prueban (patrones del artículo de Anthropic sobre tests
-- para agentes, issue #73):
-- - Idempotencia: sellar dos veces da el mismo saldo que sellar una.
-- - Consistencia: el saldo siempre es saldo inicial + suma del P&L de las
--   operaciones vinculadas, aunque se edite una operación y se vuelva a sellar.
--
-- Cuenta de 50.000. Operaciones del día:
--   long NQ, compró y el precio subió (TP):  +250
--   short ES, vendió y el precio subió (SL): −100
-- Neto en la cuenta: +150 → 50.150.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       gen_random_uuid() as cuenta_ana,
       gen_random_uuid() as otra_cuenta_ana,
       gen_random_uuid() as cuenta_beto,
       gen_random_uuid() as journal_ana;
grant select on ids to authenticated;

insert into funding_accounts (id, user_id, account_name, starting_balance, current_balance, profit_target, drawdown_limit)
select cuenta_ana, ana, 'Ana 50K', 50000, 50000, 53000, 48000 from ids
union all
select otra_cuenta_ana, ana, 'Ana 100K', 100000, 100000, 106000, 97000 from ids
union all
select cuenta_beto, beto, 'Beto 50K', 50000, 50000, 53000, 48000 from ids;
insert into journal_entries (id, user_id, entry_date) select journal_ana, ana, '2026-12-10' from ids;

-- Las operaciones como las manda la app (buildOperationPayloads), con la
-- cuenta de cada una en funding_account_ids.
create or replace function pg_temp.ops(p_long numeric, p_short numeric, p_cuenta uuid) returns jsonb
language sql as $$
  select jsonb_build_array(
    jsonb_build_object('symbol', 'nq', 'direction', 'long', 'pnl', p_long, 'outcome', 'TP',
                       'funding_account_ids', jsonb_build_array(p_cuenta)),
    jsonb_build_object('symbol', 'ES', 'direction', 'short', 'pnl', p_short, 'outcome', 'SL',
                       'funding_account_ids', jsonb_build_array(p_cuenta))
  )
$$;
create or replace function pg_temp.saldo(p_cuenta uuid) returns numeric
language sql as $$ select current_balance from funding_accounts where id = p_cuenta $$;
grant execute on all functions in schema pg_temp to authenticated;

select tests.como((select ana from ids));

-- Guardar sin sellar no mueve el saldo (el borrador se guarda muchas veces).
select save_journal_operations((select journal_ana from ids), pg_temp.ops(250, -100, (select cuenta_ana from ids)),
                               array[(select cuenta_ana from ids)], false);
select tests.afirmar(pg_temp.saldo((select cuenta_ana from ids)) = 50000,
  'guardar las operaciones sin sellar no cambia el saldo (sigue en 50000)');
select tests.afirmar((select count(*) from operations) = 2, 'se guardan las 2 operaciones');
select tests.afirmar((select string_agg(symbol, ',' order by symbol) from operations) = 'ES,NQ',
  'el símbolo se guarda en mayúsculas (nq → NQ)');

-- Sellar aplica el neto una vez.
select tests.afirmar(
  save_journal_operations((select journal_ana from ids), pg_temp.ops(250, -100, (select cuenta_ana from ids)),
                          array[(select cuenta_ana from ids)], true) is not null,
  'sellar devuelve la fecha de sello de la Fase 2');
select tests.afirmar(pg_temp.saldo((select cuenta_ana from ids)) = 50150,
  'sellar +250 y −100 deja la cuenta en 50150 (esperado 50000 + 150)');
select tests.afirmar(
  (select (custom_fields ->> 'phase2_sealed_at') is not null from journal_entries where id = (select journal_ana from ids)),
  'el journal queda con la Fase 2 sellada');

-- Idempotencia: sellar otra vez con lo mismo no duplica el P&L.
select save_journal_operations((select journal_ana from ids), pg_temp.ops(250, -100, (select cuenta_ana from ids)),
                               array[(select cuenta_ana from ids)], true);
select tests.afirmar(pg_temp.saldo((select cuenta_ana from ids)) = 50150,
  'sellar dos veces da el mismo saldo que una (50150, no 50300)');

-- Consistencia: corregir el P&L del long (+250 → +400) aplica solo la diferencia.
select save_journal_operations((select journal_ana from ids), pg_temp.ops(400, -100, (select cuenta_ana from ids)),
                               array[(select cuenta_ana from ids)], true);
select tests.afirmar(pg_temp.saldo((select cuenta_ana from ids)) = 50300,
  'corregir el long a +400 y volver a sellar deja 50300 (50000 + 400 − 100)');
select tests.afirmar(
  (select sum(delta) from funding_account_balance_events where funding_account_id = (select cuenta_ana from ids)) = 300,
  'el historial de saldo suma exactamente lo aplicado (+300)');

-- Mover las operaciones a otra cuenta devuelve el P&L a la primera y lo aplica a la nueva.
select save_journal_operations((select journal_ana from ids), pg_temp.ops(400, -100, (select otra_cuenta_ana from ids)),
                               array[(select otra_cuenta_ana from ids)], true);
select tests.afirmar(pg_temp.saldo((select cuenta_ana from ids)) = 50000,
  'al pasar las operaciones a otra cuenta, la primera vuelve a 50000');
select tests.afirmar(pg_temp.saldo((select otra_cuenta_ana from ids)) = 100300,
  'y la nueva cuenta recibe el neto (100000 + 300)');

-- Una cuenta de otro usuario en la lista se ignora: su saldo no se toca.
select save_journal_operations((select journal_ana from ids), pg_temp.ops(400, -100, (select cuenta_beto from ids)),
                               array[(select cuenta_beto from ids)], true);
select tests.afirmar(
  (select count(*) from operation_funding_accounts where funding_account_id = (select cuenta_beto from ids)) = 0,
  'no se vincula una operación de Ana a la cuenta de Beto');
select tests.afirmar(pg_temp.saldo((select otra_cuenta_ana from ids)) = 100000,
  'sin cuenta propia vinculada, el P&L aplicado antes se devuelve (100000)');

select tests.como_admin();
select tests.afirmar(pg_temp.saldo((select cuenta_beto from ids)) = 50000,
  'el saldo de Beto sigue intacto');

rollback;
