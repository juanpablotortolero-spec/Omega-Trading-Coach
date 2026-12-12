// Tests del Recap Semanal, el Cierre Mensual y el «ayer» del Briefing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actionPlanFromNegatives,
  averageAtaraxia,
  buildMonthlyCloseContent,
  buildWeeklyRecapContent,
  computeMonthlyStats,
  entriesInRange,
  groupDisciplineOpsByDate,
  latestPriorDisciplineDay,
  type RecapOperation,
} from './omegaRecapRules.ts';
import { CHECK_COPY } from './missionCatalog.ts';
import type { DailyDisciplineScore } from './disciplineScore.ts';

const op = (entry_date: string, extra: Partial<RecapOperation> = {}): RecapOperation => ({
  entry_date,
  model: 'Turtle Soup',
  session: 'ny_am',
  broke_plan: false,
  ...extra,
});

const day = (
  date: string,
  score: number,
  negativeIds: DailyDisciplineScore['negativeIds'] = [],
): DailyDisciplineScore => ({
  date,
  score,
  positives: ['Completaste tu journal pre-sesión'],
  positiveIds: ['pre_session_journal'],
  negatives: negativeIds.map((id) => `regla ${id}`),
  negativeIds,
});

test('groupDisciplineOpsByDate: agrupa por día con los campos del puntaje', () => {
  const grouped = groupDisciplineOpsByDate([
    op('2026-12-08'),
    op('2026-12-08', { broke_plan: true }),
    op('2026-12-09'),
  ]);
  assert.equal(grouped.get('2026-12-08')?.length, 2);
  assert.deepEqual(grouped.get('2026-12-08')?.[1], { model: 'Turtle Soup', session: 'ny_am', brokePlan: true });
  assert.equal(grouped.get('2026-12-10'), undefined);
});

test('entriesInRange: incluye los dos extremos', () => {
  const entries = { '2026-12-07': 1, '2026-12-08': 2, '2026-12-14': 3, '2026-12-15': 4 };
  assert.deepEqual(Object.keys(entriesInRange(entries, '2026-12-08', '2026-12-14')), ['2026-12-08', '2026-12-14']);
});

const journal = (directriz: string) => ({ directriz, quiz: {}, psychologyEmotions: [] });

test('latestPriorDisciplineDay: el día con puntaje más reciente ANTES de hoy', () => {
  const entries = { '2026-12-08': journal('Plan'), '2026-12-10': journal(''), '2026-12-11': journal('Hoy') };
  const ops = [op('2026-12-10', { broke_plan: true }), op('2026-12-11')];
  const yesterday = latestPriorDisciplineDay(entries, ops, null, '2026-12-11');
  assert.equal(yesterday?.date, '2026-12-10'); // hoy (11) no cuenta
  assert.ok(yesterday?.negativeIds.includes('no_plan_break')); // usó la operación de ese día
});

test('latestPriorDisciplineDay: sin días anteriores devuelve null', () => {
  assert.equal(latestPriorDisciplineDay({ '2026-12-11': journal('Hoy') }, [], null, '2026-12-11'), null);
});

test('actionPlanFromNegatives: la misión de cada regla, máximo 3, o el respaldo', () => {
  const ids = new Map([
    ['A', 'risk_respected' as const],
    ['B', 'max_trades' as const],
  ]);
  assert.deepEqual(actionPlanFromNegatives([{ label: 'A' }, { label: 'B' }], ids, 'respaldo'), [
    CHECK_COPY.risk_respected.missionTask,
    CHECK_COPY.max_trades.missionTask,
  ]);
  assert.deepEqual(actionPlanFromNegatives([{ label: 'X' }], ids, 'respaldo'), ['Corregí: X']);
  assert.equal(
    actionPlanFromNegatives([{ label: 'A' }, { label: 'B' }, { label: 'X' }, { label: 'Y' }], ids, 'r').length,
    3,
  );
  assert.deepEqual(actionPlanFromNegatives([], ids, 'respaldo'), ['respaldo']);
});

test('buildWeeklyRecapContent: la regla más rota es la fuga y encabeza el plan', () => {
  const timeline = [
    day('2026-12-08', 60, ['risk_respected']),
    day('2026-12-09', 50, ['risk_respected', 'max_trades']),
    day('2026-12-10', 90),
  ];
  const recap = buildWeeklyRecapContent({ timeline, greenDays: 2, redDays: 1 });
  assert.match(recap.weekly_verdict, /^Semana neta positiva/);
  assert.equal(recap.top_strength, 'Completaste tu journal pre-sesión');
  assert.equal(recap.critical_leak, 'regla risk_respected');
  assert.deepEqual(recap.action_plan, [CHECK_COPY.risk_respected.missionTask, CHECK_COPY.max_trades.missionTask]);
});

test('buildWeeklyRecapContent: semana sin datos usa los textos por defecto', () => {
  const recap = buildWeeklyRecapContent({ timeline: [], greenDays: 0, redDays: 0 });
  assert.equal(recap.critical_leak, 'Sin fuga repetida detectada esta semana.');
  assert.deepEqual(recap.action_plan, ['Sostené el mismo proceso que te trajo hasta acá.']);
});

test('averageAtaraxia: promedio redondeado o null', () => {
  assert.equal(averageAtaraxia([day('a', 80), day('b', 75), day('c', 70)]), 75);
  assert.equal(averageAtaraxia([day('a', 81), day('b', 80)]), 81); // 80,5 redondea arriba
  assert.equal(averageAtaraxia([]), null);
});

test('computeMonthlyStats: ganadoras por TP, perdedoras por SL, P&L y rupturas', () => {
  // Comprador gana 500 en NQ (TP), vendedor pierde 200 en ES (SL), un break-even sin P&L.
  const ops = [
    op('2026-12-02', { outcome: 'TP', pnl: 500 }),
    op('2026-12-03', { outcome: 'SL', pnl: -200, broke_plan: true }),
    op('2026-12-04', { outcome: 'BE', pnl: null }),
  ];
  const stats = computeMonthlyStats(ops, [day('2026-12-02', 90), day('2026-12-03', 40)], '2026-12-01');
  assert.deepEqual(stats, {
    monthLabel: 'diciembre de 2026',
    tradesCount: 3,
    winCount: 1,
    lossCount: 1,
    pnlTotal: 300,
    brokePlanCount: 1,
    ataraxiaAvg: 65,
  });
});

test('buildMonthlyCloseContent: resumen, evolución y objetivos (máximo 2)', () => {
  const timeline = [
    day('2026-12-02', 50, ['risk_respected', 'max_trades', 'session_window']),
    day('2026-12-03', 40, ['risk_respected', 'max_trades']),
  ];
  const stats = computeMonthlyStats([op('2026-12-02', { outcome: 'TP', pnl: 100 })], timeline, '2026-12-01');
  const close = buildMonthlyCloseContent(stats, timeline);
  assert.equal(close.execution_summary, '1/1 operaciones ganadoras, 0 con ruptura de plan marcada.');
  assert.equal(close.psychological_evolution, 'Ataraxia promedio del mes: 45%.');
  assert.equal(close.critical_leak, 'regla risk_respected');
  assert.deepEqual(close.next_month_objectives, [
    CHECK_COPY.risk_respected.missionTask,
    CHECK_COPY.max_trades.missionTask,
  ]);
  assert.equal(close.action_plan.length, 3);
});

test('buildMonthlyCloseContent: mes vacío', () => {
  const close = buildMonthlyCloseContent(computeMonthlyStats([], [], '2026-12-01'), []);
  assert.equal(close.execution_summary, 'Sin operaciones registradas este mes.');
  assert.equal(close.psychological_evolution, 'Sin datos suficientes de Ataraxia este mes.');
  assert.deepEqual(close.next_month_objectives, ['Sostené el mismo proceso el próximo mes.']);
});
