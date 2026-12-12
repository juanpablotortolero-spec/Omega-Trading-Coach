// Historial y Estadísticas: operaciones por rango, noticias macro y datos del
// gráfico de disciplina.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { fetchAllPages } from '../pagination';
import { supabase } from '../supabaseClient';
import { normalizeQuizState, type QuizState } from './journal';
import type { Direction, ExecutionWindow, OperationOutcome, OperationQuality } from './operations';

// ---------------------------------------------------------------------------
// Historial + Estadísticas — Fase 4
// ---------------------------------------------------------------------------

export type OperationRecord = {
  id: string;
  entry_date: string;
  symbol: string;
  direction: Direction;
  model: string | null;
  quality: OperationQuality | null;
  session: ExecutionWindow | null;
  pnl: number | null;
  outcome: OperationOutcome | null;
  broke_plan: boolean;
};

export async function getOperationsInRange(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<OperationRecord[]> {
  const { data, error } = await supabase
    .from('operations')
    .select('id, entry_date, symbol, direction, model, quality, session, pnl, outcome, broke_plan')
    .eq('user_id', userId)
    .gte('entry_date', startDate)
    .lte('entry_date', endDate)
    .order('entry_date', { ascending: true });

  if (error) throw error;
  return (data ?? []) as OperationRecord[];
}

export async function getMacroNewsFlagsByDate(userId: string): Promise<Record<string, boolean>> {
  // Por páginas: con más de 1.000 días de journal la consulta se cortaba.
  const rows = await fetchAllPages<{ entry_date: string; custom_fields: unknown }>((from, to) =>
    supabase
      .from('journal_entries')
      .select('entry_date, custom_fields')
      .eq('user_id', userId)
      .order('entry_date')
      .range(from, to),
  );

  const map: Record<string, boolean> = {};
  rows.forEach((row) => {
    const flag = (row.custom_fields as { had_macro_news?: unknown } | null)?.had_macro_news;
    if (typeof flag === 'boolean') {
      map[row.entry_date] = flag;
    }
  });
  return map;
}

/** Todas las operaciones del usuario, de la más vieja a la más nueva, por páginas (antes `limit(2000)`, que el servidor cortaba en 1.000). */
export async function getAllOperations(userId: string): Promise<OperationRecord[]> {
  return fetchAllPages<OperationRecord>((from, to) =>
    supabase
      .from('operations')
      .select('id, entry_date, symbol, direction, model, quality, session, pnl, outcome, broke_plan')
      .eq('user_id', userId)
      .order('entry_date', { ascending: true })
      // Desempate estable entre operaciones del mismo día: sin esto una fila
      // podría repetirse o saltarse entre páginas.
      .order('id', { ascending: true })
      .range(from, to)
      // direction, quality, session y outcome son text en la base; la app
      // solo escribe los valores de sus tipos.
      .overrideTypes<OperationRecord[], { merge: false }>(),
  );
}

export type DisciplineDailyInput = {
  directriz: string | null;
  quiz: QuizState;
  psychologyEmotions: string[];
};

// Bulk fetch for the Arete (discipline) index history — reuses the same
// journal_entries columns already fetched per-day elsewhere, just across all
// dates at once so Estadísticas/Dashboard can compute trends without N+1s.
export async function getDisciplineInputsByDate(userId: string): Promise<Record<string, DisciplineDailyInput>> {
  // Por páginas: con más de 1.000 días de journal la consulta se cortaba.
  const rows = await fetchAllPages<{ entry_date: string; directriz: string | null; custom_fields: unknown }>(
    (from, to) =>
      supabase
        .from('journal_entries')
        .select('entry_date, directriz, custom_fields')
        .eq('user_id', userId)
        .order('entry_date')
        .range(from, to),
  );

  const map: Record<string, DisciplineDailyInput> = {};
  rows.forEach((row) => {
    const customFields = row.custom_fields as
      | { quiz?: unknown; psychology_emotions?: unknown }
      | null;
    map[row.entry_date] = {
      directriz: row.directriz,
      quiz: normalizeQuizState(customFields?.quiz),
      psychologyEmotions: Array.isArray(customFields?.psychology_emotions)
        ? (customFields.psychology_emotions as string[])
        : [],
    };
  });
  return map;
}
