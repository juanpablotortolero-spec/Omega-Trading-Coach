-- Cuentas de fondeo: saldos, payouts y enlaces con journals y operaciones
-- solo del dueño; el saldo se mueve con apply_funding_account_pnl.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       gen_random_uuid() as cuenta_ana,
       gen_random_uuid() as cuenta_beto,
       gen_random_uuid() as journal_ana,
       gen_random_uuid() as journal_beto,
       gen_random_uuid() as op_ana,
       gen_random_uuid() as op_beto;
grant select on ids to anon, authenticated;

insert into funding_accounts (id, user_id, account_name, starting_balance, current_balance, profit_target, drawdown_limit)
select cuenta_ana, ana, 'Ana 50K', 50000, 50000, 53000, 48000 from ids
union all
select cuenta_beto, beto, 'Beto 50K', 50000, 50000, 53000, 48000 from ids;
insert into journal_entries (id, user_id, entry_date)
select journal_ana, ana, '2026-12-10'::date from ids union all select journal_beto, beto, '2026-12-10' from ids;
insert into operations (id, journal_entry_id, user_id, entry_date, symbol)
select op_ana, journal_ana, ana, '2026-12-10'::date, 'NQ' from ids union all select op_beto, journal_beto, beto, '2026-12-10', 'ES' from ids;

select tests.como((select beto from ids));
select tests.afirmar((select count(*) from funding_accounts) = 1, 'Beto solo ve su propia cuenta');
select tests.afirmar(
  tests.filas($$update funding_accounts set current_balance = 0 where id = (select cuenta_ana from ids)$$) = 0,
  'Beto no puede cambiar el saldo de Ana'
);
select tests.afirmar(
  tests.filas($$delete from funding_accounts where id = (select cuenta_ana from ids)$$) = 0,
  'Beto no puede borrar la cuenta de Ana'
);
select tests.debe_fallar(
  $$update funding_accounts set user_id = (select ana from ids) where id = (select cuenta_beto from ids)$$,
  'Beto no puede regalarle su cuenta a Ana'
);

-- Payouts
select tests.debe_fallar(
  $$insert into funding_payouts (user_id, funding_account_id, amount, payout_date) select beto, cuenta_ana, 1000, '2026-12-10' from ids$$,
  'Beto no puede cargar un payout en la cuenta de Ana'
);
insert into funding_payouts (user_id, funding_account_id, amount, payout_date) select beto, cuenta_beto, 1000, '2026-12-10' from ids;
select tests.afirmar(true, 'Beto carga un payout en su cuenta');
select tests.afirmar(
  tests.filas($$update funding_payouts set amount = 999999$$) = 0,
  'Un payout guardado no se puede editar'
);

-- Enlaces journal ↔ cuenta y operación ↔ cuenta
select tests.debe_fallar(
  $$insert into journal_funding_accounts (user_id, journal_entry_id, funding_account_id) select beto, journal_beto, cuenta_ana from ids$$,
  'Beto no puede enlazar su journal con la cuenta de Ana'
);
select tests.debe_fallar(
  $$insert into journal_funding_accounts (user_id, journal_entry_id, funding_account_id) select beto, journal_ana, cuenta_beto from ids$$,
  'Beto no puede enlazar el journal de Ana con su cuenta'
);
insert into journal_funding_accounts (user_id, journal_entry_id, funding_account_id) select beto, journal_beto, cuenta_beto from ids;
select tests.afirmar(true, 'Beto enlaza su journal con su cuenta');
select tests.debe_fallar(
  $$insert into operation_funding_accounts (operation_id, funding_account_id) select op_beto, cuenta_ana from ids$$,
  'Beto no puede enlazar su operación con la cuenta de Ana'
);
select tests.debe_fallar(
  $$insert into operation_funding_accounts (operation_id, funding_account_id) select op_ana, cuenta_beto from ids$$,
  'Beto no puede enlazar la operación de Ana con su cuenta'
);

-- apply_funding_account_pnl
select tests.afirmar(
  apply_funding_account_pnl((select cuenta_beto from ids), -500, (select beto from ids), 'Trade', (select journal_beto from ids)) = 49500,
  'apply_funding_account_pnl mueve el saldo de la cuenta propia'
);
select tests.afirmar(
  (select count(*) from funding_account_balance_events) = 1,
  'apply_funding_account_pnl deja el evento en el historial de saldo'
);
select tests.debe_fallar(
  $$select apply_funding_account_pnl((select cuenta_ana from ids), -500, (select beto from ids), 'x', null)$$,
  'apply_funding_account_pnl no toca la cuenta de otro',
  'P0001'
);
select tests.debe_fallar(
  $$select apply_funding_account_pnl((select cuenta_ana from ids), -500, (select ana from ids), 'x', null)$$,
  'apply_funding_account_pnl no acepta hacerse pasar por otro usuario',
  'P0001'
);
select tests.debe_fallar(
  $$insert into funding_account_balance_events (funding_account_id, user_id, delta, balance_after, reason) select cuenta_ana, ana, 1, 1, 'x' from ids$$,
  'Beto no puede escribir eventos de saldo a nombre de Ana'
);

select tests.como_anon();
select tests.debe_fallar(
  $$select apply_funding_account_pnl((select cuenta_ana from ids), 1, null, 'x', null)$$,
  'anon no puede llamar a apply_funding_account_pnl'
);

select tests.como_admin();
select tests.afirmar(
  (select current_balance from funding_accounts where id = (select cuenta_ana from ids)) = 50000,
  'el saldo de Ana sigue intacto al final'
);

rollback;
