// Tests del % de riesgo de una cuenta de fondeo (candado de riesgo de Omega).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDangerPct, RISK_LOCK_DANGER_PCT } from './risk.ts';

test('computeDangerPct: % del colchón de drawdown ya consumido', () => {
  // Cuenta de 50,000 con límite en 48,000 (colchón de 2,000).
  assert.equal(computeDangerPct(50000, 50000, 48000), 0);
  assert.equal(computeDangerPct(50000, 49000, 48000), 50);
  assert.equal(computeDangerPct(50000, 48400, 48000), 80);
});

test('computeDangerPct: se limita entre 0 y 100', () => {
  assert.equal(computeDangerPct(50000, 52000, 48000), 0); // en ganancia
  assert.equal(computeDangerPct(50000, 47000, 48000), 100); // ya quemada
});

test('RISK_LOCK_DANGER_PCT sigue en 80 (duplicado en la Edge Function)', () => {
  assert.equal(RISK_LOCK_DANGER_PCT, 80);
});
