import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medalUnlockKey, messagesSince, mergeMessages, pendingMedalCandidates, unknownIds } from './socialRules.ts';

const m = (id: string, createdAt: string) => ({ id, createdAt });

test('mergeMessages agrega los nuevos sin repetir y en orden', () => {
  const current = [m('a', '2026-12-10T10:00:00Z'), m('b', '2026-12-10T10:01:00Z')];
  const incoming = [m('b', '2026-12-10T10:01:00Z'), m('c', '2026-12-10T10:02:00Z')];
  assert.deepEqual(
    mergeMessages(current, incoming).map((x) => x.id),
    ['a', 'b', 'c'],
  );
});

test('mergeMessages conserva dos mensajes con la misma hora y ordena por id', () => {
  const current = [m('b', '2026-12-10T10:00:00Z')];
  const incoming = [m('b', '2026-12-10T10:00:00Z'), m('a', '2026-12-10T10:00:00Z')];
  assert.deepEqual(
    mergeMessages(current, incoming).map((x) => x.id),
    ['a', 'b'],
  );
});

test('mergeMessages sin nada nuevo devuelve la misma lista (no re-renderiza)', () => {
  const current = [m('a', '2026-12-10T10:00:00Z')];
  assert.equal(mergeMessages(current, []), current);
});

test('mergeMessages ordena por hora real aunque Postgres recorte los ceros', () => {
  const merged = mergeMessages([m('b', '2026-12-10T10:00:00.5+00:00')], [m('a', '2026-12-10T10:00:00+00:00')]);
  assert.deepEqual(
    merged.map((x) => x.id),
    ['a', 'b'],
  );
});

test('messagesSince resta el margen al mensaje más nuevo, o null sin mensajes', () => {
  assert.equal(messagesSince([]), null);
  assert.equal(
    messagesSince([m('a', '2026-12-10T10:05:00+00:00'), m('b', '2026-12-10T10:01:00+00:00')], 60_000),
    '2026-12-10T10:04:00.000Z',
  );
});

test('unknownIds deja solo los ids sin nombre, sin repetir', () => {
  const known = new Map([['u1', 'Ana']]);
  assert.deepEqual(unknownIds(['u1', 'u2', 'u2', 'u3'], known), ['u2', 'u3']);
});

test('pendingMedalCandidates descarta las medallas ya otorgadas', () => {
  const unlocked = new Set([medalUnlockKey('calma', 0), medalUnlockKey('calma', 1)]);
  const candidates = [
    { key: 'calma', tierIndex: 1, label: 'Calma' },
    { key: 'calma', tierIndex: 2, label: 'Calma' },
    { key: 'paciencia', tierIndex: 0, label: 'Paciencia' },
  ];
  assert.deepEqual(
    pendingMedalCandidates(candidates, unlocked).map((c) => `${c.key}:${c.tierIndex}`),
    ['calma:2', 'paciencia:0'],
  );
});
