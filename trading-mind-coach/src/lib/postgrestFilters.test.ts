import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eitherColumnEquals, isUuid, pairInEitherDirection, requireUuid } from './postgrestFilters.ts';

const A = '3f2b8c1e-9d4a-4f6b-8e2c-1a2b3c4d5e6f';
const B = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

test('isUuid acepta UUID y rechaza textos con comas o paréntesis', () => {
  assert.equal(isUuid(A), true);
  assert.equal(isUuid(A.toUpperCase()), true);
  assert.equal(isUuid(`${A},status.eq.pending`), false);
  assert.equal(isUuid('x)'), false);
  assert.equal(isUuid(''), false);
});

test('requireUuid lanza con un valor inválido', () => {
  assert.equal(requireUuid(A), A);
  assert.throws(() => requireUuid('1,to_user.neq.0', 'userId'), /userId no es un identificador válido/);
});

test('eitherColumnEquals arma el filtro con el id validado', () => {
  assert.equal(eitherColumnEquals('from_user', 'to_user', A), `from_user.eq.${A},to_user.eq.${A}`);
  assert.throws(() => eitherColumnEquals('from_user', 'to_user', `${A},id.neq.0`));
});

test('pairInEitherDirection cubre los dos sentidos', () => {
  assert.equal(
    pairInEitherDirection('from_user', 'to_user', A, B),
    `and(from_user.eq.${A},to_user.eq.${B}),and(from_user.eq.${B},to_user.eq.${A})`,
  );
  assert.throws(() => pairInEitherDirection('from_user', 'to_user', A, 'otro'));
});
