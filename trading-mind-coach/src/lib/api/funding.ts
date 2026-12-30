// Cuentas de fondeo (Conexiones): cuentas cargadas a mano, saldo, estado,
// payouts, vínculo con el journal y tendencia de saldo.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import type { Database } from '../database.types';
import {
  countTradingDaysByAccount,
  recentDeltaPct,
  summarizeFundingStatuses,
  type FundingAccountsSummary,
} from '../fundingRules';
import { computeDangerPct } from '../risk';
import { supabase } from '../supabaseClient';

// ---------------------------------------------------------------------------
// Gestor de Cuentas de Fondeo — Conexiones
// ---------------------------------------------------------------------------

export type FundingAccountType = 'EVAL' | 'PA';
export type FundingAccountStatus = 'active' | 'breached' | 'passed' | 'inactive';
export type FundingDrawdownType = 'EOD' | 'TRAILING' | 'DAILY';

export type FundingAccount = {
  id: string;
  accountName: string;
  accountType: FundingAccountType;
  accountNumber: string | null;
  status: FundingAccountStatus;
  drawdownType: FundingDrawdownType;
  startingBalance: number;
  currentBalance: number;
  profitTarget: number;
  drawdownLimit: number;
  dailyLossLimit: number | null;
  tradingDays: number;
  createdAt: string;
};

const FUNDING_ACCOUNT_COLUMNS =
  'id, account_name, account_type, account_number, status, drawdown_type, starting_balance, current_balance, profit_target, drawdown_limit, daily_loss_limit, created_at';

type FundingAccountRow = Pick<
  Database['public']['Tables']['funding_accounts']['Row'],
  | 'id'
  | 'account_name'
  | 'account_type'
  | 'account_number'
  | 'status'
  | 'drawdown_type'
  | 'starting_balance'
  | 'current_balance'
  | 'profit_target'
  | 'drawdown_limit'
  | 'daily_loss_limit'
  | 'created_at'
>;

function mapFundingAccountRow(row: FundingAccountRow, tradingDays: number): FundingAccount {
  return {
    id: row.id,
    accountName: row.account_name,
    // Columnas text con check en la base; la app solo escribe estos valores.
    accountType: row.account_type as FundingAccountType,
    accountNumber: row.account_number,
    status: row.status as FundingAccountStatus,
    drawdownType: row.drawdown_type as FundingDrawdownType,
    startingBalance: row.starting_balance,
    currentBalance: row.current_balance,
    profitTarget: row.profit_target,
    drawdownLimit: row.drawdown_limit,
    dailyLossLimit: row.daily_loss_limit,
    tradingDays,
    createdAt: row.created_at,
  };
}

/**
 * Cuentas sin contar los Trading Days (quedan en 0): para las pantallas que no
 * los muestran. Contarlos baja un vínculo por cada día y cuenta del historial.
 */
export async function getFundingAccountsWithoutDays(userId: string): Promise<FundingAccount[]> {
  const { data, error } = await supabase
    .from('funding_accounts')
    .select(FUNDING_ACCOUNT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => mapFundingAccountRow(row, 0));
}

/**
 * Trading Days no es una columna — se cuenta en vivo desde
 * journal_funding_accounts + journal_entries (días de journal distintos
 * asociados a cada cuenta), para que nunca se desincronice de la realidad.
 */
export async function getFundingAccounts(userId: string): Promise<FundingAccount[]> {
  const [accounts, { data: links, error: linksError }] = await Promise.all([
    getFundingAccountsWithoutDays(userId),
    supabase
      .from('journal_funding_accounts')
      .select('funding_account_id, journal_entries(entry_date)')
      .eq('user_id', userId),
  ]);

  if (linksError) throw linksError;

  const tradingDays = countTradingDaysByAccount(
    (links ?? []).map((link) => ({ accountId: link.funding_account_id, entryDate: link.journal_entries?.entry_date })),
  );

  return accounts.map((account) => ({ ...account, tradingDays: tradingDays.get(account.id) ?? 0 }));
}

export async function createFundingAccount(
  userId: string,
  input: {
    accountName: string;
    accountType: FundingAccountType;
    accountNumber: string | null;
    drawdownType: FundingDrawdownType;
    startingBalance: number;
    profitTarget: number;
    drawdownLimit: number;
    dailyLossLimit: number | null;
  },
): Promise<FundingAccount> {
  const { data, error } = await supabase
    .from('funding_accounts')
    .insert({
      user_id: userId,
      account_name: input.accountName,
      account_type: input.accountType,
      account_number: input.accountNumber,
      drawdown_type: input.drawdownType,
      starting_balance: input.startingBalance,
      current_balance: input.startingBalance,
      profit_target: input.profitTarget,
      drawdown_limit: input.drawdownLimit,
      daily_loss_limit: input.dailyLossLimit,
    })
    .select(FUNDING_ACCOUNT_COLUMNS)
    .single();

  if (error) throw error;
  return mapFundingAccountRow(data, 0);
}

export async function updateFundingAccountBalance(userId: string, accountId: string, newBalance: number): Promise<void> {
  const { error } = await supabase
    .from('funding_accounts')
    .update({ current_balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', accountId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function updateFundingAccountStatus(
  userId: string,
  accountId: string,
  status: FundingAccountStatus,
): Promise<void> {
  const { error } = await supabase
    .from('funding_accounts')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', accountId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function deleteFundingAccount(userId: string, accountId: string): Promise<void> {
  const { error } = await supabase
    .from('funding_accounts')
    .delete()
    .eq('id', accountId)
    .eq('user_id', userId);
  if (error) throw error;
}

export type { FundingAccountsSummary };

export async function getFundingAccountsSummary(userId: string): Promise<FundingAccountsSummary> {
  const { data, error } = await supabase.from('funding_accounts').select('status').eq('user_id', userId);
  if (error) throw error;
  return summarizeFundingStatuses((data ?? []).map((row) => row.status));
}

export type FundingPayout = {
  id: string;
  accountId: string | null;
  accountName: string | null;
  amount: number;
  payoutDate: string;
  createdAt: string;
};

export async function getFundingPayouts(userId: string): Promise<FundingPayout[]> {
  const { data, error } = await supabase
    .from('funding_payouts')
    .select('id, funding_account_id, amount, payout_date, created_at, funding_accounts(account_name)')
    .eq('user_id', userId)
    .order('payout_date', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    accountId: row.funding_account_id,
    accountName: row.funding_accounts?.account_name ?? null,
    amount: row.amount,
    payoutDate: row.payout_date,
    createdAt: row.created_at,
  }));
}

export async function createFundingPayout(
  userId: string,
  input: { accountId: string | null; amount: number; payoutDate: string },
): Promise<void> {
  const { error } = await supabase.from('funding_payouts').insert({
    user_id: userId,
    funding_account_id: input.accountId,
    amount: input.amount,
    payout_date: input.payoutDate,
  });
  if (error) throw error;
}

/** Ids de las cuentas de fondeo ya asociadas a un journal (para precargar los checkboxes al reabrir la Fase 2). */
export async function getJournalFundingAccountIds(journalEntryId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('journal_funding_accounts')
    .select('funding_account_id')
    .eq('journal_entry_id', journalEntryId);

  if (error) throw error;
  return (data ?? []).map((row) => row.funding_account_id);
}

/** Cuentas de fondeo reales asociadas a un journal — para el candado de riesgo de Omega. */
export async function getFundingAccountsForJournalEntry(journalEntryId: string): Promise<FundingAccount[]> {
  const { data, error } = await supabase
    .from('journal_funding_accounts')
    .select(`funding_accounts (${FUNDING_ACCOUNT_COLUMNS})` as const)
    .eq('journal_entry_id', journalEntryId);

  if (error) throw error;
  return (data ?? []).flatMap((row) => (row.funding_accounts ? [mapFundingAccountRow(row.funding_accounts, 0)] : []));
}

export type FundingAccountTrend = FundingAccount & {
  dangerPct: number;
  /** Delta de balance de los últimos `windowDays` (null si no hay eventos suficientes en esa ventana todavía). */
  recentDeltaPct: number | null;
};

/**
 * Cuentas activas + su % de riesgo (misma fórmula que la tarjeta) y una
 * tendencia simple a partir de funding_account_balance_events — para el
 * panel de Gestor de Riesgo del Tab Estado de Omega Coach.
 */
export async function getFundingAccountsWithTrend(userId: string, windowDays = 7): Promise<FundingAccountTrend[]> {
  const accounts = (await getFundingAccountsWithoutDays(userId)).filter((account) => account.status === 'active');
  if (accounts.length === 0) return [];

  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
  const { data: events, error } = await supabase
    .from('funding_account_balance_events')
    .select('funding_account_id, delta, created_at')
    .eq('user_id', userId)
    .in(
      'funding_account_id',
      accounts.map((account) => account.id),
    )
    .gte('created_at', since);
  if (error) throw error;

  const deltaByAccount = new Map<string, number>();
  (events ?? []).forEach((event) => {
    deltaByAccount.set(event.funding_account_id, (deltaByAccount.get(event.funding_account_id) ?? 0) + event.delta);
  });

  return accounts.map((account) => {
    const recentDelta = deltaByAccount.get(account.id);
    return {
      ...account,
      dangerPct: computeDangerPct(account.startingBalance, account.currentBalance, account.drawdownLimit),
      recentDeltaPct: recentDeltaPct(recentDelta, account.startingBalance),
    };
  });
}
