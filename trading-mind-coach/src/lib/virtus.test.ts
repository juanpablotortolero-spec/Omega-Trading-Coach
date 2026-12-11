// Tests de los rangos Virtus. Por qué: cambiar un umbral cambia el rango que
// ya tienen los usuarios (CLAUDE.md, sección 12); si alguien lo toca sin
// querer, estos tests lo avisan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentStage, parseVirtusTotal, rankPenaltyMultiplier, stageBadges, stageProgressPct } from './virtus.ts';

test('los 5 rangos están en orden y con sus puntos mínimos', () => {
  assert.deepEqual(
    stageBadges.map((badge) => [badge.level, badge.minPoints]),
    [
      ['LOGOS', 0],
      ['ETHOS', 2500],
      ['PRAXIS', 7500],
      ['KAIROS', 17500],
      ['OMEGA', 37500],
    ],
  );
});

test('currentStage: cada rango empieza justo en su mínimo', () => {
  assert.equal(currentStage(0).level, 'LOGOS');
  assert.equal(currentStage(2499).level, 'LOGOS');
  assert.equal(currentStage(2500).level, 'ETHOS');
  assert.equal(currentStage(7500).level, 'PRAXIS');
  assert.equal(currentStage(17500).level, 'KAIROS');
  assert.equal(currentStage(37500).level, 'OMEGA');
  assert.equal(currentStage(1_000_000).level, 'OMEGA');
});

test('currentStage: puntos negativos se quedan en LOGOS', () => {
  assert.equal(currentStage(-100).level, 'LOGOS');
});

test('stageProgressPct: avance dentro del rango actual', () => {
  assert.equal(stageProgressPct(0), 0);
  assert.equal(stageProgressPct(1250), 50); // mitad de LOGOS (0 → 2500)
  assert.equal(stageProgressPct(5000), 50); // mitad de ETHOS (2500 → 7500)
  assert.equal(stageProgressPct(37500), 100); // OMEGA no tiene siguiente rango
});

test('rankPenaltyMultiplier: mayor rango, mayor castigo; nivel desconocido = 1', () => {
  assert.equal(rankPenaltyMultiplier('LOGOS'), 1);
  assert.equal(rankPenaltyMultiplier('OMEGA'), 1.7);
  assert.equal(rankPenaltyMultiplier('NO_EXISTE'), 1);
  const multipliers = stageBadges.map((badge) => rankPenaltyMultiplier(badge.level));
  assert.deepEqual(
    [...multipliers].sort((a, b) => a - b),
    multipliers,
  );
});

test('parseVirtusTotal: acepta número, texto y vacío; rechaza lo demás', () => {
  assert.equal(parseVirtusTotal(3000), 3000);
  assert.equal(parseVirtusTotal('3000'), 3000);
  assert.equal(parseVirtusTotal(-150), -150);
  assert.equal(parseVirtusTotal(null), 0);
  assert.equal(parseVirtusTotal(undefined), 0);
  assert.throws(() => parseVirtusTotal('abc'));
  assert.throws(() => parseVirtusTotal(12.5));
  assert.throws(() => parseVirtusTotal({ total: 1 }));
  assert.throws(() => parseVirtusTotal(''));
});
