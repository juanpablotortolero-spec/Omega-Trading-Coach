/**
 * Reglas puras del Recap Semanal, el Cierre Mensual y el arrastre del día
 * anterior del Briefing. omegaRecap.ts trae los datos de Supabase y llama a
 * estas funciones; aquí no hay red, así que se prueban con node --test.
 */
import {
  computeDisciplineTimeline,
  type CheckId,
  type DailyDisciplineScore,
  type DisciplineOperationInput,
} from './disciplineScore';
import { CHECK_COPY } from './missionCatalog';
import { buildMonthlyVerdict, buildWeeklyVerdict } from './omegaCoachTemplates';
import { tallyLabels } from './tradeMetrics';

/** Lo que el Coach necesita de cada operación guardada. */
export type RecapOperation = {
  entry_date: string;
  model: string | null;
  session: DisciplineOperationInput['session'];
  broke_plan: boolean;
  outcome?: string | null;
  pnl?: number | null;
};

type DisciplineEntries = Parameters<typeof computeDisciplineTimeline>[0];

export type WeeklyRecap = {
  weekly_verdict: string;
  top_strength: string;
  critical_leak: string;
  action_plan: string[];
};

export type MonthlyClose = {
  monthly_verdict: string;
  execution_summary: string;
  psychological_evolution: string;
  top_strength: string;
  critical_leak: string;
  next_month_objectives: string[];
  action_plan: string[];
};

export type MonthlyStats = {
  monthLabel: string;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  pnlTotal: number;
  brokePlanCount: number;
  ataraxiaAvg: number | null;
};

/** Cuántas reglas rotas entran en el plan de acción de la semana y del mes. */
const WEEKLY_TOP_NEGATIVES = 3;
const MONTHLY_TOP_NEGATIVES = 4;
const MONTHLY_OBJECTIVES = 2;

const SUSTAIN_PROCESS = 'Sostené el mismo proceso que te trajo hasta acá.';

/** Agrupa las operaciones por día con los campos que usa el puntaje de disciplina. */
export function groupDisciplineOpsByDate(ops: readonly RecapOperation[]): Map<string, DisciplineOperationInput[]> {
  const opsByDate = new Map<string, DisciplineOperationInput[]>();
  for (const op of ops) {
    const list = opsByDate.get(op.entry_date) ?? [];
    list.push({ model: op.model, session: op.session, brokePlan: op.broke_plan });
    opsByDate.set(op.entry_date, list);
  }
  return opsByDate;
}

/** Deja solo los días entre `start` y `end`, ambos incluidos (fechas YYYY-MM-DD). */
export function entriesInRange<T>(entries: Record<string, T>, start: string, end: string): Record<string, T> {
  return Object.fromEntries(Object.entries(entries).filter(([date]) => date >= start && date <= end));
}

/**
 * Día anterior más reciente con puntaje de Ataraxia: lo que el Briefing usa
 * como «ayer». Solo mira días y operaciones anteriores a `beforeDate`.
 */
export function latestPriorDisciplineDay(
  entries: DisciplineEntries,
  ops: readonly RecapOperation[],
  maxTradesPerSession: string | null,
  beforeDate: string,
): DailyDisciplineScore | null {
  const priorOps = groupDisciplineOpsByDate(ops.filter((op) => op.entry_date < beforeDate));
  const priorEntries = Object.fromEntries(Object.entries(entries).filter(([date]) => date < beforeDate));
  const timeline = computeDisciplineTimeline(priorEntries, priorOps, maxTradesPerSession);
  // computeDisciplineTimeline ya viene ordenada por fecha: el último es el más reciente.
  return timeline[timeline.length - 1] ?? null;
}

type RuleTally = {
  topPositives: { label: string }[];
  topNegatives: { label: string }[];
  idsByLabel: Map<string, CheckId>;
};

function tallyRules(timeline: readonly DailyDisciplineScore[], negativesLimit: number): RuleTally {
  const idsByLabel = new Map<string, CheckId>();
  timeline.forEach((day) => day.negatives.forEach((label, i) => idsByLabel.set(label, day.negativeIds[i])));
  return {
    topPositives: tallyLabels(
      timeline.map((day) => day.positives),
      1,
    ),
    topNegatives: tallyLabels(
      timeline.map((day) => day.negatives),
      negativesLimit,
    ),
    idsByLabel,
  };
}

/**
 * Una misión concreta por cada regla más rota (máximo 3). Si no hubo reglas
 * rotas, devuelve `fallback` para que el plan nunca quede vacío.
 */
export function actionPlanFromNegatives(
  topNegatives: readonly { label: string }[],
  idsByLabel: ReadonlyMap<string, CheckId>,
  fallback: string,
): string[] {
  const plan = topNegatives.slice(0, 3).map((entry) => {
    const id = idsByLabel.get(entry.label);
    return id ? CHECK_COPY[id].missionTask : `Corregí: ${entry.label}`;
  });
  return plan.length > 0 ? plan : [fallback];
}

export function buildWeeklyRecapContent(input: {
  timeline: readonly DailyDisciplineScore[];
  greenDays: number;
  redDays: number;
}): WeeklyRecap {
  const { topPositives, topNegatives, idsByLabel } = tallyRules(input.timeline, WEEKLY_TOP_NEGATIVES);
  return {
    weekly_verdict: buildWeeklyVerdict(input.greenDays, input.redDays),
    top_strength: topPositives[0]?.label ?? 'Sin patrón positivo repetido esta semana todavía.',
    critical_leak: topNegatives[0]?.label ?? 'Sin fuga repetida detectada esta semana.',
    action_plan: actionPlanFromNegatives(topNegatives, idsByLabel, SUSTAIN_PROCESS),
  };
}

/** Promedio redondeado de Ataraxia; null si no hay días con puntaje. */
export function averageAtaraxia(timeline: readonly DailyDisciplineScore[]): number | null {
  if (timeline.length === 0) return null;
  return Math.round(timeline.reduce((sum, day) => sum + day.score, 0) / timeline.length);
}

export function computeMonthlyStats(
  ops: readonly RecapOperation[],
  timeline: readonly DailyDisciplineScore[],
  monthStart: string,
): MonthlyStats {
  return {
    // Mediodía local: con medianoche, una zona al oeste de UTC podía caer en el mes anterior.
    monthLabel: new Date(`${monthStart}T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }),
    tradesCount: ops.length,
    winCount: ops.filter((op) => op.outcome === 'TP').length,
    lossCount: ops.filter((op) => op.outcome === 'SL').length,
    pnlTotal: ops.reduce((sum, op) => sum + (op.pnl ?? 0), 0),
    brokePlanCount: ops.filter((op) => op.broke_plan).length,
    ataraxiaAvg: averageAtaraxia(timeline),
  };
}

export function buildMonthlyCloseContent(stats: MonthlyStats, timeline: readonly DailyDisciplineScore[]): MonthlyClose {
  const { topPositives, topNegatives, idsByLabel } = tallyRules(timeline, MONTHLY_TOP_NEGATIVES);
  return {
    monthly_verdict: buildMonthlyVerdict(
      stats.tradesCount,
      stats.winCount,
      stats.lossCount,
      stats.pnlTotal,
      stats.ataraxiaAvg,
    ),
    execution_summary:
      stats.tradesCount === 0
        ? 'Sin operaciones registradas este mes.'
        : `${stats.winCount}/${stats.tradesCount} operaciones ganadoras, ${stats.brokePlanCount} con ruptura de plan marcada.`,
    psychological_evolution:
      stats.ataraxiaAvg === null
        ? 'Sin datos suficientes de Ataraxia este mes.'
        : `Ataraxia promedio del mes: ${stats.ataraxiaAvg}%.`,
    top_strength: topPositives[0]?.label ?? 'Sin patrón positivo repetido este mes todavía.',
    critical_leak: topNegatives[0]?.label ?? 'Sin fuga repetida detectada este mes.',
    next_month_objectives: actionPlanFromNegatives(
      topNegatives.slice(0, MONTHLY_OBJECTIVES),
      idsByLabel,
      'Sostené el mismo proceso el próximo mes.',
    ),
    action_plan: actionPlanFromNegatives(topNegatives, idsByLabel, SUSTAIN_PROCESS),
  };
}
