import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disciplineInputsByDate, type DisciplineInputRow } from './disciplineInputRules.ts';
import { computeDisciplineScore } from './disciplineScore.ts';

const fila = (cambios: Partial<DisciplineInputRow> = {}): DisciplineInputRow => ({
  entry_date: '2026-12-29',
  directriz: 'Comprar en descuento',
  bias_correct: 'Sí',
  narrative_respected: 'No',
  setup_params: 'No ejecuté',
  risk_respected: null,
  psychology_emotions: ['Calma'],
  ...cambios,
});

test('arma las respuestas del quiz de cada día a partir de las columnas sueltas', () => {
  const porDia = disciplineInputsByDate([fila(), fila({ entry_date: '2026-12-28', bias_correct: 'No' })]);
  assert.deepEqual(Object.keys(porDia).sort(), ['2026-12-28', '2026-12-29']);
  assert.deepEqual(porDia['2026-12-29'], {
    directriz: 'Comprar en descuento',
    quiz: {
      bias_correct: { answer: 'Sí', note: '' },
      narrative_respected: { answer: 'No', note: '' },
      setup_params: { answer: 'No ejecuté', note: '' },
      risk_respected: { answer: null, note: '' },
    },
    psychologyEmotions: ['Calma'],
  });
  assert.equal(porDia['2026-12-28'].quiz.bias_correct.answer, 'No');
});

test('un journal sin quiz ni emociones (custom_fields vacío) queda sin respuestas y no falla', () => {
  const porDia = disciplineInputsByDate([
    fila({ bias_correct: null, narrative_respected: null, setup_params: null, psychology_emotions: null }),
  ]);
  assert.deepEqual(porDia['2026-12-29'].psychologyEmotions, []);
  assert.equal(porDia['2026-12-29'].quiz.bias_correct.answer, null);
});

test('el puntaje sale igual que con el quiz completo: directriz y bias cumplidos, narrativa no', () => {
  const dia = disciplineInputsByDate([fila()])['2026-12-29'];
  const completo = {
    ...dia.quiz,
    dol_liquidated: { answer: 'Sí', note: 'nota' },
    price_reading: { answer: '4', note: '' },
    psychology: { answer: 'Bien', note: 'nota' },
  };
  const base = {
    directriz: dia.directriz,
    psychologyEmotions: dia.psychologyEmotions,
    operations: [],
    maxTradesPerSession: null,
  };
  const conPocas = computeDisciplineScore({ ...base, quiz: dia.quiz });
  assert.deepEqual(conPocas, computeDisciplineScore({ ...base, quiz: completo }));
  // 10 (journal) + 15 (bias) + 10 (emociones) de 50 posibles.
  assert.equal(conPocas.score, 70);
});
