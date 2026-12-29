import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearJournalDraft,
  journalDraftKey,
  loadJournalDraft,
  saveJournalDraft,
  type JournalDraft,
} from './journalDraft.ts';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const DIA = '2026-12-29';
const CLAVE_VIEJA = `omega_journal_draft_${DIA}`;

/** localStorage de mentira: un mapa con los tres métodos que usa el módulo. */
function memoria(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
    removeItem: (clave: string) => void datos.delete(clave),
  };
}

function borrador(directriz: string, id: string | null = null): JournalDraft {
  return {
    entry: { id, entry_date: DIA, directriz },
    operations: [],
    selectedFundingAccountIds: ['c1'],
  } as unknown as JournalDraft;
}

test('el borrador guardado vuelve igual para el mismo usuario y día', () => {
  const storage = memoria();
  saveJournalDraft(ANA, DIA, borrador('Solo NY AM'), storage);
  assert.deepEqual(loadJournalDraft(ANA, DIA, null, storage), borrador('Solo NY AM'));
});

test('otro usuario del mismo navegador no recibe el borrador, ni borra el ajeno', () => {
  const storage = memoria();
  saveJournalDraft(ANA, DIA, borrador('De Ana'), storage);
  assert.equal(loadJournalDraft(BETO, DIA, null, storage), null);
  clearJournalDraft(BETO, DIA, storage);
  assert.equal(loadJournalDraft(ANA, DIA, null, storage)?.entry.directriz, 'De Ana');
});

test('el borrador de un día no aparece en otro', () => {
  const storage = memoria();
  saveJournalDraft(ANA, DIA, borrador('Hoy'), storage);
  assert.equal(loadJournalDraft(ANA, '2026-12-28', null, storage), null);
});

test('un borrador viejo (clave sin usuario) se recupera si es del journal cargado', () => {
  const storage = memoria({ [CLAVE_VIEJA]: JSON.stringify(borrador('Viejo', 'j1')) });
  assert.equal(loadJournalDraft(ANA, DIA, 'j1', storage)?.entry.directriz, 'Viejo');
  assert.equal(storage.datos.has(CLAVE_VIEJA), false, 'la clave sin usuario se borra');
  assert.equal(storage.datos.has(journalDraftKey(ANA, DIA)), true, 'queda guardado con su usuario');
});

test('un borrador viejo sin dueño comprobable se descarta', () => {
  for (const [idBorrador, idJournal] of [
    [null, null],
    [null, 'j1'],
    ['j1', null],
    ['j1', 'j2'],
  ] as const) {
    const storage = memoria({ [CLAVE_VIEJA]: JSON.stringify(borrador('¿De quién?', idBorrador)) });
    assert.equal(loadJournalDraft(ANA, DIA, idJournal, storage), null);
    assert.equal(storage.datos.has(CLAVE_VIEJA), false);
  }
});

test('un borrador corrupto o un localStorage que falla no rompen el journal', () => {
  for (const crudo of ['{', 'null', '"texto"', '{}']) {
    assert.equal(loadJournalDraft(ANA, DIA, null, memoria({ [journalDraftKey(ANA, DIA)]: crudo })), null);
  }
  const falla = () => {
    throw new Error('sin permiso');
  };
  const roto = { getItem: falla, setItem: falla, removeItem: falla };
  assert.equal(loadJournalDraft(ANA, DIA, null, roto), null);
  assert.doesNotThrow(() => saveJournalDraft(ANA, DIA, borrador('x'), roto));
  assert.doesNotThrow(() => clearJournalDraft(ANA, DIA, roto));
});
