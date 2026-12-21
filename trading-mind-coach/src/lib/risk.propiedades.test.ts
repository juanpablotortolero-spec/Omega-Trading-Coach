// Tests de propiedades del % de peligro de una cuenta de fondeo.
//
// Un test de propiedades no prueba un caso: dice algo que tiene que cumplirse
// para TODA entrada, y fast-check genera cientos de cuentas al azar (semilla
// fija, ver test/fastCheckSetup.mjs). Si una falla, reduce el contraejemplo al
// caso más simple. Los ejemplos fijos siguen en risk.test.ts: una propiedad
// sola no basta (una función que siempre devuelve 0 también queda «entre 0 y
// 100»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { computeDangerPct } from './risk.ts';

// Cuentas con números como los de una prop: saldo inicial entre 1.000 y
// 500.000, MLL por debajo del saldo inicial (colchón de 1 a 10.000) y un saldo
// actual que puede estar en ganancia o por debajo del límite.
const cuenta = fc
  .record({
    saldoInicial: fc.integer({ min: 1_000, max: 500_000 }),
    colchon: fc.integer({ min: 1, max: 10_000 }),
  })
  .chain(({ saldoInicial, colchon }) =>
    fc.record({
      saldoInicial: fc.constant(saldoInicial),
      mll: fc.constant(saldoInicial - colchon),
      saldoActual: fc.integer({ min: saldoInicial - 2 * colchon, max: saldoInicial + 2 * colchon }),
    }),
  );

test('propiedad: el % de peligro siempre es un entero entre 0 y 100', async () => {
  await fc.assert(
    fc.property(cuenta, ({ saldoInicial, saldoActual, mll }) => {
      const pct = computeDangerPct(saldoInicial, saldoActual, mll);
      assert.ok(Number.isInteger(pct), `esperaba un entero, llegó ${pct}`);
      assert.ok(pct >= 0 && pct <= 100, `esperaba 0..100, llegó ${pct}`);
    }),
  );
});

test('propiedad: si el saldo baja, el % de peligro nunca baja', async () => {
  // Da igual el lado de la operación: un long que pierde (compraste 2 MNQ y el
  // precio cayó 40 pts, −160 USD) y un short que pierde (vendiste y el precio
  // subió) bajan el saldo igual, y el peligro tiene que subir o quedarse.
  await fc.assert(
    fc.property(cuenta, fc.integer({ min: 0, max: 5_000 }), ({ saldoInicial, saldoActual, mll }, perdida) => {
      const antes = computeDangerPct(saldoInicial, saldoActual, mll);
      const despues = computeDangerPct(saldoInicial, saldoActual - perdida, mll);
      assert.ok(despues >= antes, `perder ${perdida} bajó el peligro de ${antes} % a ${despues} %`);
    }),
  );
});

test('propiedad: en el saldo inicial o en ganancia es 0 %; en el MLL o por debajo es 100 %', async () => {
  await fc.assert(
    fc.property(cuenta, fc.integer({ min: 0, max: 10_000 }), ({ saldoInicial, mll }, extra) => {
      assert.equal(computeDangerPct(saldoInicial, saldoInicial + extra, mll), 0);
      assert.equal(computeDangerPct(saldoInicial, mll - extra, mll), 100);
    }),
  );
});

test('propiedad: con la cuenta mal cargada (MLL ≥ saldo inicial) el % no es NaN ni sale de 0..100', async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1_000, max: 500_000 }),
      fc.integer({ min: 0, max: 10_000 }),
      fc.integer({ min: -20_000, max: 20_000 }),
      (saldoInicial, exceso, movimiento) => {
        const pct = computeDangerPct(saldoInicial, saldoInicial + movimiento, saldoInicial + exceso);
        assert.ok(pct === 0 || pct === 100, `esperaba 0 o 100, llegó ${pct}`);
      },
    ),
  );
});
