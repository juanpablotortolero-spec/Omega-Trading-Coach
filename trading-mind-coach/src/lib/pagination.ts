/**
 * La API de Supabase (PostgREST) devuelve como máximo `max_rows` filas por
 * pedido, 1.000 por defecto, y corta sin avisar. Para sumar o listar TODAS las
 * filas de un usuario (eventos de Virtus, operaciones, journals) hay que pedir
 * por páginas con `.range(desde, hasta)` hasta que una página venga incompleta
 * (hallazgo R1 de la auditoría).
 *
 * El tamaño de página tiene que ser igual a `max_rows` (Supabase → Settings →
 * API → Max rows; `supabase/config.toml` lo deja en 1.000). Si fuera mayor, el
 * servidor devolvería menos filas que las pedidas y el bucle pararía antes.
 */
export const SUPABASE_MAX_ROWS = 1000;

/** Lo que devuelve una consulta de supabase-js (`{ data, error }`). */
export type PageResult<T> = { data: T[] | null; error: unknown };

/**
 * Pide todas las páginas de una consulta y las junta en orden. `fetchPage`
 * recibe el rango inclusivo (como `.range()` de supabase-js) y debe tener un
 * orden estable (por ejemplo `.order('id')`); si no, una fila podría repetirse
 * o saltarse entre páginas.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = SUPABASE_MAX_ROWS,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Suma una columna numérica de varias filas (las filas sin valor cuentan 0). */
export function sumColumn<T>(rows: T[], pick: (row: T) => number | null | undefined): number {
  return rows.reduce((sum, row) => sum + (pick(row) ?? 0), 0);
}
