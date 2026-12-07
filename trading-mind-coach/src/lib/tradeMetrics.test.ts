// Tests de las métricas de Estadísticas (Profit Factor, win rate, agrupación).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeProfitFactor, computeWinRatePct, monthBucketKey, tallyLabels, weekBucketKey } from './tradeMetrics.ts';

test('computeProfitFactor: ganancia bruta / pérdida bruta', () => {
  // Long en NQ +300, short en ES -100, long en NQ +200 → 500 / 100 = 5
  assert.equal(computeProfitFactor([{ pnl: 300 }, { pnl: -100 }, { pnl: 200 }]), 5);
});

test('computeProfitFactor: sin pérdidas devuelve null (dato insuficiente, no infinito)', () => {
  assert.equal(computeProfitFactor([{ pnl: 100 }, { pnl: null }]), null);
  assert.equal(computeProfitFactor([]), null);
});

test('computeProfitFactor: ignora operaciones sin P&L', () => {
  assert.equal(computeProfitFactor([{ pnl: 200 }, { pnl: null }, { pnl: -50 }]), 4);
});

test('computeWinRatePct: % de ganadoras sobre las que tienen P&L', () => {
  assert.equal(computeWinRatePct([{ pnl: 100 }, { pnl: -50 }, { pnl: 0 }, { pnl: null }]), 33);
  assert.equal(computeWinRatePct([{ pnl: null }]), null);
});

test('tallyLabels: más frecuente primero y respeta el límite', () => {
  const result = tallyLabels([['FOMO', 'Venganza'], ['FOMO'], ['Ansiedad', 'FOMO']], 2);
  assert.deepEqual(result, [
    { label: 'FOMO', count: 3 },
    { label: 'Venganza', count: 1 },
  ]);
});

test('weekBucketKey: agrupa en el lunes de la semana', () => {
  assert.equal(weekBucketKey('2026-12-07'), '2026-12-07'); // lunes
  assert.equal(weekBucketKey('2026-12-11'), '2026-12-07'); // viernes
  assert.equal(weekBucketKey('2026-12-13'), '2026-12-07'); // domingo
});

test('monthBucketKey: año-mes', () => {
  assert.equal(monthBucketKey('2026-12-07'), '2026-12');
});
