// Misiones: diarias base, de Operador/Psicológicas, semanales (con kill switch)
// y deterministas (tabla ai_missions, nombre heredado).
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { getWeekBounds, summarizeOperationsByDate } from '../calendar';
import type { CheckId } from '../disciplineScore';
import { CHECK_COPY } from '../missionCatalog';
import { pendingWeeklyMissions } from '../missionRules';
import { supabase } from '../supabaseClient';
import type { TodayStatus } from './dashboard';
import type { JournalEntryFull } from './journal';
import type { OperationItem } from './operations';
import { getOperationsInRange } from './statistics';
import type { SetupItem } from './tradingPlan';
import { hasOnlyConstructiveEmotions } from './virtus';

/**
 * Catálogo fijo de "Misiones de hoy" — cada una se verifica sola contra
 * datos reales (TodayStatus), nunca por autoreporte, así que son las únicas
 * elegibles para el Museo de Medallas (necesitan una identidad estable y
 * anti-trampa para poder contar repeticiones).
 */
export type CoreDailyMissionDef = {
  key: string;
  label: string;
  difficulty: 'FÁCIL' | 'MEDIA';
  points: number;
  isDone: (status: TodayStatus) => boolean;
};

export const coreDailyMissionDefinitions: CoreDailyMissionDef[] = [
  {
    key: 'MISSION_EMOTIONAL_STATE',
    label: 'Registra tu estado emocional de hoy',
    difficulty: 'FÁCIL',
    points: 5,
    isDone: (status) => status.emotionalStateSet,
  },
  {
    key: 'MISSION_DIRECTRIZ_DEFINED',
    label: 'Define tu Directriz Operativa antes de operar',
    difficulty: 'FÁCIL',
    points: 5,
    isDone: (status) => status.directrizSet,
  },
  {
    key: 'MISSION_JOURNAL_COMPLETED',
    label: 'Completa tu journal con al menos una operación',
    difficulty: 'MEDIA',
    points: 10,
    isDone: (status) => status.operationsCount > 0,
  },
  {
    key: 'MISSION_QUIZ_COMPLETED',
    label: 'Completa el Quiz Post-Mercado',
    difficulty: 'MEDIA',
    points: 15,
    isDone: (status) => status.quizCompleted,
  },
];

/**
 * Claves de las misiones diarias cumplidas ese día. Se guardan al sellar, dentro
 * de seal_journal_final (una sola transacción con Virtus y el resto del sello).
 * El trigger guard_core_mission_completions vuelve a comprobar cada una.
 */
export function coreMissionKeysFor(status: TodayStatus): string[] {
  return coreDailyMissionDefinitions.filter((mission) => mission.isDone(status)).map((mission) => mission.key);
}

export type MissionCompletionCounts = Record<string, number>;

export async function getCoreMissionCompletionCounts(userId: string): Promise<MissionCompletionCounts> {
  const { data, error } = await supabase.from('core_mission_completions').select('mission_key').eq('user_id', userId);
  if (error) throw error;

  const counts: MissionCompletionCounts = {};
  (data ?? []).forEach((row) => {
    counts[row.mission_key] = (counts[row.mission_key] ?? 0) + 1;
  });
  return counts;
}

export async function getWeeklyMissionCompletionCounts(userId: string): Promise<MissionCompletionCounts> {
  const { data, error } = await supabase.from('weekly_missions').select('mission_key').eq('user_id', userId);
  if (error) throw error;

  const counts: MissionCompletionCounts = {};
  (data ?? []).forEach((row) => {
    counts[row.mission_key] = (counts[row.mission_key] ?? 0) + 1;
  });
  return counts;
}

// ---------------------------------------------------------------------------
// Misiones de Operador y Psicológicas — mismo mecanismo anti-trampa que las
// misiones diarias: se verifican solas contra respuestas reales del quiz,
// operaciones y la Ataraxia ya calculada, nunca por autoreporte.
// ---------------------------------------------------------------------------

export const OPERATOR_PSYCH_MISSION_KEYS = {
  ANALYSIS_CORRECT: 'ANALYSIS_CORRECT',
  RISK_MANAGEMENT_MISSION: 'RISK_MANAGEMENT_MISSION',
  RESPECT_ANALYSIS: 'RESPECT_ANALYSIS',
  NO_NEGATIVE_EMOTIONS: 'NO_NEGATIVE_EMOTIONS',
  DISCIPLINE_85: 'DISCIPLINE_85',
} as const;

// Exportado solo para medals.ts (mismo prefijo al contar misiones de setup).
export const SETUP_MISSION_KEY_PREFIX = 'setup:';

/**
 * Análisis correcto / manejo de riesgo / respeto al análisis / sin emociones
 * negativas / disciplina: las 5 son "una vez por día" como las 4 misiones
 * diarias, así que van en la misma lista que coreMissionKeysFor.
 */
export function operatorPsychMissionKeysFor(input: { entry: JournalEntryFull; ataraxiaScore: number | null }): string[] {
  const quiz = input.entry.custom_fields.quiz;
  const keys: string[] = [];

  if (quiz.bias_correct?.answer === 'Sí') keys.push(OPERATOR_PSYCH_MISSION_KEYS.ANALYSIS_CORRECT);
  if (quiz.risk_respected?.answer === 'Sí') keys.push(OPERATOR_PSYCH_MISSION_KEYS.RISK_MANAGEMENT_MISSION);
  if (quiz.narrative_respected?.answer === 'Sí') keys.push(OPERATOR_PSYCH_MISSION_KEYS.RESPECT_ANALYSIS);
  if (hasOnlyConstructiveEmotions(input.entry.custom_fields.psychology_emotions)) {
    keys.push(OPERATOR_PSYCH_MISSION_KEYS.NO_NEGATIVE_EMOTIONS);
  }
  if (input.ataraxiaScore !== null && input.ataraxiaScore >= 85) {
    keys.push(OPERATOR_PSYCH_MISSION_KEYS.DISCIPLINE_85);
  }
  return keys;
}

/**
 * Medallas de setup: cuentan una vez por setup y por día (índice único de
 * core_mission_completions), aunque el setup se ejecute varias veces;
 * seal_journal_final descarta las repetidas. Las del día se REEMPLAZAN (borra
 * + inserta) en vez de ignorar duplicados, así editar el día corrige el
 * conteo en vez de dejar un setup que ya no está.
 * "Válido" = se ejecutó de verdad (`quality` no nulo ni "No ejecuté") y no
 * rompió el plan; nunca mira el P&L.
 */
export function setupMissionKeysFor(operations: OperationItem[], setups: SetupItem[]): string[] {
  return operations
    .filter((op) => op.quality !== null && op.quality !== 'No ejecuté' && !op.brokePlan && op.model)
    .map((op) => setups.find((setup) => setup.name === op.model))
    .filter((setup): setup is SetupItem => Boolean(setup))
    .map((setup) => `${SETUP_MISSION_KEY_PREFIX}${setup.id}`);
}

// ---------------------------------------------------------------------------
// Misiones semanales — Módulo 5A
// ---------------------------------------------------------------------------

export type WeeklyMissionsStatus = {
  daysWithEntry: number;
  cleanWeek: boolean;
};

// Vive en calendar.ts para que todas las pantallas calculen la semana igual
// (auditoría B7); se reexporta para no cambiar los imports existentes.
export { getWeekBounds };

export type WeeklyKillSwitchStatus = {
  redDays: number;
  greenDays: number;
  triggered: 'red_limit' | 'euphoria' | null;
  weekStart: string;
  weekEnd: string;
};

const RED_DAY_LIMIT = 3;
const GREEN_DAY_LIMIT = 4;

/**
 * Kill-switch semanal — se recalcula en vivo desde journal_entries/operations
 * reales cada vez que se llama, nunca se guarda como un flag. Eso es lo que
 * lo hace imposible de saltarse con un F5 y lo que lo resetea solo el lunes:
 * no hay nada que "expire", la semana simplemente cambia.
 */
export async function getWeeklyKillSwitchStatus(
  userId: string,
  referenceDate: Date,
): Promise<WeeklyKillSwitchStatus> {
  const { weekStart, weekEnd } = getWeekBounds(referenceDate);
  const ops = await getOperationsInRange(userId, weekStart, weekEnd);
  const summaryByDate = summarizeOperationsByDate(ops);

  let redDays = 0;
  let greenDays = 0;
  Object.entries(summaryByDate).forEach(([date, summary]) => {
    const day = new Date(`${date}T12:00:00`);
    const isWeekday = day.getDay() >= 1 && day.getDay() <= 5;
    if (!isWeekday || !summary.hasPnl) return;
    if (summary.pnl < 0) redDays += 1;
    else if (summary.pnl > 0) greenDays += 1;
  });

  const triggered = redDays >= RED_DAY_LIMIT ? 'red_limit' : greenDays >= GREEN_DAY_LIMIT ? 'euphoria' : null;
  return { redDays, greenDays, triggered, weekStart, weekEnd };
}

export async function getWeeklyMissionsStatus(
  userId: string,
  weekStart: string,
  weekEnd: string,
): Promise<WeeklyMissionsStatus> {
  const [{ data: entries, error: entriesError }, { data: ops, error: opsError }] = await Promise.all([
    supabase
      .from('journal_entries')
      .select('entry_date, followed_scenario')
      .eq('user_id', userId)
      .gte('entry_date', weekStart)
      .lte('entry_date', weekEnd),
    supabase
      .from('operations')
      .select('broke_plan')
      .eq('user_id', userId)
      .gte('entry_date', weekStart)
      .lte('entry_date', weekEnd),
  ]);

  if (entriesError) throw entriesError;
  if (opsError) throw opsError;

  const daysWithEntry = new Set((entries ?? []).map((row) => row.entry_date)).size;
  const brokePlan =
    (entries ?? []).some((row) => row.followed_scenario === false) || (ops ?? []).some((row) => row.broke_plan);

  return { daysWithEntry, cleanWeek: daysWithEntry > 0 && !brokePlan };
}

export type WeeklyMissionDefinition = {
  key: string;
  label: string;
  difficulty: 'FÁCIL' | 'MEDIA' | 'DIFÍCIL';
  points: number;
  isDone: (status: WeeklyMissionsStatus) => boolean;
};

export const weeklyMissionDefinitions: WeeklyMissionDefinition[] = [
  {
    key: 'WEEKLY_CLEAN_WEEK',
    label: 'Cierra la semana sin romper tu plan',
    difficulty: 'MEDIA',
    points: 30,
    isDone: (status) => status.cleanWeek,
  },
  {
    key: 'WEEKLY_FULL_WEEK',
    label: 'Completa tu journal 5 días esta semana',
    difficulty: 'DIFÍCIL',
    points: 50,
    isDone: (status) => status.daysWithEntry >= 5,
  },
];

/** Otorga las semanales cumplidas que falten en `completedKeys`; devuelve las claves otorgadas. */
export async function awardWeeklyMissions(
  userId: string,
  weekStart: string,
  status: WeeklyMissionsStatus,
  completedKeys: ReadonlySet<string>,
): Promise<string[]> {
  const pending = pendingWeeklyMissions(weeklyMissionDefinitions, status, completedKeys);
  if (pending.length === 0) return [];

  const rows = pending.map((mission) => ({
    user_id: userId,
    week_start: weekStart,
    mission_key: mission.key,
    points: mission.points,
  }));

  const { error } = await supabase
    .from('weekly_missions')
    .upsert(rows, { onConflict: 'user_id,week_start,mission_key', ignoreDuplicates: true });

  if (error) throw error;
  return pending.map((mission) => mission.key);
}

export async function getCompletedWeeklyMissionKeys(userId: string, weekStart: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('weekly_missions')
    .select('mission_key')
    .eq('user_id', userId)
    .eq('week_start', weekStart);

  if (error) throw error;
  return new Set((data ?? []).map((row) => row.mission_key));
}

// ---------------------------------------------------------------------------
// Misiones deterministas — asignadas y completadas al sellar (planDeterministicMissions + seal_journal_final)
// (ver más abajo), llamada al sellar el journal. El trader no marca sus
// propias misiones como completadas; se verifican solas contra qué reglas de
// computeDisciplineScore se rompieron o se cumplieron ese día.
// ---------------------------------------------------------------------------

export type AiMissionFrequency = 'diaria' | 'semanal' | 'unica';

export type AiMission = {
  id: string;
  title: string;
  description: string;
  reward_xp: number;
  completed: boolean;
  progress_pct: number;
  frequency: AiMissionFrequency;
  created_at: string;
  requires_reflection: boolean;
  reflection_answer: string | null;
  reflection_answered_at: string | null;
  expired_at: string | null;
  xp_awarded: boolean;
};

/**
 * Trae las misiones vigentes: activas y completadas. Las expiradas se dejan en
 * la base porque ninguna pantalla las muestra y son la mayoría del historial
 * (con 18 meses, 82 kB por cada apertura del Dashboard).
 */
export async function getAiMissions(userId: string): Promise<AiMission[]> {
  const { data, error } = await supabase
    .from('ai_missions')
    .select(
      'id, title, description, reward_xp, completed, progress_pct, frequency, created_at, requires_reflection, reflection_answer, reflection_answered_at, expired_at, xp_awarded',
    )
    .eq('user_id', userId)
    .is('expired_at', null)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as AiMission[];
}

/** true si la misión sigue vigente para mostrarse en el Centro de Misiones Activas. */
export function isMissionActive(mission: AiMission): boolean {
  return !mission.expired_at;
}

/**
 * Escritura del trader sobre ai_missions para misiones de autorreflexión —
 * sin XP ni progreso asociado, mismo patrón que acknowledgeBriefing. Ninguna
 * misión determinista actual marca requires_reflection=true; queda para un
 * futuro tipo de misión que sí lo requiera.
 */
export async function submitMissionReflection(userId: string, missionId: string, answer: string): Promise<void> {
  const { error } = await supabase
    .from('ai_missions')
    .update({ reflection_answer: answer, reflection_answered_at: new Date().toISOString() })
    .eq('id', missionId)
    .eq('user_id', userId);
  if (error) throw error;
}

/** Últimas respuestas de reflexión del trader — memoria conductual que Omega recibe en el prompt (ver formatMissionReflectionsBlock). */
export async function getRecentMissionReflections(
  userId: string,
): Promise<{ title: string; answer: string; answeredAt: string }[]> {
  const { data, error } = await supabase
    .from('ai_missions')
    .select('title, reflection_answer, reflection_answered_at')
    .eq('user_id', userId)
    .not('reflection_answer', 'is', null)
    .order('reflection_answered_at', { ascending: false })
    .limit(10);

  if (error) throw error;
  return (data ?? []).map((row) => ({
    title: row.title,
    answer: row.reflection_answer as string,
    answeredAt: row.reflection_answered_at as string,
  }));
}

export type DeterministicMissionPlan = {
  /** Misiones activas cuya regla se cumplió hoy: seal_journal_final las cobra con complete_ai_mission. */
  toComplete: string[];
  /** Reglas rotas hoy sin misión activa: seal_journal_final las asigna. */
  toAssign: { title: string; reward_xp: number }[];
};

/**
 * Decide qué misiones deterministas cobrar y cuáles asignar según las reglas
 * rotas/cumplidas de HOY (ver computeDisciplineScore). Solo lee: las
 * escrituras van en seal_journal_final, en la misma transacción que el resto
 * del sello. Reemplaza al par de tools de IA assign_ai_mission/update_mission_progress.
 */
export async function planDeterministicMissions(
  userId: string,
  negativeIds: CheckId[],
): Promise<DeterministicMissionPlan> {
  const missions = await getAiMissions(userId);
  const active = missions.filter((mission) => !mission.completed && !mission.expired_at);

  const toComplete = active.filter((mission) => {
    if (mission.xp_awarded) return false;
    const matchedId = (Object.entries(CHECK_COPY) as [CheckId, (typeof CHECK_COPY)[CheckId]][]).find(
      ([, copy]) => copy.missionTask === mission.title,
    )?.[0];
    return matchedId !== undefined && !negativeIds.includes(matchedId);
  });

  const activeTitles = new Set(active.map((mission) => mission.title));
  const toAssign = negativeIds
    .filter((id) => !activeTitles.has(CHECK_COPY[id].missionTask))
    .map((id) => ({ title: CHECK_COPY[id].missionTask, reward_xp: CHECK_COPY[id].missionXp }));

  return { toComplete: toComplete.map((mission) => mission.id), toAssign };
}

/** Barrido de expiración de misiones sin completar hace más de 24hs — reemplaza al sweep que antes corría en la Edge Function. */
export async function expireStaleMissions(userId: string): Promise<void> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase
    .from('ai_missions')
    .update({ expired_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('completed', false)
    .is('expired_at', null)
    .lt('created_at', cutoff);
  if (error) throw error;
}
