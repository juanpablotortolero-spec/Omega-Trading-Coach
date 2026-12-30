// Inicio (Dashboard): estado del día, racha y vista previa de estadísticas.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { localIsoDate, statsRangeStart, type StatsRange } from '../calendar';
import { fetchAllPages } from '../pagination';
import { supabase } from '../supabaseClient';
import { normalizeQuizState, postMarketQuizQuestions } from './journal';

// ---------------------------------------------------------------------------
// Inicio — Fase 3
// ---------------------------------------------------------------------------

export type TodayStatus = {
  hasEntry: boolean;
  emotionalStateSet: boolean;
  operationsCount: number;
  directrizSet: boolean;
  quizCompleted: boolean;
};

export async function getTodayStatus(userId: string, date: string): Promise<TodayStatus> {
  // Solo lo que hace falta para el estado del día, y a la vez: antes se leía el
  // journal completo, después sus operaciones, y se firmaban las capturas de todo.
  const [{ data: entry, error: entryError }, { data: ops, error: opsError }] = await Promise.all([
    supabase
      .from('journal_entries')
      .select('emotional_state, directriz, custom_fields')
      .eq('user_id', userId)
      .eq('entry_date', date)
      .maybeSingle(),
    supabase.from('operations').select('id').eq('user_id', userId).eq('entry_date', date),
  ]);
  if (entryError) throw entryError;
  if (opsError) throw opsError;

  if (!entry) {
    return {
      hasEntry: false,
      emotionalStateSet: false,
      operationsCount: 0,
      directrizSet: false,
      quizCompleted: false,
    };
  }

  const quiz = normalizeQuizState((entry.custom_fields as { quiz?: unknown } | null)?.quiz);
  return {
    hasEntry: true,
    emotionalStateSet: entry.emotional_state !== null,
    operationsCount: (ops ?? []).length,
    directrizSet: Boolean(entry.directriz && entry.directriz.trim().length > 0),
    quizCompleted: postMarketQuizQuestions.every((question) => quiz[question.key]?.answer !== null),
  };
}

/**
 * Counts consecutive days with a journal entry, walking backward from
 * referenceDate until the first missing day.
 */
/**
 * Counts consecutive TRADING days with a journal entry, walking backward from
 * referenceDate. Weekends (Sat/Sun) with no entry don't break the streak —
 * there's nothing to trade — unless tradesCrypto is true, since crypto markets
 * run 24/7 and every day counts.
 */
export async function getStreak(
  userId: string,
  referenceDate: string,
  tradesCrypto: boolean,
  maxLookback = 120,
): Promise<number> {
  const since = new Date(`${referenceDate}T00:00:00`);
  since.setDate(since.getDate() - maxLookback);

  const { data, error } = await supabase
    .from('journal_entries')
    .select('entry_date')
    .eq('user_id', userId)
    .gte('entry_date', localIsoDate(since))
    .lte('entry_date', referenceDate);

  if (error) throw error;

  const dates = new Set((data ?? []).map((row) => row.entry_date));
  let streak = 0;
  const cursor = new Date(`${referenceDate}T00:00:00`);

  for (let i = 0; i < maxLookback; i += 1) {
    const key = localIsoDate(cursor);
    const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;

    if (dates.has(key)) {
      streak += 1;
    } else if (tradesCrypto || !isWeekend) {
      break;
    }

    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

// Vive en calendar.ts (lógica pura con test); se reexporta para no cambiar los imports existentes.
export type { StatsRange } from '../calendar';

export type StatsPreview = {
  operationsCount: number;
  winRatePct: number | null;
  pnl: number;
};

export async function getStatsPreview(userId: string, range: StatsRange = 'week'): Promise<StatsPreview> {
  // El rango se filtra en la base (antes se bajaban todas las operaciones y se
  // filtraban aquí) y se pide por páginas para no cortarse en 1.000 filas.
  const sinceIso = statsRangeStart(range, new Date());
  const scoped = await fetchAllPages<{ pnl: number | null; entry_date: string }>((from, to) => {
    let query = supabase.from('operations').select('pnl, entry_date').eq('user_id', userId);
    // 'day' es solo hoy: con gte entrarían también journals con fecha futura.
    if (sinceIso) query = range === 'day' ? query.eq('entry_date', sinceIso) : query.gte('entry_date', sinceIso);
    return query.order('id').range(from, to);
  });
  const scored = scoped.filter((row) => row.pnl !== null);
  const wins = scored.filter((row) => (row.pnl as number) > 0).length;
  const winRatePct = scored.length === 0 ? null : Math.round((wins / scored.length) * 100);
  const pnl = scored.reduce((sum, row) => sum + (row.pnl as number), 0);

  return { operationsCount: scoped.length, winRatePct, pnl };
}
