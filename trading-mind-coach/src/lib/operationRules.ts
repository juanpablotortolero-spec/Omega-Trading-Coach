/**
 * Una operación del journal se guarda solo si tiene símbolo y dirección
 * (`buildOperationPayloads`). El sellado tiene que calcular puntos y misiones
 * con esa misma lista: la base valida los puntos Virtus contra lo guardado, así
 * que contar una operación a medio llenar haría que rechace el sellado.
 *
 * Duplicado en SQL: `save_journal_operations` (supabase/sql/2026-12-09-sellado-atomico.sql)
 * aplica la misma regla. Mantener iguales.
 */
export function isPersistableOperation(op: { symbol: string; direction: string | null }): boolean {
  return op.symbol.trim().length > 0 && Boolean(op.direction);
}

/**
 * Tope de operaciones guardadas por día. Duplicado en SQL
 * (`save_journal_operations`, 2026-12-09-sellado-atomico.sql): si cambia aquí,
 * cambia allá.
 */
export const MAX_OPERATIONS_PER_ENTRY = 50;

/** Campo numérico opcional del formulario: vacío o no numérico → null. */
export function parseOptionalNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Lo mínimo de una operación del formulario que hace falta para guardarla (ver OperationItem en api.ts). */
export type OperationFormInput = {
  symbol: string;
  direction: string | null;
  model: string;
  quality: string | null;
  session: string | null;
  entryPrice: string;
  stopLoss: string;
  takeProfit: string;
  riskReward: string;
  pnl: string;
  outcome: string | null;
  lesson: string;
  brokePlan: boolean;
  screenshots: unknown[];
  lotSize: string;
  entryTime: string | null;
  exitTime: string | null;
  brokerSource: string | null;
  isAutoSynced: boolean;
  accountLabel: string | null;
  fundingAccountIds: string[];
};

/** Fila tal como la recibe la RPC `save_journal_operations` (nombres de columnas de `operations`). */
export type OperationPayload = {
  symbol: string;
  direction: string | null;
  model: string | null;
  quality: string | null;
  session: string | null;
  entry_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  risk_reward: string | null;
  pnl: number | null;
  outcome: string | null;
  lesson: string | null;
  broke_plan: boolean;
  screenshots: unknown[];
  lot_size: number | null;
  entry_time: string | null;
  exit_time: string | null;
  broker_source: string | null;
  is_auto_synced: boolean;
  account_label: string | null;
  funding_account_ids: string[];
};

export function toOperationPayload(op: OperationFormInput): OperationPayload {
  return {
    symbol: op.symbol.trim().toUpperCase(),
    direction: op.direction,
    model: op.model || null,
    quality: op.quality,
    session: op.session,
    entry_price: parseOptionalNumber(op.entryPrice),
    stop_loss: parseOptionalNumber(op.stopLoss),
    take_profit: parseOptionalNumber(op.takeProfit),
    risk_reward: op.riskReward || null,
    pnl: parseOptionalNumber(op.pnl),
    outcome: op.outcome,
    lesson: op.lesson || null,
    broke_plan: op.brokePlan,
    screenshots: op.screenshots,
    lot_size: parseOptionalNumber(op.lotSize),
    entry_time: op.entryTime,
    exit_time: op.exitTime,
    broker_source: op.brokerSource,
    is_auto_synced: op.isAutoSynced,
    account_label: op.accountLabel,
    // Sin repetidos: la tabla de vínculos tiene clave (operación, cuenta).
    funding_account_ids: [...new Set(op.fundingAccountIds)],
  };
}

/**
 * Filtra las operaciones guardables y las convierte al formato de la RPC, en
 * el mismo orden en que el usuario las cargó. Avisa antes de llamar a la base
 * si se pasa del tope, para mostrar un mensaje claro.
 */
export function buildOperationPayloads(operations: OperationFormInput[]): OperationPayload[] {
  const payloads = operations.filter(isPersistableOperation).map(toOperationPayload);
  if (payloads.length > MAX_OPERATIONS_PER_ENTRY) {
    throw new Error(`Puedes guardar hasta ${MAX_OPERATIONS_PER_ENTRY} operaciones por día.`);
  }
  return payloads;
}
