// Tests de propiedades de las métricas de trades y de las fechas. Ver la
// explicación en risk.propiedades.test.ts; los ejemplos fijos están en
// tradeMetrics.test.ts y tradeMetrics.timezone.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { computeProfitFactor, computeWinRatePct, weekBucketKey } from './tradeMetrics.ts';

// Una fecha YYYY-MM-DD entre 2020 y 2035, como la guarda journal_entries.
const fecha = fc
  .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2035-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

// Diferencia en días entre dos fechas YYYY-MM-DD, contada en UTC para que el
// cambio de horario no la mueva.
function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

test('propiedad: la semana de un día empieza el lunes de 0 a 6 días antes', async () => {
  await fc.assert(
    fc.property(fecha, (dia) => {
      const lunes = weekBucketKey(dia);
      assert.equal(
        new Date(`${lunes}T00:00:00Z`).getUTCDay(),
        1,
        `${dia} cayó en la semana de ${lunes}, que no es lunes`,
      );
      const dias = diasEntre(lunes, dia);
      assert.ok(dias >= 0 && dias <= 6, `${dia} quedó a ${dias} días de su lunes ${lunes}`);
    }),
  );
});

test('propiedad: agrupar dos veces da lo mismo que una (el lunes es su propia semana)', async () => {
  await fc.assert(
    fc.property(fecha, (dia) => {
      const lunes = weekBucketKey(dia);
      assert.equal(weekBucketKey(lunes), lunes);
    }),
  );
});

// P&L de una operación en USD: un long que gana y un short que gana dan
// positivo; los que pierden, negativo. null = operación sin P&L cargado.
const pnl = fc.option(fc.integer({ min: -5_000, max: 5_000 }), { nil: null });
const operaciones = fc.array(fc.record({ pnl }), { maxLength: 30 });

test('propiedad: el profit factor es null solo cuando no hay pérdidas, y si no, nunca es negativo', async () => {
  await fc.assert(
    fc.property(operaciones, (ops) => {
      const pf = computeProfitFactor(ops);
      const hayPerdidas = ops.some((op) => (op.pnl ?? 0) < 0);
      assert.equal(pf === null, !hayPerdidas, `pf=${pf} con pérdidas=${hayPerdidas}`);
      if (pf !== null) assert.ok(pf >= 0, `profit factor negativo: ${pf}`);
    }),
  );
});

test('propiedad: operar el doble de contratos (todo el P&L × k) no cambia el profit factor ni el win rate', async () => {
  // Si cada operación se hubiera hecho con k veces los contratos, cada P&L se
  // multiplica por k: la relación ganancia/pérdida y el % de aciertos son los
  // mismos.
  await fc.assert(
    fc.property(operaciones, fc.integer({ min: 2, max: 10 }), (ops, k) => {
      const escaladas = ops.map((op) => ({ pnl: op.pnl === null ? null : op.pnl * k }));
      const pf = computeProfitFactor(ops);
      const pfEscalado = computeProfitFactor(escaladas);
      if (pf === null) assert.equal(pfEscalado, null);
      else assert.ok(Math.abs((pfEscalado as number) - pf) < 1e-9, `pf ${pf} pasó a ${pfEscalado} con ×${k}`);
      assert.equal(computeWinRatePct(escaladas), computeWinRatePct(ops));
    }),
  );
});

test('propiedad: el win rate es null sin operaciones con P&L, y si no, un entero entre 0 y 100', async () => {
  await fc.assert(
    fc.property(operaciones, (ops) => {
      const wr = computeWinRatePct(ops);
      const conPnl = ops.filter((op) => op.pnl !== null).length;
      if (conPnl === 0) return assert.equal(wr, null);
      assert.ok(wr !== null && Number.isInteger(wr) && wr >= 0 && wr <= 100, `esperaba 0..100, llegó ${wr}`);
    }),
  );
});
