import {
  getDisciplineInputsByDate,
  getDisciplineOperations,
  getMissionCompletionEventsInRange,
  getOperationsInRange,
  getTradingPlan,
  getWeekBounds,
  getWeeklyKillSwitchStatus,
} from './api';
import { computeDisciplineTimeline, type DailyDisciplineScore } from './disciplineScore';
import {
  buildMonthlyCloseContent,
  buildWeeklyRecapContent,
  computeMonthlyStats,
  entriesInRange,
  groupDisciplineOpsByDate,
  latestPriorDisciplineDay,
  type MonthlyClose,
  type MonthlyStats,
  type WeeklyRecap,
} from './omegaRecapRules';

// Reemplazo 100% determinista de requestWeeklyRecap/requestMonthlyClose (antes
// llamaban a la Edge Function omega-coach). Este archivo solo trae los datos;
// las reglas y los textos están en omegaRecapRules.ts, con tests.

export type { MonthlyClose, WeeklyRecap };

export type WeeklyRecapResult = {
  recap: WeeklyRecap;
  metrics: {
    greenDays: number;
    redDays: number;
    missionsCompleted: number;
    xpFromMissions: number;
    weekStart: string;
    weekEnd: string;
  };
};

export type MonthlyCloseResult = {
  close: MonthlyClose;
  metrics: MonthlyStats & {
    missionsCompleted: number;
    xpFromMissions: number;
    monthStart: string;
    monthEnd: string;
  };
};

function missionTotals(events: readonly { points: number }[]): { missionsCompleted: number; xpFromMissions: number } {
  return { missionsCompleted: events.length, xpFromMissions: events.reduce((sum, event) => sum + event.points, 0) };
}

export async function buildWeeklyRecap(userId: string, referenceDate: Date = new Date()): Promise<WeeklyRecapResult> {
  const { weekStart, weekEnd } = getWeekBounds(referenceDate);
  const [killSwitch, missionEvents, disciplineInputs, ops, plan] = await Promise.all([
    getWeeklyKillSwitchStatus(userId, referenceDate),
    getMissionCompletionEventsInRange(userId, weekStart, weekEnd),
    getDisciplineInputsByDate(userId, { start: weekStart, end: weekEnd }),
    getOperationsInRange(userId, weekStart, weekEnd),
    getTradingPlan(userId),
  ]);

  const timeline = computeDisciplineTimeline(
    entriesInRange(disciplineInputs, weekStart, weekEnd),
    groupDisciplineOpsByDate(ops),
    plan?.max_trades_per_session ?? null,
  );

  return {
    recap: buildWeeklyRecapContent({ timeline, greenDays: killSwitch.greenDays, redDays: killSwitch.redDays }),
    metrics: {
      greenDays: killSwitch.greenDays,
      redDays: killSwitch.redDays,
      ...missionTotals(missionEvents),
      weekStart,
      weekEnd,
    },
  };
}

export async function buildMonthlyClose(
  userId: string,
  monthStart: string,
  monthEnd: string,
): Promise<MonthlyCloseResult> {
  const [ops, missionEvents, plan, disciplineInputs] = await Promise.all([
    getOperationsInRange(userId, monthStart, monthEnd),
    getMissionCompletionEventsInRange(userId, monthStart, monthEnd),
    getTradingPlan(userId),
    getDisciplineInputsByDate(userId, { start: monthStart, end: monthEnd }),
  ]);

  const timeline = computeDisciplineTimeline(
    entriesInRange(disciplineInputs, monthStart, monthEnd),
    groupDisciplineOpsByDate(ops),
    plan?.max_trades_per_session ?? null,
  );
  const stats = computeMonthlyStats(ops, timeline, monthStart);

  return {
    close: buildMonthlyCloseContent(stats, timeline),
    metrics: { ...stats, ...missionTotals(missionEvents), monthStart, monthEnd },
  };
}

/**
 * Día anterior más reciente con datos suficientes para calcular Ataraxia —
 * reemplaza al "último veredicto guardado" que antes escribía la IA
 * (ai_session_verdicts, ya eliminada). Vive aquí y no en
 * omegaCoachTemplates.ts para que las plantillas no dependan de Supabase.
 */
export async function getLatestPriorDisciplineDay(
  userId: string,
  beforeDate: string,
): Promise<DailyDisciplineScore | null> {
  const [disciplineInputs, allOps, plan] = await Promise.all([
    getDisciplineInputsByDate(userId),
    getDisciplineOperations(userId),
    getTradingPlan(userId),
  ]);
  return latestPriorDisciplineDay(disciplineInputs, allOps, plan?.max_trades_per_session ?? null, beforeDate);
}
