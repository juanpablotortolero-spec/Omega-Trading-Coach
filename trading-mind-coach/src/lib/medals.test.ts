// Tests del progreso de medallas (Museo y Logros). El contador se reinicia al
// subir de medalla: Plata pide 15 repeticiones MÁS después de Bronce, no 15 en total.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMedalProgress, MEDAL_TIER_STEPS, MEDAL_TIER_XP } from './medals.ts';

test('getMedalProgress: sin repeticiones no hay medalla y la próxima es Bronce', () => {
  assert.deepEqual(getMedalProgress(0), {
    tierIndex: -1,
    tierName: null,
    countInTier: 0,
    neededForNext: 1,
    nextTierName: 'Bronce',
    maxed: false,
  });
});

test('getMedalProgress: la primera repetición da Bronce y empieza el tramo de Plata', () => {
  const progress = getMedalProgress(1);
  assert.equal(progress.tierName, 'Bronce');
  assert.equal(progress.countInTier, 0);
  assert.equal(progress.neededForNext, 15);
  assert.equal(progress.nextTierName, 'Plata');
});

test('getMedalProgress: el contador se reinicia en cada medalla', () => {
  // 1 (Bronce) + 15 (Plata) = 16: Plata recién alcanzada, 0 en el tramo de Oro.
  assert.equal(getMedalProgress(15).tierName, 'Bronce');
  assert.equal(getMedalProgress(15).countInTier, 14);
  assert.equal(getMedalProgress(16).tierName, 'Plata');
  assert.equal(getMedalProgress(16).countInTier, 0);
  // 16 + 50 = 66 para Oro; con 40 está en Plata con 24 de 50.
  const midway = getMedalProgress(40);
  assert.equal(midway.tierName, 'Plata');
  assert.equal(midway.countInTier, 24);
  assert.equal(midway.neededForNext, 50);
});

test('getMedalProgress: Esmeralda es la última y lo que sobra queda en el tramo', () => {
  const total = MEDAL_TIER_STEPS.reduce((sum, step) => sum + step.needed, 0); // 1.916
  assert.equal(total, 1916);
  assert.deepEqual(getMedalProgress(total), {
    tierIndex: MEDAL_TIER_STEPS.length - 1,
    tierName: 'Esmeralda',
    countInTier: 0,
    neededForNext: null,
    nextTierName: null,
    maxed: true,
  });
  assert.equal(getMedalProgress(total + 30).countInTier, 30);
  assert.equal(getMedalProgress(total - 1).tierName, 'Rubí');
});

test('getMedalProgress: un conteo negativo se trata como 0', () => {
  assert.equal(getMedalProgress(-5).tierIndex, -1);
  assert.equal(getMedalProgress(-5).countInTier, 0);
});

test('cada medalla más alta da más XP', () => {
  const xp = MEDAL_TIER_STEPS.map((step) => MEDAL_TIER_XP[step.name]);
  xp.slice(1).forEach((value, i) =>
    assert.ok(value > xp[i], `${MEDAL_TIER_STEPS[i + 1].name} da más XP que ${MEDAL_TIER_STEPS[i].name}`),
  );
});
