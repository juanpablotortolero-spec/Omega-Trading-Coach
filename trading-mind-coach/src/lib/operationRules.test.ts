import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_OPERATIONS_PER_ENTRY,
  buildOperationPayloads,
  isPersistableOperation,
  parseOptionalNumber,
  toOperationPayload,
} from './operationRules.ts';

test('isPersistableOperation: exige símbolo y dirección', () => {
  assert.equal(isPersistableOperation({ symbol: 'NQ', direction: 'long' }), true);
  assert.equal(isPersistableOperation({ symbol: ' MES ', direction: 'short' }), true);
  assert.equal(isPersistableOperation({ symbol: '', direction: 'long' }), false);
  assert.equal(isPersistableOperation({ symbol: '   ', direction: 'short' }), false);
  assert.equal(isPersistableOperation({ symbol: 'NQ', direction: null }), false);
});

const baseOp = {
  symbol: ' nq ',
  direction: 'long',
  model: '',
  quality: null,
  session: null,
  entryPrice: '21000.5',
  stopLoss: '',
  takeProfit: 'abc',
  riskReward: '',
  pnl: '-150',
  outcome: null,
  lesson: '',
  brokePlan: false,
  screenshots: [],
  lotSize: '2',
  entryTime: null,
  exitTime: null,
  brokerSource: null,
  isAutoSynced: false,
  accountLabel: null,
  fundingAccountIds: ['a', 'b', 'a'],
};

test('parseOptionalNumber: vacío o no numérico da null', () => {
  assert.equal(parseOptionalNumber(''), null);
  assert.equal(parseOptionalNumber('   '), null);
  assert.equal(parseOptionalNumber('abc'), null);
  assert.equal(parseOptionalNumber('-12.5'), -12.5);
  assert.equal(parseOptionalNumber('0'), 0);
});

test('toOperationPayload: normaliza símbolo, números, textos vacíos y cuentas repetidas', () => {
  const payload = toOperationPayload(baseOp);
  assert.equal(payload.symbol, 'NQ');
  assert.equal(payload.entry_price, 21000.5);
  assert.equal(payload.stop_loss, null);
  assert.equal(payload.take_profit, null);
  assert.equal(payload.pnl, -150);
  assert.equal(payload.lot_size, 2);
  assert.equal(payload.model, null);
  assert.equal(payload.lesson, null);
  assert.equal(payload.risk_reward, null);
  assert.deepEqual(payload.funding_account_ids, ['a', 'b']);
});

test('buildOperationPayloads: descarta las incompletas y conserva el orden', () => {
  const payloads = buildOperationPayloads([
    { ...baseOp, symbol: 'ES' },
    { ...baseOp, symbol: '' },
    { ...baseOp, symbol: 'NQ', direction: null },
    { ...baseOp, symbol: 'MNQ' },
  ]);
  assert.deepEqual(
    payloads.map((p) => p.symbol),
    ['ES', 'MNQ'],
  );
});

test('buildOperationPayloads: rechaza más del tope, sin contar las incompletas', () => {
  const full = Array.from({ length: MAX_OPERATIONS_PER_ENTRY }, () => baseOp);
  assert.equal(buildOperationPayloads([...full, { ...baseOp, symbol: '' }]).length, MAX_OPERATIONS_PER_ENTRY);
  assert.throws(() => buildOperationPayloads([...full, baseOp]), /hasta 50 operaciones/);
});

test('MAX_OPERATIONS_PER_ENTRY coincide con el tope del SQL', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../../supabase/sql/2026-12-09-sellado-atomico.sql', import.meta.url), 'utf8');
  assert.match(sql, new RegExp(`jsonb_array_length\\(p_operations\\) > ${MAX_OPERATIONS_PER_ENTRY}\\b`));
  assert.match(sql, new RegExp(`MAX_OPERATIONS_PER_ENTRY = ${MAX_OPERATIONS_PER_ENTRY}\\b`));
});
