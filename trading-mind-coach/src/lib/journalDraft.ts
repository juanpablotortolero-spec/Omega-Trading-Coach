// Borrador del journal en el navegador: red de seguridad para no perder lo
// escrito si el navegador descarta la pestaña en segundo plano (libera memoria)
// o si se recarga antes de sellar. Hay uno por usuario y por día, y solo
// mientras el día no esté sellado del todo: después manda lo que está en la base.
import type { JournalEntryFull, OperationItem } from './api';

export type JournalDraft = {
  entry: JournalEntryFull;
  operations: OperationItem[];
  selectedFundingAccountIds: string[];
};

/** Lo que se usa de localStorage; en los tests se cambia por un mapa en memoria. */
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// El usuario va en la clave porque el navegador puede ser compartido: sin él,
// quien entrara después veía (y podía sellar como suyo) el borrador del anterior.
export function journalDraftKey(userId: string, date: string): string {
  return `omega_journal_draft_${userId}_${date}`;
}

/** Clave que se usó hasta diciembre de 2026, sin usuario. */
function legacyDraftKey(date: string): string {
  return `omega_journal_draft_${date}`;
}

function parseDraft(raw: string | null): JournalDraft | null {
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Partial<JournalDraft> | null;
  if (!parsed || typeof parsed !== 'object' || !parsed.entry) return null;
  return {
    entry: parsed.entry,
    operations: Array.isArray(parsed.operations) ? parsed.operations : [],
    selectedFundingAccountIds: Array.isArray(parsed.selectedFundingAccountIds) ? parsed.selectedFundingAccountIds : [],
  };
}

/**
 * Pasa un borrador viejo a la clave con usuario solo si se puede comprobar que
 * es suyo: su id es el del journal que la base acaba de devolver para este
 * usuario. Si no, se borra, porque podría ser de otra persona.
 */
function adoptLegacyDraft(userId: string, date: string, journalId: string | null, storage: DraftStorage): void {
  const raw = storage.getItem(legacyDraftKey(date));
  if (raw === null) return;
  storage.removeItem(legacyDraftKey(date));
  const draft = parseDraft(raw);
  if (draft && journalId !== null && draft.entry.id === journalId) saveJournalDraft(userId, date, draft, storage);
}

/** `journalId`: id del journal de ese día en la base, o null si todavía no existe. */
export function loadJournalDraft(
  userId: string,
  date: string,
  journalId: string | null,
  storage: DraftStorage = localStorage,
): JournalDraft | null {
  try {
    const own = storage.getItem(journalDraftKey(userId, date));
    if (own !== null) return parseDraft(own);
    adoptLegacyDraft(userId, date, journalId, storage);
    return parseDraft(storage.getItem(journalDraftKey(userId, date)));
  } catch {
    // Borrador corrupto o localStorage no disponible (modo privado): se sigue
    // con lo que ya se cargó de Supabase.
    return null;
  }
}

export function saveJournalDraft(
  userId: string,
  date: string,
  draft: JournalDraft,
  storage: DraftStorage = localStorage,
): void {
  try {
    storage.setItem(journalDraftKey(userId, date), JSON.stringify(draft));
  } catch {
    // El borrador es una capa extra: si localStorage falla (modo privado, cuota
    // llena), el formulario tiene que seguir funcionando.
  }
}

export function clearJournalDraft(userId: string, date: string, storage: DraftStorage = localStorage): void {
  try {
    storage.removeItem(journalDraftKey(userId, date));
  } catch {
    // Nada que hacer si localStorage no está disponible.
  }
}
