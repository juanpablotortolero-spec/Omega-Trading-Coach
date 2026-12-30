// Manual Operativo: Trading Plan del usuario y su diario de metas (goal_notes).
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { supabase } from '../supabaseClient';
import { shareInFlight } from '../shareInFlight';

export type TraderType = 'Scalper' | 'Day trader' | 'Swing trader' | 'Position trader';

export type SetupItem = {
  id: string;
  name: string;
  description: string;
  summary: string;
  historicalWinrate: string;
  qualityNotes: string;
  bestDays: number[];
};

export type ScenarioItem = {
  id: string;
  name: string;
  description: string;
};

export type GoalItem = {
  id: string;
  text: string;
  reward: string;
  progressPct: number;
};

export type TradingPlan = {
  trader_type: TraderType | null;
  trades_crypto: boolean;
  session_time: string | null;
  schedule_start: string | null;
  schedule_end: string | null;
  max_trades_per_session: string | null;
  no_trade_days: string | null;
  setups: SetupItem[];
  scenarios: ScenarioItem[];
  risk_management: string | null;
  position_management: string | null;
  max_weekly_drawdown: string | null;
  losing_streak_plan: string | null;
  macro_event_plan: string | null;
  psychological_rules: string | null;
  market_analysis_rules: string | null;
  capital_preservation_rules: string | null;
  payout_plan: string | null;
  goals: GoalItem[];
  extra_notes: string | null;
  quality_tiers: string[];
};

export const defaultQualityTiers = ['A+', 'A', 'B', 'No ejecuté'];

export const emptyTradingPlan: TradingPlan = {
  trader_type: null,
  trades_crypto: false,
  session_time: null,
  schedule_start: null,
  schedule_end: null,
  max_trades_per_session: null,
  no_trade_days: null,
  setups: [],
  scenarios: [],
  risk_management: null,
  position_management: null,
  max_weekly_drawdown: null,
  losing_streak_plan: null,
  macro_event_plan: null,
  psychological_rules: null,
  market_analysis_rules: null,
  capital_preservation_rules: null,
  payout_plan: null,
  goals: [],
  extra_notes: null,
  quality_tiers: defaultQualityTiers,
};

async function fetchTradingPlan(userId: string): Promise<TradingPlan | null> {
  const { data, error } = await supabase
    .from('trading_plan')
    .select(
      'trader_type, trades_crypto, session_time, schedule_start, schedule_end, max_trades_per_session, no_trade_days, setups, scenarios, risk_management, position_management, max_weekly_drawdown, losing_streak_plan, macro_event_plan, psychological_rules, market_analysis_rules, capital_preservation_rules, payout_plan, goals, extra_notes, quality_tiers',
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  /**
   * Rows saved before a field existed (or edited outside this app) can be
   * missing keys entirely — normalize so every consumer gets real defaults
   * instead of `undefined` leaking into inputs/sliders as misleading values
   * (e.g. a range input silently defaulting to 50%).
   */
  return {
    ...data,
    trades_crypto: data.trades_crypto ?? false,
    setups: ((data.setups ?? []) as Partial<SetupItem>[]).map((item) => ({
      id: item.id ?? crypto.randomUUID(),
      name: item.name ?? '',
      description: item.description ?? '',
      summary: item.summary ?? '',
      historicalWinrate: item.historicalWinrate ?? '',
      qualityNotes: item.qualityNotes ?? '',
      bestDays: item.bestDays ?? [],
    })),
    scenarios: ((data.scenarios ?? []) as Partial<ScenarioItem>[]).map((item) => ({
      id: item.id ?? crypto.randomUUID(),
      name: item.name ?? '',
      description: item.description ?? '',
    })),
    goals: ((data.goals ?? []) as Partial<GoalItem>[]).map((item) => ({
      id: item.id ?? crypto.randomUUID(),
      text: item.text ?? '',
      reward: item.reward ?? '',
      progressPct: item.progressPct ?? 0,
    })),
    quality_tiers:
      Array.isArray(data.quality_tiers) && data.quality_tiers.length > 0
        ? (data.quality_tiers as string[])
        : defaultQualityTiers,
  } as TradingPlan;
}

/**
 * Alcanza para que la puerta de AppAutenticada, el Dashboard y las medallas
 * compartan una sola consulta al abrir la app (#62), y es lo bastante corto
 * para que un cambio hecho en otro dispositivo aparezca enseguida.
 */
const PLAN_REUSE_MS = 10_000;

export const getTradingPlan = shareInFlight(fetchTradingPlan, { reuseMs: PLAN_REUSE_MS });

/**
 * trading_plan has a UNIQUE(user_id) constraint (added alongside this feature) — one
 * plan per trader. Upsert so every autosave writes to the same row.
 */
export async function upsertTradingPlan(userId: string, plan: TradingPlan): Promise<void> {
  // Se olvida antes y después: quien lo pida durante el guardado consulta la base,
  // y quien lo pida después no recibe una lectura de antes (ver shareInFlight).
  // También si falla: con la red cortada, la base pudo guardar igual.
  getTradingPlan.forget();
  try {
    const { error } = await supabase
      .from('trading_plan')
      .upsert({ user_id: userId, ...plan }, { onConflict: 'user_id' });
    if (error) throw error;
  } finally {
    getTradingPlan.forget();
  }
}

export type GoalNote = { id: string; goalId: string; goalText: string; note: string; createdAt: string };

/** Diario de progreso por meta — 100% escrito por el trader, aislado de Virtus/Ataraxia/XP. */
export async function getGoalNotes(userId: string, goalId: string): Promise<GoalNote[]> {
  const { data, error } = await supabase
    .from('goal_notes')
    .select('id, goal_id, goal_text, note, created_at')
    .eq('user_id', userId)
    .eq('goal_id', goalId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    goalId: row.goal_id,
    goalText: row.goal_text,
    note: row.note,
    createdAt: row.created_at,
  }));
}

export async function addGoalNote(userId: string, goalId: string, goalText: string, note: string): Promise<void> {
  const { error } = await supabase
    .from('goal_notes')
    .insert({ user_id: userId, goal_id: goalId, goal_text: goalText, note: note.trim() });
  if (error) throw error;
}
