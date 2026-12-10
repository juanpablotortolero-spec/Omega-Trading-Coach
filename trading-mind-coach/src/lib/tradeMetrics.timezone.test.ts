// Corre en una zona UTC+14: ahí `toISOString()` del mediodía local cae el día
// anterior en UTC. weekBucketKey usaba eso y agrupaba en el domingo (auditoría B7).
process.env.TZ = 'Pacific/Kiritimati';

const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { weekBucketKey } = await import('./tradeMetrics.ts');

test('weekBucketKey devuelve el lunes local aunque la zona esté lejos de UTC', () => {
  assert.equal(weekBucketKey('2026-12-07'), '2026-12-07');
  assert.equal(weekBucketKey('2026-12-13'), '2026-12-07');
});
