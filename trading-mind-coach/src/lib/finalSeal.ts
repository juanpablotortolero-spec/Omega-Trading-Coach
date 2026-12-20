import type { CheckId } from './disciplineScore';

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

/**
 * Marca de sello pendiente (decisión de Ricardo, 20/12/2026, #75).
 *
 * Por qué: con `sealed_at` al final, un intento que falla deja guardados parte
 * de los puntos y misiones. Si el usuario cambiara el quiz antes de reintentar,
 * quedarían registros del intento viejo, y tras recargar el total Virtus «de
 * antes de hoy» incluiría los puntos de hoy (puede cambiar el multiplicador de
 * rango). El primer guardado escribe `seal_started_at` en la base: desde ahí la
 * Fase 3 queda bloqueada y el reintento usa exactamente lo mismo.
 */
type SealMarks = { seal_started_at: string | null; sealed_at: string | null };

export function isFinalSealPending(marks: SealMarks): boolean {
  return Boolean(marks.seal_started_at) && !marks.sealed_at;
}

export function isPhase3Locked(marks: SealMarks, submitting: boolean): boolean {
  return Boolean(marks.sealed_at) || submitting || isFinalSealPending(marks);
}

/**
 * Foto de lo que decide los puntos del sello, tomada en el primer intento y
 * guardada con la marca (`custom_fields.seal_snapshot`). Por qué: entre un
 * intento fallido y el reintento pueden cambiar cosas fuera de la Fase 3 (una
 * medalla ganada por el intento fallido sube el total y el rango; un Trading
 * Plan editado cambia la nota y las reglas rotas). El reintento usa la foto.
 */
export type SealSnapshot = {
  /** Total Virtus antes de esta sesión: define el rango y el multiplicador de penalización. */
  virtusTotalBefore: number;
  ataraxiaScore: number | null;
  negativeIds: CheckId[];
  flowStreakActive: boolean;
};

export function resolveSealInputs(saved: SealSnapshot | null, live: SealSnapshot): SealSnapshot {
  return saved ?? live;
}
