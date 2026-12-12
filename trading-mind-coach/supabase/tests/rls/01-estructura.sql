-- Estructura: toda tabla de public tiene RLS, y un visitante sin sesión no
-- lee ni escribe nada.
begin;

select tests.afirmar(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) = 0,
  'todas las tablas de public tienen RLS activado'
);

-- Datos de dos usuarios en varias tablas, para que «0 filas» signifique algo.
create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana, tests.crear_usuario('beto@test.local') as beto;
insert into journal_entries (user_id, entry_date) select ana, '2026-12-10' from ids;
insert into funding_accounts (user_id, account_name, starting_balance, current_balance, profit_target, drawdown_limit)
select ana, 'Cuenta 50K', 50000, 50000, 53000, 48000 from ids;
insert into agoras (name, owner_id) select 'Ágora de Ana', ana from ids;
grant select on ids to anon, authenticated;

select tests.como_anon();
do $$
declare
  v_table text;
  v_count bigint;
begin
  for v_table in select tablename from pg_tables where schemaname = 'public' order by 1 loop
    execute format('select count(*) from public.%I', v_table) into v_count;
    if v_count <> 0 then
      raise exception 'FALLÓ: anon ve % filas de %', v_count, v_table;
    end if;
  end loop;
  raise notice 'ok - anon no ve filas en ninguna tabla de public';
end $$;

select tests.debe_fallar(
  $$insert into journal_entries (user_id, entry_date) select ana, '2026-12-11' from ids$$,
  'anon no puede crear un journal'
);
select tests.afirmar(
  tests.filas($$update funding_accounts set current_balance = 0$$) = 0,
  'anon no puede cambiar saldos'
);

rollback;
