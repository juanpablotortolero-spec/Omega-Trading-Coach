import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWeekBounds, statsRangeStart } from './calendar.ts';

const now = new Date(2026, 11, 10, 13, 30); // 10 dic 2026, 13:30 hora local

test('statsRangeStart: cortes de hoy, 7, 30 y 365 días, y sin corte para todo', () => {
  assert.equal(statsRangeStart('day', now), '2026-12-10');
  assert.equal(statsRangeStart('week', now), '2026-12-03');
  assert.equal(statsRangeStart('month', now), '2026-11-10');
  assert.equal(statsRangeStart('year', now), '2025-12-10');
  assert.equal(statsRangeStart('all', now), null);
});

test('statsRangeStart: no modifica la fecha que recibe', () => {
  const copy = new Date(now);
  statsRangeStart('year', now);
  assert.equal(now.getTime(), copy.getTime());
});

test('getWeekBounds: lunes a domingo, también desde el domingo', () => {
  assert.deepEqual(getWeekBounds(new Date(2026, 11, 10, 13)), { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
  assert.deepEqual(getWeekBounds(new Date(2026, 11, 13, 23, 59)), { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
  assert.deepEqual(getWeekBounds(new Date(2026, 11, 14, 0, 1)), { weekStart: '2026-12-14', weekEnd: '2026-12-20' });
});
