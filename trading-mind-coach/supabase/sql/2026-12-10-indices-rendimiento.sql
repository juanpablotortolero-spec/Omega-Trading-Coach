-- 2026-12-10 — Índices para las consultas más frecuentes (auditoría, punto R5).
--
-- Qué hace: crea índices en las columnas por las que la app filtra y ordena
-- (user_id, journal_entry_id, entry_date, created_at, to_user, agora_id...).
-- Hoy solo existen las claves primarias y las restricciones unique, así que
-- cada consulta por usuario recorre la tabla completa. Con pocos datos no se
-- nota; con meses de journal y varios usuarios, Historial, Estadísticas,
-- el total de Virtus y las políticas RLS se vuelven lentos.
--
-- También indexa las llaves foráneas con "on delete cascade" o "set null":
-- sin índice, borrar un journal o una cuenta obliga a recorrer las tablas hijas.
--
-- Por qué es seguro:
--   * Solo agrega índices: no cambia datos, columnas, políticas ni funciones.
--   * "if not exists": se puede correr más de una vez.
--   * Se omiten los índices que ya cubre una clave primaria o un unique cuya
--     primera columna es la misma (por ejemplo journal_entries(user_id, entry_date)).
--   * No usa "concurrently" porque el SQL Editor corre el script en una sola
--     transacción. Cada "create index" bloquea las escrituras (no las lecturas)
--     de su tabla hasta que termina el script completo. Con el tamaño actual
--     de las tablas son pocos segundos, pero conviene aplicarlo fuera del
--     horario de mercado. El "lock_timeout" hace que, si una tabla está
--     ocupada, el script falle y se deshaga entero en vez de dejar en cola
--     las escrituras de los usuarios; se vuelve a correr sin problema.
--
-- Requisito: tiene que estar aplicado 2026-12-09-sellado-atomico.sql (crea
-- post_session_responses.journal_entry_id). Si no, falla y no cambia nada.
--
-- Para deshacerlo: drop index if exists public.<nombre>; (uno por cada índice).

set lock_timeout = '5s';

-- Journal y operaciones
create index if not exists operations_user_id_entry_date_idx
  on public.operations (user_id, entry_date);
create index if not exists operations_journal_entry_id_idx
  on public.operations (journal_entry_id);
create index if not exists operation_funding_accounts_funding_account_id_idx
  on public.operation_funding_accounts (funding_account_id);
create index if not exists entry_feedback_journal_entry_id_idx
  on public.entry_feedback (journal_entry_id);
create index if not exists entry_feedback_author_id_idx
  on public.entry_feedback (author_id);

-- Sesión
create index if not exists pre_session_responses_user_id_created_at_idx
  on public.pre_session_responses (user_id, created_at);
create index if not exists post_session_responses_journal_entry_id_idx
  on public.post_session_responses (journal_entry_id);

-- Virtus y misiones
create index if not exists virtus_events_user_id_created_at_idx
  on public.virtus_events (user_id, created_at);
create index if not exists virtus_events_journal_entry_id_idx
  on public.virtus_events (journal_entry_id);
create index if not exists ai_missions_user_id_created_at_idx
  on public.ai_missions (user_id, created_at);
create index if not exists goal_notes_user_id_goal_id_idx
  on public.goal_notes (user_id, goal_id);

-- Cuentas de fondeo
create index if not exists funding_accounts_user_id_idx
  on public.funding_accounts (user_id);
create index if not exists funding_account_balance_events_funding_account_id_idx
  on public.funding_account_balance_events (funding_account_id);
create index if not exists funding_account_balance_events_journal_entry_id_idx
  on public.funding_account_balance_events (journal_entry_id);
create index if not exists funding_account_balance_events_user_id_idx
  on public.funding_account_balance_events (user_id);
create index if not exists funding_payouts_user_id_idx
  on public.funding_payouts (user_id);
create index if not exists funding_payouts_funding_account_id_idx
  on public.funding_payouts (funding_account_id);
create index if not exists journal_funding_accounts_funding_account_id_idx
  on public.journal_funding_accounts (funding_account_id);
create index if not exists journal_funding_accounts_user_id_idx
  on public.journal_funding_accounts (user_id);

-- Social y Ágoras
create index if not exists friend_requests_to_user_idx
  on public.friend_requests (to_user);
create index if not exists journal_shares_to_user_created_at_idx
  on public.journal_shares (to_user, created_at);
create index if not exists journal_shares_from_user_idx
  on public.journal_shares (from_user);
create index if not exists journal_shares_agora_id_idx
  on public.journal_shares (agora_id);
create index if not exists agoras_owner_id_idx
  on public.agoras (owner_id);
create index if not exists agora_members_user_id_idx
  on public.agora_members (user_id);
create index if not exists agora_join_requests_user_id_idx
  on public.agora_join_requests (user_id);
create index if not exists agora_messages_agora_id_created_at_idx
  on public.agora_messages (agora_id, created_at);
create index if not exists agora_messages_author_id_idx
  on public.agora_messages (author_id);
create index if not exists agora_files_agora_id_idx
  on public.agora_files (agora_id);
create index if not exists agora_files_uploader_id_idx
  on public.agora_files (uploader_id);
