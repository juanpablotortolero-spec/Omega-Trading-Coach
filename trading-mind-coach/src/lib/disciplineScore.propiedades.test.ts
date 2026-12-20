// Tests de propiedades del puntaje de disciplina (Ataraxia). Ver la
// explicación en risk.propiedades.test.ts; los ejemplos fijos están en
// disciplineScore.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { computeDisciplineScore, gameStateFromScore, type DisciplineScoreInput } from './disciplineScore.ts';

const respuesta = fc.constantFrom<string | null>('Sí', 'No', null);
const operacion = fc.record({
  model: fc.constantFrom<string | null>('Breaker', 'FVG', '', null),
  session: fc.constantFrom('london_open', 'ny_am', 'ny_pm', 'outside_window', null),
  brokePlan: fc.boolean(),
});
const dia: fc.Arbitrary<DisciplineScoreInput> = fc.record({
  directriz: fc.constantFrom<string | null>('Buscar largos sobre el VWAP', '  ', null),
  quiz: fc.record({
    bias_correct: fc.record({ answer: respuesta, note: fc.constant('') }),
    narrative_respected: fc.record({ answer: respuesta, note: fc.constant('') }),
    setup_params: fc.record({ answer: respuesta, note: fc.constant('') }),
    risk_respected: fc.record({ answer: respuesta, note: fc.constant('') }),
  }),
  psychologyEmotions: fc.array(fc.constantFrom('Calma', 'Disciplina', 'Ansiedad', 'FOMO', 'Venganza'), {
    maxLength: 4,
  }),
  operations: fc.array(operacion, { maxLength: 6 }),
  maxTradesPerSession: fc.constantFrom<string | null>('2', '3', '0', null),
});

test('propiedad: el puntaje es null o un entero entre 0 y 100', async () => {
  await fc.assert(
    fc.property(dia, (input) => {
      const { score } = computeDisciplineScore(input);
      if (score === null) return;
      assert.ok(Number.isInteger(score) && score >= 0 && score <= 100, `esperaba 0..100, llegó ${score}`);
    }),
  );
});

test('propiedad: marcar una operación como «rompió el plan» nunca sube el puntaje', async () => {
  await fc.assert(
    fc.property(dia, fc.nat(), (input, cual) => {
      fc.pre(input.operations.length > 0);
      const i = cual % input.operations.length;
      const rota = {
        ...input,
        operations: input.operations.map((op, j) => (j === i ? { ...op, brokePlan: true } : op)),
      };
      const antes = computeDisciplineScore(input).score as number;
      const despues = computeDisciplineScore(rota).score as number;
      assert.ok(despues <= antes, `romper el plan en la operación ${i} subió el puntaje de ${antes} a ${despues}`);
    }),
  );
});

test('propiedad: cada regla evaluada cae en aciertos o en fallos, nunca en los dos', async () => {
  await fc.assert(
    fc.property(dia, (input) => {
      const { positiveIds, negativeIds, positives, negatives } = computeDisciplineScore(input);
      const repetidas = positiveIds.filter((id) => negativeIds.includes(id));
      assert.deepEqual(repetidas, [], `reglas en aciertos y fallos a la vez: ${repetidas.join(', ')}`);
      assert.equal(new Set([...positiveIds, ...negativeIds]).size, positiveIds.length + negativeIds.length);
      assert.equal(positives.length, positiveIds.length);
      assert.equal(negatives.length, negativeIds.length);
    }),
  );
});

test('propiedad: sin fallos el puntaje es 100 y sin aciertos es 0', async () => {
  await fc.assert(
    fc.property(dia, (input) => {
      const { score, positiveIds, negativeIds } = computeDisciplineScore(input);
      if (score === null) return;
      if (negativeIds.length === 0) assert.equal(score, 100);
      if (positiveIds.length === 0) assert.equal(score, 0);
    }),
  );
});

test('propiedad: más puntaje nunca da una banda peor (C < B < A)', async () => {
  const orden = { C: 0, B: 1, A: 2 };
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }), (a, b) => {
      const [bajo, alto] = a <= b ? [a, b] : [b, a];
      assert.ok(
        orden[gameStateFromScore(alto)] >= orden[gameStateFromScore(bajo)],
        `${alto} da peor banda que ${bajo}`,
      );
    }),
  );
});
