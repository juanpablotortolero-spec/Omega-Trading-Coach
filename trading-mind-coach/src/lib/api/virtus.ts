// Puntos Virtus: total y deltas del usuario, motor que calcula los eventos de una
// sesión (computeVirtusEventsV2), pico histórico y motivos de los puntos de hoy.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { supabase } from '../supabaseClient';
import { currentStage, parseVirtusTotal, rankPenaltyMultiplier } from '../virtus';
import { getJournalEntryByDate, type JournalEntryFull, postMarketQuizQuestions } from './journal';
import type { OperationItem } from './operations';

/**
 * Total de Virtus del usuario con sesión: virtus_events + weekly_missions +
 * medal_unlocks, sumado en Postgres (get_my_virtus_total, en
 * supabase/sql/2026-12-11-rango-virtus-unico.sql). Es la misma suma que usan
 * get_friend_virtus_stage y get_agora_member_virtus_stage, así que amigos y
 * miembros de Ágoras ven el mismo rango que el usuario (auditoría N5). Antes
 * se bajaban todas las filas de las tres tablas y se sumaban aquí.
 */
export async function getVirtusTotal(): Promise<number> {
  const { data, error } = await supabase.rpc('get_my_virtus_total');
  if (error) throw error;
  return parseVirtusTotal(data);
}

export async function getVirtusDelta(userId: string, sinceDays = 7): Promise<number> {
  const since = new Date();
  since.setDate(since.getDate() - sinceDays);

  const [{ data: events, error: eventsError }, { data: weekly, error: weeklyError }] = await Promise.all([
    supabase.from('virtus_events').select('points').eq('user_id', userId).gte('created_at', since.toISOString()),
    supabase
      .from('weekly_missions')
      .select('points')
      .eq('user_id', userId)
      .gte('created_at', since.toISOString()),
  ]);

  if (eventsError) throw eventsError;
  if (weeklyError) throw weeklyError;

  const eventsSum = (events ?? []).reduce((sum, row) => sum + row.points, 0);
  const weeklySum = (weekly ?? []).reduce((sum, row) => sum + row.points, 0);
  return eventsSum + weeklySum;
}

/** Sum of Virtus points earned/lost from today's own journal entry — i.e. today's session actions. */
export async function getTodaySessionVirtusDelta(userId: string, entryDate: string): Promise<number> {
  const { data: entryRow, error: entryError } = await supabase
    .from('journal_entries')
    .select('id')
    .eq('user_id', userId)
    .eq('entry_date', entryDate)
    .maybeSingle();

  if (entryError) throw entryError;
  if (!entryRow) return 0;

  const { data, error } = await supabase
    .from('virtus_events')
    .select('points')
    .eq('journal_entry_id', entryRow.id);

  if (error) throw error;
  return (data ?? []).reduce((sum, row) => sum + row.points, 0);
}

export type VirtusEventInput = { label: string; points: number };

/**
 * Reemplaza los eventos Virtus del sellado de un día (volver a sellar
 * recalcula en vez de acumular). Va por la RPC `replace_virtus_events`
 * porque el navegador ya no puede escribir en `virtus_events`: la base valida
 * cada etiqueta y su valor contra el catálogo y contra el journal guardado
 * (supabase/sql/2026-12-08-validar-puntos-virtus.sql). Los MISSION_COMPLETED
 * del día se conservan.
 */
export async function replaceVirtusEvents(journalEntryId: string, events: VirtusEventInput[]): Promise<void> {
  const { error } = await supabase.rpc('replace_virtus_events', {
    p_journal_entry_id: journalEntryId,
    p_events: events.map((event) => ({ label: event.label, points: event.points })),
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Virtus engine v2 — derived from real journal/operations fields
// Point values per .claude/CLAUDE_INSTRUCTIONS.md — Sistema de Gamificación,
// plus two "misiones diarias" reinterpreted as Virtus points.
// ---------------------------------------------------------------------------

// Duplicado deliberadamente en vez de importar desde disciplineScore.ts —
// ese módulo importa tipos de este archivo, e importar el valor de vuelta
// crearía un ciclo de módulos. Debe mantenerse igual a `constructiveEmotions`.
const constructiveEmotionsSet = new Set(['Calma', 'Disciplina', 'Seguridad', 'Paciencia']);

/** true solo si hay al menos una emoción marcada y todas son constructivas — mismo criterio que CONSTRUCTIVE_EMOTIONAL_STATE de abajo, expuesto para la misión "No tuve emociones negativas". */
export function hasOnlyConstructiveEmotions(emotions: string[]): boolean {
  return emotions.length > 0 && emotions.every((emotion) => constructiveEmotionsSet.has(emotion));
}

// Contexto de sinergia Ataraxia × Virtus — ver computeVirtusEventsV2.
export type VirtusSynergyContext = {
  /** Ataraxia (0-100) de la sesión que se está guardando; null si no hay datos suficientes. */
  areteScoreToday: number | null;
  /** true si hoy es la 3ª sesión consecutiva (incluyendo hoy) con Ataraxia ≥75%. */
  areteFlowStreakActive: boolean;
  /** Total de puntos Virtus acumulados ANTES de esta sesión — define el rango vigente. */
  virtusTotalBeforeToday: number;
};

export function computeVirtusEventsV2(
  entry: JournalEntryFull,
  operations: OperationItem[],
  synergy: VirtusSynergyContext,
): VirtusEventInput[] {
  const events: VirtusEventInput[] = [];

  // Adherencia al plan: se lee del checkbox real "No respeté mi plan en
  // esta operación" de cada operación — el campo viejo `followed_scenario`
  // ya no tiene ningún control en la interfaz, así que dejó de usarse aquí.
  if (operations.length > 0) {
    const anyOperationBrokePlan = operations.some((op) => op.brokePlan);
    if (anyOperationBrokePlan) {
      events.push({ label: 'BROKE_PLAN', points: -50 });
    } else {
      events.push({ label: 'PLAN_ADHERENCE', points: 50 });
    }
  }

  // Cada regla verificable tiene el mismo peso en ambas direcciones: lo que
  // se gana por cumplirla es exactamente lo que se pierde por incumplirla.
  // Manejo de riesgo: se lee de la respuesta real del Quiz Post-Mercado —
  // el campo viejo `custom_fields.risk_within_plan` ya no tiene control en
  // la interfaz, así que dejó de usarse aquí.
  if (entry.custom_fields.quiz.risk_respected?.answer === 'Sí') {
    events.push({ label: 'RISK_MANAGED', points: 40 });
  } else if (entry.custom_fields.quiz.risk_respected?.answer === 'No') {
    events.push({ label: 'RISK_NOT_RESPECTED', points: -40 });
  }

  // Control emocional: reemplaza la vieja "NO_EMOTIONAL_EXIT", ahora leída
  // de las emociones predominantes que el trader realmente marca en el
  // Quiz Post-Mercado en vez de un campo sin control en pantalla.
  if (entry.custom_fields.psychology_emotions.length > 0) {
    const constructiveCount = entry.custom_fields.psychology_emotions.filter((emotion) =>
      constructiveEmotionsSet.has(emotion),
    ).length;
    const destructiveCount = entry.custom_fields.psychology_emotions.length - constructiveCount;
    if (constructiveCount >= destructiveCount) {
      events.push({ label: 'CONSTRUCTIVE_EMOTIONAL_STATE', points: 20 });
    } else {
      events.push({ label: 'DESTRUCTIVE_EMOTIONAL_STATE', points: -20 });
    }
  }

  const anyOptimalWindow = operations.some((op) => op.session && op.session !== 'outside_window');
  const anyOutsideWindow = operations.some((op) => op.session === 'outside_window');
  if (anyOptimalWindow) {
    events.push({ label: 'OPTIMAL_TIME_DELIVERY', points: 30 });
  }
  if (anyOutsideWindow) {
    events.push({ label: 'OUTSIDE_TIME_WINDOW', points: -30 });
  }

  if (entry.custom_fields.quiz.bias_correct?.answer === 'Sí') {
    events.push({ label: 'CORRECT_BIAS', points: 15 });
  } else if (entry.custom_fields.quiz.bias_correct?.answer === 'No') {
    events.push({ label: 'WRONG_BIAS', points: -15 });
  }

  if (entry.custom_fields.quiz.setup_params?.answer === 'Sí') {
    events.push({ label: 'VALID_SETUP_EXECUTED', points: 25 });
  } else if (entry.custom_fields.quiz.setup_params?.answer === 'No') {
    events.push({ label: 'INVALID_SETUP_EXECUTED', points: -25 });
  }

  if (entry.custom_fields.quiz.narrative_respected?.answer === 'Sí') {
    events.push({ label: 'NARRATIVE_RESPECTED', points: 20 });
  } else if (entry.custom_fields.quiz.narrative_respected?.answer === 'No') {
    events.push({ label: 'NARRATIVE_NOT_RESPECTED', points: -20 });
  }

  if (entry.emotional_state) {
    events.push({ label: 'MISSION_EMOTIONAL_STATE', points: 5 });
  }
  if (operations.length > 0) {
    events.push({ label: 'MISSION_JOURNAL_COMPLETED', points: 10 });
  }
  if (entry.directriz && entry.directriz.trim().length > 0) {
    events.push({ label: 'MISSION_DIRECTRIZ_DEFINED', points: 5 });
  }
  if (postMarketQuizQuestions.every((question) => entry.custom_fields.quiz[question.key]?.answer !== null)) {
    events.push({ label: 'MISSION_QUIZ_COMPLETED', points: 15 });
  }

  // --- Sinergia Ataraxia × Virtus ------------------------------------------
  // Buff de Flujo: racha de 3 sesiones en Zona Zafiro → +20% a todo lo positivo.
  // Nerf por Tilt: Ataraxia de hoy en Zona Roja (≤35%) → ×1.5 a las penalizaciones.
  // Carga del Rango: entre más alto el rango vigente, más pesan los errores.
  const rankMultiplier = rankPenaltyMultiplier(currentStage(synergy.virtusTotalBeforeToday).level);
  const tiltActive = synergy.areteScoreToday !== null && synergy.areteScoreToday <= 35;
  const positiveMultiplier = synergy.areteFlowStreakActive ? 1.2 : 1;
  const negativeMultiplier = rankMultiplier * (tiltActive ? 1.5 : 1);

  return events.map((event) =>
    event.points > 0
      ? { ...event, points: Math.round(event.points * positiveMultiplier) }
      : { ...event, points: Math.round(event.points * negativeMultiplier) },
  );
}

/**
 * Returns the highest Virtus total this user has ever reached, ratcheting the
 * stored peak upward if currentTotal is a new high. Lets the XP bar show a
 * benchmark of your best-ever position even after a penalty drops you below it.
 */
export async function getVirtusPeak(userId: string, currentTotal: number): Promise<number> {
  const { data, error } = await supabase
    .from('profiles')
    .select('peak_virtus_total')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  const storedPeak = data?.peak_virtus_total ?? 0;
  if (currentTotal <= storedPeak) return storedPeak;

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ peak_virtus_total: currentTotal })
    .eq('id', userId);

  if (updateError) throw updateError;
  return currentTotal;
}

export type VirtusEventReason = { reason: string; points: number };

/**
 * Traduce las `label` internas (en inglés, tipo enum) que computeVirtusEventsV2
 * graba en `virtus_events` — nunca estaban pensadas para mostrarse tal cual al
 * trader, solo como clave estable para agregaciones. El fallback a la label
 * cruda es deliberado: si aparece una key nueva sin traducir todavía, se ve
 * rara en vez de desaparecer en silencio (evidencia de que falta agregarla acá).
 */
const VIRTUS_EVENT_LABELS: Record<string, string> = {
  BROKE_PLAN: 'Rompiste tu plan en al menos una operación',
  PLAN_ADHERENCE: 'Respetaste tu plan en todas las operaciones',
  RISK_MANAGED: 'Respetaste tu manejo de riesgo',
  RISK_NOT_RESPECTED: 'No respetaste tu manejo de riesgo',
  CONSTRUCTIVE_EMOTIONAL_STATE: 'Emociones predominantes constructivas',
  DESTRUCTIVE_EMOTIONAL_STATE: 'Emociones predominantes destructivas',
  OPTIMAL_TIME_DELIVERY: 'Operaste dentro de tu ventana horaria',
  OUTSIDE_TIME_WINDOW: 'Operaste fuera de tu ventana horaria',
  CORRECT_BIAS: 'Tu bias del día fue correcto',
  WRONG_BIAS: 'Tu bias del día no fue correcto',
  VALID_SETUP_EXECUTED: 'El setup ejecutado cumplió los parámetros',
  INVALID_SETUP_EXECUTED: 'El setup ejecutado no cumplió los parámetros',
  NARRATIVE_RESPECTED: 'Respetaste tu narrativa pre-sesión',
  NARRATIVE_NOT_RESPECTED: 'No respetaste tu narrativa pre-sesión',
  MISSION_EMOTIONAL_STATE: 'Registraste tu estado emocional',
  MISSION_JOURNAL_COMPLETED: 'Completaste el journal con al menos una operación',
  MISSION_DIRECTRIZ_DEFINED: 'Definiste tu directriz operativa',
  MISSION_QUIZ_COMPLETED: 'Completaste el Quiz Post-Mercado',
  MISSION_COMPLETED: 'Misión completada',
};

/**
 * Eventos reales de Virtus de HOY, separados por signo — "Qué sumó" / "Qué
 * restó" del Tab Estado. `detail` (solo en filas MISSION_COMPLETED) nombra
 * la misión puntual en vez de la etiqueta genérica.
 */
export async function getTodayVirtusEventReasons(
  userId: string,
  date: string,
): Promise<{ positive: VirtusEventReason[]; negative: VirtusEventReason[] }> {
  const entry = await getJournalEntryByDate(userId, date);

  const { data, error } = entry?.id
    ? await supabase.from('virtus_events').select('label, points, detail').eq('journal_entry_id', entry.id)
    : { data: [], error: null };

  if (error) throw error;

  const all: VirtusEventReason[] = (data ?? []).map((row) => ({
    reason: (row.detail as string | null) ?? VIRTUS_EVENT_LABELS[row.label as string] ?? (row.label as string),
    points: row.points as number,
  }));

  return {
    positive: all.filter((event) => event.points > 0),
    negative: all.filter((event) => event.points < 0),
  };
}
