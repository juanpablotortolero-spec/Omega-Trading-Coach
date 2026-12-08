// Tests del índice de disciplina (barra de Ataraxia y gráfico de Estadísticas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDisciplineScore,
  computeDisciplineTimeline,
  gameStateFromScore,
  hasAtaraxiaFlowStreak,
  scoreToColor,
  type DisciplineScoreInput,
} from './disciplineScore.ts';

const yes = (answer: string) => ({ answer, note: '' });

function input(overrides: Partial<DisciplineScoreInput> = {}): DisciplineScoreInput {
  return {
    directriz: 'Esperar barrida de liquidez en NY AM',
    quiz: {},
    psychologyEmotions: [],
    operations: [],
    maxTradesPerSession: null,
    ...overrides,
  };
}

test('día perfecto: 100', () => {
  const result = computeDisciplineScore(
    input({
      quiz: {
        bias_correct: yes('Sí'),
        narrative_respected: yes('Sí'),
        setup_params: yes('Sí'),
        risk_respected: yes('Sí'),
      },
      psychologyEmotions: ['Calma'],
      operations: [{ model: 'Turtle Soup', session: 'ny_am', brokePlan: false }],
      maxTradesPerSession: '2',
    }),
  );
  assert.equal(result.score, 100);
  assert.equal(result.negatives.length, 0);
});

test('sin directriz ni otros datos: solo cuenta el journal pre-sesión (0)', () => {
  const result = computeDisciplineScore(input({ directriz: '  ' }));
  assert.equal(result.score, 0);
  assert.deepEqual(result.negativeIds, ['pre_session_journal']);
});

test('operar fuera de ventana y romper el plan baja el puntaje', () => {
  const result = computeDisciplineScore(
    input({ operations: [{ model: 'Turtle Soup', session: 'outside_window', brokePlan: true }] }),
  );
  // Aplican: journal (10) + setup (10) + ventana (10) + plan (15) = 45; gana 20.
  assert.equal(result.score, Math.round((20 / 45) * 100));
  assert.ok(result.negativeIds.includes('session_window'));
  assert.ok(result.negativeIds.includes('no_plan_break'));
});

test('exceder el máximo de operaciones del plan', () => {
  const op = { model: 'X', session: 'ny_am' as const, brokePlan: false };
  const result = computeDisciplineScore(input({ operations: [op, op, op], maxTradesPerSession: '2' }));
  assert.ok(result.negativeIds.includes('max_trades'));
});

test('gameStateFromScore: cortes A/B/C', () => {
  assert.equal(gameStateFromScore(75), 'A');
  assert.equal(gameStateFromScore(74), 'B');
  assert.equal(gameStateFromScore(36), 'B');
  assert.equal(gameStateFromScore(35), 'C');
});

test('scoreToColor: extremos de la paleta', () => {
  assert.equal(scoreToColor(0), 'rgb(139, 58, 54)');
  assert.equal(scoreToColor(100), 'rgb(74, 107, 130)');
  assert.equal(scoreToColor(150), 'rgb(74, 107, 130)');
});

test('computeDisciplineTimeline: ordena por fecha', () => {
  const timeline = computeDisciplineTimeline(
    {
      '2026-12-08': { directriz: 'x', quiz: {}, psychologyEmotions: [] },
      '2026-12-07': { directriz: null, quiz: {}, psychologyEmotions: [] },
    },
    new Map(),
    null,
  );
  assert.deepEqual(
    timeline.map((day) => [day.date, day.score]),
    [
      ['2026-12-07', 0],
      ['2026-12-08', 100],
    ],
  );
});

test('hasAtaraxiaFlowStreak: 3 sesiones seguidas ≥ 75 incluyendo hoy', () => {
  const day = (date: string, score: number) => ({
    date,
    score,
    positives: [],
    negatives: [],
    positiveIds: [],
    negativeIds: [],
  });
  assert.equal(hasAtaraxiaFlowStreak([day('2026-12-03', 80), day('2026-12-04', 90)], 75), true);
  assert.equal(hasAtaraxiaFlowStreak([day('2026-12-03', 70), day('2026-12-04', 90)], 90), false);
  assert.equal(hasAtaraxiaFlowStreak([day('2026-12-04', 90)], 90), false);
  assert.equal(hasAtaraxiaFlowStreak([day('2026-12-03', 80), day('2026-12-04', 90)], null), false);
});
