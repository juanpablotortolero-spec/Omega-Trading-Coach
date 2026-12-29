// Historial y Estadísticas: operaciones por rango, noticias macro y datos del
// gráfico de disciplina.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import {
  DISCIPLINE_INPUT_COLUMNS,
  disciplineInputsByDate,
  type DisciplineDailyInput,
  type DisciplineInputRow,
} from '../disciplineInputRules';
import { fetchAllPages } from '../pagination';
import { supabase } from '../supabaseClient';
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
  const rows = await fetchAllPages<{ entry_date: string; had_macro_news: unknown }>((from, to) =>
    supabase
      .from('journal_entries')
      .select('entry_date, had_macro_news:custom_fields->had_macro_news')
      .eq('user_id', userId)
      .order('entry_date')
      .range(from, to),
  );

  const map: Record<string, boolean> = {};
  rows.forEach((row) => {
    if (typeof row.had_macro_news === 'boolean') {
      map[row.entry_date] = row.had_macro_news;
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

/** Lo único que el puntaje de disciplina lee de cada operación. */
export type DisciplineOperationRecord = Pick<OperationRecord, 'entry_date' | 'model' | 'session' | 'broke_plan'>;

/**
 * Todas las operaciones, pero solo con las columnas del puntaje de disciplina.
 * La usan las pantallas que no muestran las operaciones (Dashboard, Journal):
 * para P&L, dirección o símbolo, getAllOperations.
 */
export async function getDisciplineOperations(userId: string): Promise<DisciplineOperationRecord[]> {
  return fetchAllPages<DisciplineOperationRecord>((from, to) =>
    supabase
      .from('operations')
      .select('entry_date, model, session, broke_plan')
      .eq('user_id', userId)
      .order('entry_date', { ascending: true })
      // Mismo desempate que getAllOperations, por las páginas.
      .order('id', { ascending: true })
      .range(from, to)
      .overrideTypes<DisciplineOperationRecord[], { merge: false }>(),
  );
}

export type { DisciplineDailyInput };

// Bulk fetch for the Arete (discipline) index history — across all dates at
// once so Estadísticas/Dashboard can compute trends without N+1s. Trae solo las
// respuestas que puntúan (ver disciplineInputRules.ts); con `range`, solo esos días.
export async function getDisciplineInputsByDate(
  userId: string,
  range?: { start: string; end: string },
): Promise<Record<string, DisciplineDailyInput>> {
  // Por páginas: con más de 1.000 días de journal la consulta se cortaba.
  const rows = await fetchAllPages<DisciplineInputRow>((from, to) => {
    let query = supabase.from('journal_entries').select(DISCIPLINE_INPUT_COLUMNS).eq('user_id', userId);
    if (range) query = query.gte('entry_date', range.start).lte('entry_date', range.end);
    return query.order('entry_date').range(from, to).overrideTypes<DisciplineInputRow[], { merge: false }>();
  });
  return disciplineInputsByDate(rows);
}
