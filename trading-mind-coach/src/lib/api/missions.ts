// Misiones: diarias base, de Operador/Psicológicas, semanales (con kill switch)
// y deterministas (tabla ai_missions, nombre heredado).
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { getWeekBounds, summarizeOperationsByDate } from '../calendar';
import type { CheckId } from '../disciplineScore';
import { CHECK_COPY } from '../missionCatalog';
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
 * Registra en core_mission_completions cada misión diaria cumplida ese día —
 * se llama al sellar (junto a replaceVirtusEvents). `ignoreDuplicates` evita
 * duplicar el conteo si el mismo día se vuelve a sellar tras una edición.
 */
export async function logCoreMissionCompletions(
  userId: string,
  entryDate: string,
  status: TodayStatus,
): Promise<void> {
  const completedKeys = coreDailyMissionDefinitions
    .filter((mission) => mission.isDone(status))
    .map((mission) => mission.key);
  if (completedKeys.length === 0) return;

  const rows = completedKeys.map((key) => ({ user_id: userId, mission_key: key, entry_date: entryDate }));
  const { error } = await supabase
    .from('core_mission_completions')
    .upsert(rows, { onConflict: 'user_id,mission_key,entry_date', ignoreDuplicates: true });
  if (error) throw error;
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
 * negativas / disciplina — las 5 son "una vez por día" como las 4 misiones
 * diarias originales, así que reutilizan el mismo upsert+ignoreDuplicates.
 */
export async function logOperatorAndPsychMissionCompletions(
  userId: string,
  input: { entryDate: string; entry: JournalEntryFull; ataraxiaScore: number | null },
): Promise<void> {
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

  if (keys.length === 0) return;

  const rows = keys.map((key) => ({ user_id: userId, mission_key: key, entry_date: input.entryDate }));
  const { error } = await supabase
    .from('core_mission_completions')
    .upsert(rows, { onConflict: 'user_id,mission_key,entry_date', ignoreDuplicates: true });
  if (error) throw error;
}

/**
 * Medallas de setup — a diferencia de las de arriba, un setup puede
 * ejecutarse VARIAS veces el mismo día, así que en vez de upsert-e-ignorar
 * se REEMPLAZA por completo el conteo del día (borra + inserta), igual que
 * `saveJournalOperations`/`replaceVirtusEvents`. Esto evita depender del id de
 * cada operación (que cambia en cada re-sello, ver `saveJournalOperations`) y
 * hace que editar el día corrija el conteo en vez de duplicarlo o perderlo.
 * "Válido" = se ejecutó de verdad (`quality` no nulo ni "No ejecuté") y no
 * rompió el plan — nunca mira el P&L.
 */
export async function replaceSetupMissionCompletions(
  userId: string,
  entryDate: string,
  operations: OperationItem[],
  setups: SetupItem[],
): Promise<void> {
  const { error: deleteError } = await supabase
    .from('core_mission_completions')
    .delete()
    .eq('user_id', userId)
    .eq('entry_date', entryDate)
    .like('mission_key', `${SETUP_MISSION_KEY_PREFIX}%`);
  if (deleteError) throw deleteError;

  const rows = operations
    .filter((op) => op.quality !== null && op.quality !== 'No ejecuté' && !op.brokePlan && op.model)
    .map((op) => setups.find((setup) => setup.name === op.model))
    .filter((setup): setup is SetupItem => Boolean(setup))
    .map((setup) => ({ user_id: userId, mission_key: `${SETUP_MISSION_KEY_PREFIX}${setup.id}`, entry_date: entryDate }));

  if (rows.length === 0) return;

  const { error: insertError } = await supabase.from('core_mission_completions').insert(rows);
  if (insertError) throw insertError;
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

export async function awardWeeklyMissions(
  userId: string,
  weekStart: string,
  status: WeeklyMissionsStatus,
): Promise<void> {
  const earned = weeklyMissionDefinitions.filter((mission) => mission.isDone(status));
  if (earned.length === 0) return;

  const rows = earned.map((mission) => ({
    user_id: userId,
    week_start: weekStart,
    mission_key: mission.key,
    points: mission.points,
  }));

  const { error } = await supabase
    .from('weekly_missions')
    .upsert(rows, { onConflict: 'user_id,week_start,mission_key', ignoreDuplicates: true });

  if (error) throw error;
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
// Misiones deterministas — asignadas y completadas por reconcileDeterministicMissions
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
 * Trae TODAS las misiones (activas, completadas, expiradas) — el llamador
 * decide qué mostrar. Se filtra por `!expired_at` del lado del cliente para
 * el "Centro de Misiones Activas" — cubre el caso en que expireStaleMissions
 * todavía no corrió el barrido de expiración de las últimas 24h.
 */
export async function getAiMissions(userId: string): Promise<AiMission[]> {
  const { data, error } = await supabase
    .from('ai_missions')
    .select(
      'id, title, description, reward_xp, completed, progress_pct, frequency, created_at, requires_reflection, reflection_answer, reflection_answered_at, expired_at, xp_awarded',
    )
    .eq('user_id', userId)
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

/**
 * Reconcilia las misiones deterministas contra las reglas rotas/cumplidas de
 * HOY (ver computeDisciplineScore) — reemplaza al par de tools de IA
 * assign_ai_mission/update_mission_progress: (1) cualquier misión activa
 * cuyo título coincide con la regla de una CheckId que hoy SÍ se cumplió se
 * marca completada y acredita su XP como un evento MISSION_COMPLETED en
 * virtus_events; (2) cualquier regla rota hoy sin misión activa ya asignada
 * para ella recibe una nueva. Se llama una sola vez, al sellar el journal.
 */
export async function reconcileDeterministicMissions(
  userId: string,
  journalEntryId: string,
  negativeIds: CheckId[],
): Promise<void> {
  const missions = await getAiMissions(userId);
  const active = missions.filter((mission) => !mission.completed && !mission.expired_at);

  const toComplete = active.filter((mission) => {
    if (mission.xp_awarded) return false;
    const matchedId = (Object.entries(CHECK_COPY) as [CheckId, (typeof CHECK_COPY)[CheckId]][]).find(
      ([, copy]) => copy.missionTask === mission.title,
    )?.[0];
    return matchedId !== undefined && !negativeIds.includes(matchedId);
  });

  // La RPC marca la misión y acredita su XP en un solo paso, una sola vez y
  // con la XP limitada en la base: el navegador ya no puede hacerlo directo.
  for (const mission of toComplete) {
    const { error } = await supabase.rpc('complete_ai_mission', {
      p_mission_id: mission.id,
      p_journal_entry_id: journalEntryId,
    });
    if (error) throw error;
  }

  const activeTitles = new Set(active.map((mission) => mission.title));
  const toAssign = negativeIds.filter((id) => !activeTitles.has(CHECK_COPY[id].missionTask));

  if (toAssign.length > 0) {
    const rows = toAssign.map((id) => ({
      user_id: userId,
      title: CHECK_COPY[id].missionTask,
      description: CHECK_COPY[id].missionTask,
      reward_xp: CHECK_COPY[id].missionXp,
      frequency: 'unica' as const,
    }));
    const { error } = await supabase.from('ai_missions').insert(rows);
    if (error) throw error;
  }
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
