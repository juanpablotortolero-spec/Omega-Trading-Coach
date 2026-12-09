import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPersistableOperation } from './operationRules.ts';

test('isPersistableOperation: exige símbolo y dirección', () => {
  assert.equal(isPersistableOperation({ symbol: 'NQ', direction: 'long' }), true);
  assert.equal(isPersistableOperation({ symbol: ' MES ', direction: 'short' }), true);
  assert.equal(isPersistableOperation({ symbol: '', direction: 'long' }), false);
  assert.equal(isPersistableOperation({ symbol: '   ', direction: 'short' }), false);
  assert.equal(isPersistableOperation({ symbol: 'NQ', direction: null }), false);
});
