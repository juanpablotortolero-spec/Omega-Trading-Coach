// Operaciones (trades) de un journal: tipos, operación vacía, lectura y guardado
// atómico con la RPC save_journal_operations.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import type { Json } from '../database.types';
import { buildOperationPayloads } from '../operationRules';
import { supabase } from '../supabaseClient';
import type { ScreenshotItem } from './journal';
import { refreshScreenshotUrls } from './screenshots';

export type Direction = 'long' | 'short';
export type ExecutionWindow = 'london_open' | 'ny_am' | 'ny_pm' | 'outside_window';

// ---------------------------------------------------------------------------
// Operaciones (trades within a journal entry)
// ---------------------------------------------------------------------------

/**
 * Free text, not a fixed union — quality tiers are user-configurable via
 * trading_plan.quality_tiers (Módulo 2 personalización).
 */
export type OperationQuality = string;

export type OperationOutcome = 'TP' | 'SL' | 'BE';

export type OperationItem = {
  id: string;
  symbol: string;
  direction: Direction | null;
  model: string;
  quality: OperationQuality | null;
  session: ExecutionWindow | null;
  entryPrice: string;
  stopLoss: string;
  takeProfit: string;
  riskReward: string;
  pnl: string;
  outcome: OperationOutcome | null;
  lesson: string;
  brokePlan: boolean;
  screenshots: ScreenshotItem[];
  lotSize: string;
  entryTime: string | null;
  exitTime: string | null;
  brokerSource: string | null;
  isAutoSynced: boolean;
  accountLabel: string | null;
  /** Cuentas reales de Conexiones vinculadas a esta operación — el P&L se aplica a cada una al sellar Fase 2 (ver saveJournalOperations). */
  fundingAccountIds: string[];
};

export function newOperation(): OperationItem {
  return {
    id: crypto.randomUUID(),
    symbol: '',
    direction: null,
    model: '',
    quality: null,
    session: null,
    entryPrice: '',
    stopLoss: '',
    takeProfit: '',
    riskReward: '',
    pnl: '',
    outcome: null,
    lesson: '',
    brokePlan: false,
    screenshots: [],
    lotSize: '',
    entryTime: null,
    exitTime: null,
    brokerSource: null,
    isAutoSynced: false,
    accountLabel: null,
    fundingAccountIds: [],
  };
}

export async function getOperations(journalEntryId: string): Promise<OperationItem[]> {
  const { data, error } = await supabase
    .from('operations')
    .select(
      'id, symbol, direction, model, quality, session, entry_price, stop_loss, take_profit, risk_reward, pnl, outcome, lesson, broke_plan, screenshots, lot_size, entry_time, exit_time, broker_source, is_auto_synced, account_label, operation_funding_accounts(funding_account_id)',
    )
    .eq('journal_entry_id', journalEntryId)
    .order('created_at', { ascending: true });

  if (error) throw error;

  return Promise.all(
    (data ?? []).map(async (row) => ({
      id: row.id,
      symbol: row.symbol,
      direction: row.direction as Direction,
      model: row.model ?? '',
      quality: row.quality as OperationQuality | null,
      session: row.session as ExecutionWindow | null,
      entryPrice: row.entry_price?.toString() ?? '',
      stopLoss: row.stop_loss?.toString() ?? '',
      takeProfit: row.take_profit?.toString() ?? '',
      riskReward: row.risk_reward ?? '',
      pnl: row.pnl?.toString() ?? '',
      outcome: row.outcome as OperationOutcome | null,
      lesson: row.lesson ?? '',
      brokePlan: row.broke_plan,
      screenshots: await refreshScreenshotUrls(
        Array.isArray(row.screenshots) ? (row.screenshots as ScreenshotItem[]) : [],
      ),
      lotSize: row.lot_size?.toString() ?? '',
      entryTime: row.entry_time,
      exitTime: row.exit_time,
      brokerSource: row.broker_source,
      isAutoSynced: Boolean(row.is_auto_synced),
      accountLabel: row.account_label,
      fundingAccountIds: (row.operation_funding_accounts ?? []).map((link) => link.funding_account_id),
    })),
  );
}

/**
 * Guarda las operaciones del día en una sola transacción de Postgres (RPC
 * `save_journal_operations`, ver supabase/sql/2026-12-09-sellado-atomico.sql):
 * reemplaza las operaciones y sus vínculos con cuentas de fondeo, y si se
 * pasa `fundingAccountIds` también las cuentas del journal. O se guarda todo o
 * nada, así un corte de red ya no puede dejar el día sin operaciones.
 *
 * Con `sealPhase2` además aplica el P&L a cada cuenta por diferencia contra lo
 * ya aplicado por este journal (sellar dos veces no lo duplica) y marca la
 * Fase 2 como sellada. Devuelve la fecha de sello de la Fase 2, o null si no
 * se pidió sellar.
 */
export async function saveJournalOperations(
  journalEntryId: string,
  operations: OperationItem[],
  options: { fundingAccountIds?: string[]; sealPhase2?: boolean } = {},
): Promise<string | null> {
  const { data, error } = await supabase.rpc('save_journal_operations', {
    p_journal_entry_id: journalEntryId,
    // jsonb: los campos undefined no viajan en el JSON, así que el arreglo es
    // un Json válido aunque TypeScript no pueda comprobarlo campo por campo.
    p_operations: buildOperationPayloads(operations) as unknown as Json,
    // Omitirlo equivale a null en la función (default null): no cambia las cuentas.
    p_funding_account_ids: options.fundingAccountIds,
    p_seal_phase2: options.sealPhase2 ?? false,
  });
  if (error) throw error;
  return (data as string | null) ?? null;
}
