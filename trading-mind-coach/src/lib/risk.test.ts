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

test('computeDangerPct: sin colchón (saldo inicial igual al MLL) no devuelve NaN', () => {
  // Antes dividía por cero: la tarjeta mostraba «Drawdown NaN%» y el candado no avisaba.
  assert.equal(computeDangerPct(50000, 50000, 50000), 100); // en el límite: quemada
  assert.equal(computeDangerPct(50000, 50500, 50000), 0); // por encima del límite
  assert.equal(computeDangerPct(50000, 49000, 50000), 100);
});

test('computeDangerPct: MLL por encima del saldo inicial (cuenta mal cargada) no invierte el %', () => {
  // Colchón negativo: la fórmula daría 0 % con la cuenta ya por debajo del límite.
  assert.equal(computeDangerPct(50000, 50000, 51000), 100);
  assert.equal(computeDangerPct(50000, 52000, 51000), 0);
});
