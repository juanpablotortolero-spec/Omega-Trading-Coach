/**
 * Reglas puras para reducir consultas en Social y Ágoras (auditoría R2 y R4).
 * Sin Supabase: se prueban con node --test.
 */

export type MessageLike = { id: string; createdAt: string };

/**
 * Junta los mensajes que ya se muestran con los que llegaron en la última
 * consulta. Se pide desde la fecha del último mensaje inclusive (`gte`) para
 * no perder dos mensajes con la misma marca de tiempo, así que pueden venir
 * repetidos: se quedan una sola vez, ordenados por fecha y luego por id.
 */
export function mergeMessages<T extends MessageLike>(current: readonly T[], incoming: readonly T[]): T[] {
  if (incoming.length === 0) return current as T[];
  const byId = new Map<string, T>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  // Se compara la hora real (Date.parse), no el texto: Postgres recorta los
  // ceros de las fracciones y "10:00:00+00" quedaría después de "10:00:00.5+00".
  return [...byId.values()].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/**
 * Margen hacia atrás al pedir mensajes nuevos. created_at es la hora en que
 * EMPIEZA la transacción, no en la que se confirma: un mensaje que tardó en
 * confirmarse puede tener una hora anterior al último que ya se ve. Pedir con
 * margen lo recupera; los repetidos se descartan en mergeMessages.
 */
export const MESSAGE_FETCH_MARGIN_MS = 60 * 1000;

/**
 * Desde qué fecha pedir mensajes nuevos: la del más nuevo menos el margen, o
 * null (traer todo) si todavía no hay mensajes.
 */
export function messagesSince(
  messages: readonly MessageLike[],
  marginMs: number = MESSAGE_FETCH_MARGIN_MS,
): string | null {
  let latestMs: number | null = null;
  for (const message of messages) {
    const ms = Date.parse(message.createdAt);
    if (!Number.isNaN(ms) && (latestMs === null || ms > latestMs)) latestMs = ms;
  }
  return latestMs === null ? null : new Date(latestMs - marginMs).toISOString();
}

/** Ids que todavía no tienen nombre conocido, sin repetir. */
export function unknownIds(ids: readonly string[], known: ReadonlyMap<string, string>): string[] {
  return [...new Set(ids)].filter((id) => !known.has(id));
}

export type MedalCandidate = { key: string; tierIndex: number };

/** Clave única de una medalla ya otorgada, igual que el unique de medal_unlocks. */
export function medalUnlockKey(missionKey: string, tierIndex: number): string {
  return `${missionKey}#${tierIndex}`;
}

/**
 * Deja solo las medallas que todavía no están en medal_unlocks. Así, al
 * sellar, se escribe únicamente lo nuevo en vez de un upsert por cada medalla
 * posible (la mayoría ya otorgadas).
 */
export function pendingMedalCandidates<T extends MedalCandidate>(
  candidates: readonly T[],
  unlocked: ReadonlySet<string>,
): T[] {
  return candidates.filter((candidate) => !unlocked.has(medalUnlockKey(candidate.key, candidate.tierIndex)));
}
