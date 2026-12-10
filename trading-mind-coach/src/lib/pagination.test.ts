import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUPABASE_MAX_ROWS, fetchAllPages, sumColumn } from './pagination.ts';

/** Simula una tabla de `total` filas servida de a `pageSize` como PostgREST. */
function fakeTable(total: number) {
  const calls: Array<[number, number]> = [];
  const rows = Array.from({ length: total }, (_, i) => ({ id: i, points: 1 }));
  const fetchPage = async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: rows.slice(from, to + 1), error: null };
  };
  return { calls, fetchPage };
}

test('fetchAllPages: junta todas las páginas en orden, más allá de las 1.000 filas', async () => {
  const { calls, fetchPage } = fakeTable(2500);
  const rows = await fetchAllPages(fetchPage);
  assert.equal(rows.length, 2500);
  assert.equal(rows[0].id, 0);
  assert.equal(rows[2499].id, 2499);
  assert.deepEqual(calls, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
});

test('fetchAllPages: con menos de una página hace un solo pedido', async () => {
  const { calls, fetchPage } = fakeTable(3);
  assert.equal((await fetchAllPages(fetchPage)).length, 3);
  assert.equal(calls.length, 1);
});

test('fetchAllPages: con un múltiplo exacto pide una página más, vacía, y para', async () => {
  const { calls, fetchPage } = fakeTable(SUPABASE_MAX_ROWS);
  assert.equal((await fetchAllPages(fetchPage)).length, SUPABASE_MAX_ROWS);
  assert.equal(calls.length, 2);
});

test('fetchAllPages: tabla vacía y data null dan lista vacía', async () => {
  assert.deepEqual(await fetchAllPages(async () => ({ data: null, error: null })), []);
});

test('fetchAllPages: propaga el error de cualquier página', async () => {
  const boom = new Error('falló la página 2');
  const fetchPage = async (from: number) =>
    from === 0 ? { data: Array(10).fill(1), error: null } : { data: null, error: boom };
  await assert.rejects(fetchAllPages(fetchPage, 10), /falló la página 2/);
});

test('sumColumn: suma y trata null como 0', () => {
  assert.equal(
    sumColumn([{ p: 5 }, { p: null }, { p: -2 }], (r) => r.p),
    3,
  );
  assert.equal(
    sumColumn([], () => 1),
    0,
  );
});
