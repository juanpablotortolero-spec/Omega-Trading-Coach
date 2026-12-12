// Tests del catálogo de textos y misiones por regla de disciplina. Si se agrega
// una regla a computeDisciplineScore sin su texto, el Coach se rompería al
// mostrar la debilidad (CHECK_COPY[id] sería undefined).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_COPY } from './missionCatalog.ts';
import { computeDisciplineScore } from './disciplineScore.ts';

test('toda regla que puede fallar en el puntaje tiene texto y misión', () => {
  // Día con todo mal: aplican y fallan las 10 reglas.
  const result = computeDisciplineScore({
    directriz: '',
    quiz: {
      bias_correct: { answer: 'No', note: '' },
      narrative_respected: { answer: 'No', note: '' },
      setup_params: { answer: 'No', note: '' },
      risk_respected: { answer: 'No', note: '' },
    },
    psychologyEmotions: ['FOMO'],
    operations: [
      { model: '', session: 'outside_window', brokePlan: true },
      { model: null, session: 'outside_window', brokePlan: true },
    ],
    maxTradesPerSession: '1',
  });
  assert.equal(result.negativeIds.length, 10);
  assert.deepEqual([...result.negativeIds].sort(), Object.keys(CHECK_COPY).sort());
});

test('cada entrada del catálogo tiene todos sus textos y XP positivo', () => {
  for (const [id, copy] of Object.entries(CHECK_COPY)) {
    assert.ok(copy.weaknessHypothesis.trim(), `${id}: falta la hipótesis`);
    assert.ok(copy.weaknessFix.trim(), `${id}: falta la corrección`);
    assert.ok(copy.missionTask.trim(), `${id}: falta la misión`);
    assert.ok(Number.isInteger(copy.missionXp) && copy.missionXp > 0, `${id}: XP inválido`);
  }
});
