/**
 * Misiones semanales cumplidas que todavía no están guardadas.
 *
 * Por qué: el Dashboard mandaba a guardar las cumplidas en CADA apertura,
 * aunque ya estuvieran, y esperaba esa escritura antes de pedir el total de
 * Virtus. Solo hace falta escribir cuando hay algo nuevo.
 */
export function pendingWeeklyMissions<S, M extends { key: string; isDone: (status: S) => boolean }>(
  definitions: readonly M[],
  status: S,
  completedKeys: ReadonlySet<string>,
): M[] {
  return definitions.filter((mission) => mission.isDone(status) && !completedKeys.has(mission.key));
}
