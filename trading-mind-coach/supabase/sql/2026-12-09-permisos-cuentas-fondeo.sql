-- =============================================================================
-- Permisos de las tablas de cuentas de fondeo (huecos anotados en el PR 17)
-- =============================================================================
--
-- Qué arregla: varias tablas que apuntan a una cuenta de fondeo solo revisaban
-- que la fila fuera del usuario, pero no que la CUENTA (o el journal) también
-- lo fuera. Así, un usuario que conociera el id de una cuenta ajena podía:
--   * vincularla a sus operaciones (operation_funding_accounts),
--   * asociarla a su journal (journal_funding_accounts),
--   * registrar un payout sobre ella (funding_payouts).
-- No movía dinero de nadie (el saldo lo cambia apply_funding_account_pnl, que
-- sí revisa el dueño), pero ensuciaba datos y dejaba ver ids ajenos en joins.
--
-- Cómo: políticas RESTRICTIVAS. Una restrictiva se suma con AND a las
-- políticas que ya existen, así que no hace falta tocar ni borrar las actuales.
--
-- Además: apply_funding_account_pnl se podía ejecutar como anon. No hacía
-- nada sin sesión (revisa auth.uid()), pero no tiene por qué estar abierta.
--
-- Fuera de alcance, a propósito: funding_account_balance_events sigue
-- aceptando inserts con user_id propio, aunque apunten a una cuenta o journal
-- ajeno. El otro usuario no ve esas filas y el sellado solo suma eventos con
-- su propio user_id, así que no afecta a nadie más. Un evento inventado sobre
-- una cuenta propia cambia su propio saldo, algo que el usuario ya puede hacer
-- editando la cuenta (son réplicas manuales de su cuenta en la prop firm).
-- Cerrarlo exigiría pasar la RPC del sellado a security definer; no compensa hoy.
--
-- Cuándo aplicarlo: antes o después de publicar, siempre que el diagnóstico
-- de abajo dé 0 en las cuatro consultas. No hay cambios en la app y el código
-- actual ya cumple estas reglas. Se puede correr más de una vez.
--
-- Diagnóstico (solo lectura, correrlo ANTES): filas viejas que no cumplirían
-- las reglas nuevas. Las políticas no las borran ni las cambian, pero con el
-- código que hoy está en main, re-sellar un día con una de esas filas fallaría.
--   select count(*) from operation_funding_accounts ofa
--     join operations o on o.id = ofa.operation_id
--     join funding_accounts f on f.id = ofa.funding_account_id
--   where f.user_id <> o.user_id;
--   select count(*) from journal_funding_accounts jfa
--     join funding_accounts f on f.id = jfa.funding_account_id
--   where f.user_id <> jfa.user_id;
--   select count(*) from journal_funding_accounts jfa
--     join journal_entries j on j.id = jfa.journal_entry_id
--   where j.user_id <> jfa.user_id;
--   select count(*) from funding_payouts p
--     join funding_accounts f on f.id = p.funding_account_id
--   where f.user_id <> p.user_id;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. operation_funding_accounts: la cuenta vinculada tiene que ser del usuario
-- -----------------------------------------------------------------------------
drop policy if exists "operation_funding_accounts own account insert" on public.operation_funding_accounts;
create policy "operation_funding_accounts own account insert"
  on public.operation_funding_accounts
  as restrictive
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

drop policy if exists "operation_funding_accounts own account update" on public.operation_funding_accounts;
create policy "operation_funding_accounts own account update"
  on public.operation_funding_accounts
  as restrictive
  for update
  to authenticated
  using (true)
  with check (
    exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 2. journal_funding_accounts: el journal y la cuenta tienen que ser del usuario
-- -----------------------------------------------------------------------------
drop policy if exists "journal_funding_accounts own journal and account" on public.journal_funding_accounts;
create policy "journal_funding_accounts own journal and account"
  on public.journal_funding_accounts
  as restrictive
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.journal_entries j
      where j.id = journal_entry_id and j.user_id = auth.uid()
    )
    and exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

-- Hoy la tabla no tiene política de update (no se puede actualizar), pero si
-- algún día se agrega una (o un upsert), esta ya deja cerrado el cambio de
-- cuenta o journal a uno ajeno.
drop policy if exists "journal_funding_accounts own journal and account update" on public.journal_funding_accounts;
create policy "journal_funding_accounts own journal and account update"
  on public.journal_funding_accounts
  as restrictive
  for update
  to authenticated
  using (true)
  with check (
    exists (
      select 1 from public.journal_entries j
      where j.id = journal_entry_id and j.user_id = auth.uid()
    )
    and exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 3. funding_payouts: si apunta a una cuenta, tiene que ser del usuario
-- -----------------------------------------------------------------------------
-- funding_account_id puede ser null (la FK es "on delete set null": el payout
-- queda en el historial aunque se borre la cuenta).
drop policy if exists "funding_payouts own account" on public.funding_payouts;
create policy "funding_payouts own account"
  on public.funding_payouts
  as restrictive
  for insert
  to authenticated
  with check (
    funding_account_id is null
    or exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

-- Mismo motivo que arriba: hoy no hay política de update, pero se deja cerrada.
drop policy if exists "funding_payouts own account update" on public.funding_payouts;
create policy "funding_payouts own account update"
  on public.funding_payouts
  as restrictive
  for update
  to authenticated
  using (true)
  with check (
    funding_account_id is null
    or exists (
      select 1 from public.funding_accounts f
      where f.id = funding_account_id and f.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 4. apply_funding_account_pnl: solo usuarios con sesión
-- -----------------------------------------------------------------------------
revoke all on function public.apply_funding_account_pnl(uuid, numeric, uuid, text, uuid) from public, anon;
grant execute on function public.apply_funding_account_pnl(uuid, numeric, uuid, text, uuid) to authenticated;
