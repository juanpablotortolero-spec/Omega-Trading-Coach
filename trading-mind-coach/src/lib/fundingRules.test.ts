// Tests de las reglas de las cuentas de fondeo cargadas a mano (Conexiones,
// Gestor de Riesgo e Historial). Cuenta de ejemplo: 50.000 de saldo inicial,
// MLL en 48.000 y meta en 53.000.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countTradingDaysByAccount,
  fundingProfitProgress,
  fundingSliderPositions,
  parseBalanceInput,
  parsePayoutAmount,
  recentDeltaPct,
  summarizeFundingStatuses,
  validateFundingAccountInput,
} from './fundingRules.ts';

const cuenta = { startingBalance: 50000, currentBalance: 50000, profitTarget: 53000, drawdownLimit: 48000 };

test('fundingSliderPositions: el MLL es 0 %, la meta 100 % y el inicio queda en medio', () => {
  // Rango total: 53.000 - 48.000 = 5.000. El inicio está a 2.000 del MLL: 40 %.
  assert.deepEqual(fundingSliderPositions(cuenta), { startPct: 40, currentPct: 40 });
  assert.deepEqual(fundingSliderPositions({ ...cuenta, currentBalance: 51000 }), { startPct: 40, currentPct: 60 });
  assert.deepEqual(fundingSliderPositions({ ...cuenta, currentBalance: 48000 }), { startPct: 40, currentPct: 0 });
});

test('fundingSliderPositions: fuera del rango se queda en los bordes', () => {
  assert.equal(fundingSliderPositions({ ...cuenta, currentBalance: 47000 }).currentPct, 0); // quemada
  assert.equal(fundingSliderPositions({ ...cuenta, currentBalance: 55000 }).currentPct, 100); // pasó la meta
});

test('fundingSliderPositions: meta igual al MLL no rompe la barra', () => {
  // Rango 0: la división da Infinity o NaN; la barra debe quedar en 0, no en NaN.
  assert.deepEqual(fundingSliderPositions({ ...cuenta, profitTarget: 48000 }), { startPct: 0, currentPct: 0 });
});

test('fundingProfitProgress: ganancia hecha y ganancia que pide la meta', () => {
  assert.deepEqual(fundingProfitProgress({ ...cuenta, currentBalance: 51250 }), { earned: 1250, goal: 3000 });
  assert.deepEqual(fundingProfitProgress({ ...cuenta, currentBalance: 49500 }), { earned: -500, goal: 3000 });
});

test('summarizeFundingStatuses: cuenta cada estado y el total', () => {
  assert.deepEqual(summarizeFundingStatuses(['active', 'active', 'passed', 'breached', 'inactive', 'breached']), {
    used: 6,
    passed: 1,
    breached: 2,
    active: 2,
    inactive: 1,
  });
  assert.deepEqual(summarizeFundingStatuses([]), { used: 0, passed: 0, breached: 0, active: 0, inactive: 0 });
});

test('countTradingDaysByAccount: días de journal distintos por cuenta', () => {
  const days = countTradingDaysByAccount([
    { accountId: 'a', entryDate: '2026-12-01' },
    { accountId: 'a', entryDate: '2026-12-01' }, // mismo día dos veces: cuenta una
    { accountId: 'a', entryDate: '2026-12-02' },
    { accountId: 'b', entryDate: '2026-12-02' },
    { accountId: 'b', entryDate: null }, // journal borrado o sin fecha: no cuenta
  ]);
  assert.equal(days.get('a'), 2);
  assert.equal(days.get('b'), 1);
  assert.equal(days.get('c'), undefined);
});

test('recentDeltaPct: variación de la semana en % del saldo inicial, con un decimal', () => {
  assert.equal(recentDeltaPct(750, 50000), 1.5);
  assert.equal(recentDeltaPct(-333, 50000), -0.7);
  assert.equal(recentDeltaPct(undefined, 50000), null); // sin movimientos
  assert.equal(recentDeltaPct(500, 0), null); // sin saldo inicial no hay %
});

const formularioValido = {
  accountName: ' LUCIDPRO 50K ',
  startingBalance: '50000',
  profitTarget: '53000',
  drawdownLimit: '48000',
  dailyLossLimit: '',
};

test('validateFundingAccountInput: acepta una cuenta bien cargada y limpia el nombre', () => {
  assert.deepEqual(validateFundingAccountInput(formularioValido), {
    ok: true,
    value: {
      accountName: 'LUCIDPRO 50K',
      startingBalance: 50000,
      profitTarget: 53000,
      drawdownLimit: 48000,
      dailyLossLimit: null,
    },
  });
  const conDll = validateFundingAccountInput({ ...formularioValido, dailyLossLimit: '1000' });
  assert.equal(conDll.ok && conDll.value.dailyLossLimit, 1000);
});

test('validateFundingAccountInput: un número vacío no se toma como 0', () => {
  // Number('') es 0: sin esta regla una cuenta sin saldo inicial se guardaba con 0.
  assert.equal(validateFundingAccountInput({ ...formularioValido, startingBalance: '' }).ok, false);
  assert.equal(validateFundingAccountInput({ ...formularioValido, profitTarget: '  ' }).ok, false);
  assert.equal(validateFundingAccountInput({ ...formularioValido, drawdownLimit: 'abc' }).ok, false);
  assert.equal(validateFundingAccountInput({ ...formularioValido, accountName: '   ' }).ok, false);
});

test('validateFundingAccountInput: el MLL va debajo del saldo inicial y la meta encima', () => {
  const mllArriba = validateFundingAccountInput({ ...formularioValido, drawdownLimit: '50000' });
  assert.equal(mllArriba.ok, false);
  const metaAbajo = validateFundingAccountInput({ ...formularioValido, profitTarget: '50000' });
  assert.equal(metaAbajo.ok, false);
  assert.equal(
    validateFundingAccountInput({ ...formularioValido, startingBalance: '0', drawdownLimit: '-2000' }).ok,
    false,
  );
});

test('validateFundingAccountInput: el Daily Loss Limit, si se carga, es positivo', () => {
  assert.equal(validateFundingAccountInput({ ...formularioValido, dailyLossLimit: '0' }).ok, false);
  assert.equal(validateFundingAccountInput({ ...formularioValido, dailyLossLimit: '-500' }).ok, false);
  assert.equal(validateFundingAccountInput({ ...formularioValido, dailyLossLimit: 'mil' }).ok, false);
});

test('parseBalanceInput: número válido o null (nunca 0 por un campo vacío)', () => {
  assert.equal(parseBalanceInput('49250.5'), 49250.5);
  assert.equal(parseBalanceInput(' 0 '), 0); // un 0 escrito a mano es un saldo válido
  assert.equal(parseBalanceInput(''), null);
  assert.equal(parseBalanceInput('   '), null);
  assert.equal(parseBalanceInput('abc'), null);
});

test('parsePayoutAmount: solo montos mayores que 0', () => {
  assert.equal(parsePayoutAmount('1500'), 1500);
  assert.equal(parsePayoutAmount('0'), null);
  assert.equal(parsePayoutAmount('-200'), null);
  assert.equal(parsePayoutAmount(''), null);
});
