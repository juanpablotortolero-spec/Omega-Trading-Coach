/**
 * Orden del sello final del journal (Fase 3).
 *
 * Por qué: la marca `sealed_at` congela el día para siempre. Si se guardaba
 * primero y después fallaba algún paso (Virtus, misiones, quiz) o el usuario
 * recargaba, el día quedaba sellado sin sus puntos y la pantalla ya no dejaba
 * reintentar (contraejemplo de TLA-ts, #75). Por eso la marca va al final:
 * si algo falla antes, el día sigue abierto y el botón «Sellar» vuelve a servir.
 * Ojo al reintentar: Virtus y las misiones de setup se reemplazan, pero los
 * registros de misiones base y las misiones deterministas no se borran (#75).
 */
export type FinalSealSteps = {
  /** Guarda la entrada; con `sealed` incluye la marca `sealed_at`. Devuelve el id de la entrada. */
  saveEntry: (sealed: boolean) => Promise<string>;
  /** Operaciones, puntos Virtus, misiones y espejo del quiz de esa entrada. */
  persistSession: (entryId: string) => Promise<void>;
};

export async function runFinalSeal(steps: FinalSealSteps): Promise<string> {
  const entryId = await steps.saveEntry(false);
  await steps.persistSession(entryId);
  await steps.saveEntry(true);
  return entryId;
}
