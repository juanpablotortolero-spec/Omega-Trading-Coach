/**
 * Reglas puras de las cuentas de fondeo cargadas a mano (réplica de la cuenta
 * de la prop firm). Viven aquí, sin Supabase, para probarlas con node --test;
 * Conexiones, FundingAccountCard, FundingHistoryModal y api.ts solo las usan.
 *
 * Hoy el MLL (drawdownLimit) es un número fijo que carga el usuario para los
 * tres tipos (EOD, TRAILING, DAILY): el tipo es una etiqueta. Si algún día el
 * MLL se mueve con el saldo máximo, esa regla va en este archivo.
 */

export type FundingBalances = {
  startingBalance: number;
  currentBalance: number;
  profitTarget: number;
  drawdownLimit: number;
};

export type FundingAccountsSummary = {
  used: number;
  passed: number;
  breached: number;
  active: number;
  inactive: number;
};

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Posición del saldo inicial y del actual en la barra de la tarjeta, que va
 * del MLL (0 %) a la meta (100 %).
 */
export function fundingSliderPositions(account: FundingBalances): { startPct: number; currentPct: number } {
  const range = account.profitTarget - account.drawdownLimit;
  return {
    startPct: clampPct(((account.startingBalance - account.drawdownLimit) / range) * 100),
    currentPct: clampPct(((account.currentBalance - account.drawdownLimit) / range) * 100),
  };
}

/** Ganancia hecha desde el saldo inicial y la que pide la meta. */
export function fundingProfitProgress(account: FundingBalances): { earned: number; goal: number } {
  return {
    earned: account.currentBalance - account.startingBalance,
    goal: account.profitTarget - account.startingBalance,
  };
}

/** Conteo del Historial de Cuentas: total y cuántas hay en cada estado. */
export function summarizeFundingStatuses(statuses: readonly string[]): FundingAccountsSummary {
  const count = (status: string) => statuses.filter((value) => value === status).length;
  return {
    used: statuses.length,
    passed: count('passed'),
    breached: count('breached'),
    active: count('active'),
    inactive: count('inactive'),
  };
}

/**
 * Trading Days de cada cuenta: días de journal distintos vinculados a ella.
 * Se calcula en vivo (no es una columna) para que no se desincronice.
 */
export function countTradingDaysByAccount(
  links: readonly { accountId: string; entryDate: string | null | undefined }[],
): Map<string, number> {
  const datesByAccount = new Map<string, Set<string>>();
  for (const link of links) {
    if (!link.entryDate) continue;
    const dates = datesByAccount.get(link.accountId) ?? new Set<string>();
    dates.add(link.entryDate);
    datesByAccount.set(link.accountId, dates);
  }
  return new Map([...datesByAccount].map(([accountId, dates]) => [accountId, dates.size]));
}

/**
 * Variación reciente del saldo en % del saldo inicial, con un decimal.
 * null si no hubo movimientos o la cuenta no tiene saldo inicial.
 */
export function recentDeltaPct(recentDelta: number | undefined, startingBalance: number): number | null {
  if (recentDelta === undefined || startingBalance === 0) return null;
  return Math.round((recentDelta / startingBalance) * 1000) / 10;
}

/** Lee un número escrito por el usuario. Vacío o inválido es null: Number('') daría 0. */
function parseNumberInput(text: string): number | null {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export type FundingAccountFormInput = {
  accountName: string;
  startingBalance: string;
  profitTarget: string;
  drawdownLimit: string;
  dailyLossLimit: string;
};

export type FundingAccountNumbers = {
  accountName: string;
  startingBalance: number;
  profitTarget: number;
  drawdownLimit: number;
  dailyLossLimit: number | null;
};

export type FundingAccountValidation = { ok: true; value: FundingAccountNumbers } | { ok: false; error: string };

/**
 * Valida el formulario de una cuenta nueva. Además de que los números existan,
 * exige el orden MLL < saldo inicial < meta: con otro orden el % de drawdown y
 * la barra de la tarjeta no tienen sentido.
 */
export function validateFundingAccountInput(input: FundingAccountFormInput): FundingAccountValidation {
  const accountName = input.accountName.trim();
  const startingBalance = parseNumberInput(input.startingBalance);
  const profitTarget = parseNumberInput(input.profitTarget);
  const drawdownLimit = parseNumberInput(input.drawdownLimit);
  if (!accountName || startingBalance === null || profitTarget === null || drawdownLimit === null) {
    return { ok: false, error: 'Completa todos los campos con valores válidos.' };
  }
  if (startingBalance <= 0) {
    return { ok: false, error: 'El balance inicial tiene que ser mayor que 0.' };
  }
  if (drawdownLimit >= startingBalance) {
    return { ok: false, error: 'El límite de pérdida (MLL) tiene que ser menor que el balance inicial.' };
  }
  if (profitTarget <= startingBalance) {
    return { ok: false, error: 'La meta tiene que ser mayor que el balance inicial.' };
  }

  let dailyLossLimit: number | null = null;
  if (input.dailyLossLimit.trim()) {
    dailyLossLimit = parseNumberInput(input.dailyLossLimit);
    if (dailyLossLimit === null || dailyLossLimit <= 0) {
      return { ok: false, error: 'El Daily Loss Limit tiene que ser un monto mayor que 0.' };
    }
  }

  return { ok: true, value: { accountName, startingBalance, profitTarget, drawdownLimit, dailyLossLimit } };
}

/** Saldo escrito a mano en la tarjeta. null si está vacío o no es un número. */
export function parseBalanceInput(text: string): number | null {
  return parseNumberInput(text);
}

/** Monto de un payout: solo mayor que 0. */
export function parsePayoutAmount(text: string): number | null {
  const value = parseNumberInput(text);
  return value !== null && value > 0 ? value : null;
}
