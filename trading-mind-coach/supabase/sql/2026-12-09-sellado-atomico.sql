-- =============================================================================
-- Sellado atómico de operaciones y P&L idempotente (A2 y M5 de la auditoría)
-- =============================================================================
--
-- Qué arregla:
--
-- A2. Al sellar la Fase 2, el navegador hacía varias llamadas sueltas: borrar
--     las operaciones del día, volver a insertarlas, insertar los vínculos con
--     las cuentas de fondeo y sumar el P&L cuenta por cuenta. Si la red fallaba
--     entre el borrado y la inserción, las operaciones del día se perdían. Si
--     fallaba entre una cuenta y otra, al reintentar la primera cuenta recibía
--     el P&L dos veces.
--
--     Ahora todo eso lo hace `save_journal_operations` dentro de una sola
--     transacción: o se guarda todo, o no se guarda nada. Y el P&L se aplica
--     por diferencia: se compara lo que ya se aplicó a cada cuenta por este
--     journal (eventos `journal_pnl_sync`) con lo que dicen las operaciones
--     guardadas, y solo se aplica lo que falta. Sellar dos veces da el mismo
--     saldo (idempotencia).
--
-- M5. Cada sellado final insertaba una fila nueva en `post_session_responses`
--     (no tenía a qué día pertenecía). Se agrega `journal_entry_id` con un
--     índice único por (user_id, journal_entry_id), y la app hace upsert por
--     esas columnas.
--
-- Cuándo aplicarlo: ANTES de mergear el PR. Todo es aditivo (una función nueva,
-- una columna nueva y su índice): el código viejo de producción sigue
-- funcionando igual. Se puede correr más de una vez.
--
-- Valores duplicados en código (mantener iguales):
--   * Regla de "operación guardable" (símbolo no vacío y dirección elegida):
--     `isPersistableOperation` en src/lib/operationRules.ts.
--   * Motivo de los eventos de P&L, 'journal_pnl_sync': antes lo mandaba
--     `applyOperationsPnlToAccounts` en src/lib/api.ts.
--   * Tope de operaciones por día (MAX_OPERATIONS_PER_ENTRY = 50): src/lib/operationRules.ts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Guardar las operaciones de un journal y (opcional) sellar la Fase 2
-- -----------------------------------------------------------------------------
-- security invoker: corre con los permisos del usuario, así que las políticas
-- RLS de operations, operation_funding_accounts y journal_funding_accounts
-- siguen valiendo igual que cuando escribía el navegador.
create or replace function public.save_journal_operations(
  p_journal_entry_id uuid,
  p_operations jsonb,
  p_funding_account_ids uuid[] default null,
  p_seal_phase2 boolean default false
)
returns timestamptz
language plpgsql
security invoker
set search_path = public
as $$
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

revoke all on function public.save_journal_operations(uuid, jsonb, uuid[], boolean) from public, anon;
grant execute on function public.save_journal_operations(uuid, jsonb, uuid[], boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. post_session_responses: una fila por journal (M5)
-- -----------------------------------------------------------------------------
-- Las filas viejas quedan con journal_entry_id null (un índice único deja
-- convivir varios null), así que no hay que limpiar nada antes.
--
-- El índice es por (user_id, journal_entry_id) y no solo por journal: los ids
-- de journal los ven amigos y miembros de Ágoras (journals compartidos). Con un
-- índice solo por journal, otro usuario podría insertar primero una fila con
-- ese id y el upsert del dueño chocaría contra una fila que no puede tocar.
alter table public.post_session_responses
  add column if not exists journal_entry_id uuid
  references public.journal_entries(id) on delete set null;

create unique index if not exists post_session_responses_user_journal_key
  on public.post_session_responses (user_id, journal_entry_id);

-- Además, solo se puede apuntar a un journal propio. Restrictiva: se suma a la
-- política existente ("Users can manage their own post_session_responses").
-- El código viejo inserta sin journal_entry_id (null) y sigue pasando.
-- Una política por comando (insert y update): una restrictiva "for all" sin
-- using también filtraría las lecturas.
drop policy if exists "post_session_responses own journal" on public.post_session_responses;
drop policy if exists "post_session_responses insert own journal" on public.post_session_responses;
drop policy if exists "post_session_responses update own journal" on public.post_session_responses;

create policy "post_session_responses insert own journal"
  on public.post_session_responses
  as restrictive
  for insert
  to authenticated
  with check (
    journal_entry_id is null
    or exists (
      select 1 from public.journal_entries j
      where j.id = journal_entry_id and j.user_id = auth.uid()
    )
  );

create policy "post_session_responses update own journal"
  on public.post_session_responses
  as restrictive
  for update
  to authenticated
  using (true)
  with check (
    journal_entry_id is null
    or exists (
      select 1 from public.journal_entries j
      where j.id = journal_entry_id and j.user_id = auth.uid()
    )
  );
