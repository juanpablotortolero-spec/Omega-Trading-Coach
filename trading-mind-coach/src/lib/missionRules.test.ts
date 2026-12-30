import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendingWeeklyMissions } from './missionRules.ts';

const semanales = [
  { key: 'LIMPIA', isDone: (s: { dias: number; limpia: boolean }) => s.limpia },
  { key: 'COMPLETA', isDone: (s: { dias: number; limpia: boolean }) => s.dias >= 5 },
];
const claves = (lista: { key: string }[]) => lista.map((mision) => mision.key);

test('solo quedan por otorgar las cumplidas que todavía no están guardadas', () => {
  const cumplidas = { dias: 5, limpia: true };
  assert.deepEqual(claves(pendingWeeklyMissions(semanales, cumplidas, new Set())), ['LIMPIA', 'COMPLETA']);
  assert.deepEqual(claves(pendingWeeklyMissions(semanales, cumplidas, new Set(['LIMPIA']))), ['COMPLETA']);
  assert.deepEqual(claves(pendingWeeklyMissions(semanales, cumplidas, new Set(['LIMPIA', 'COMPLETA']))), []);
});

test('una misión sin cumplir no se otorga (4 días de 5)', () => {
  assert.deepEqual(claves(pendingWeeklyMissions(semanales, { dias: 4, limpia: false }, new Set())), []);
});
