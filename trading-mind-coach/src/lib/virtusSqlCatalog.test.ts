// Los puntos Virtus se validan en la base (supabase/sql/2026-12-08-validar-puntos-virtus*.sql)
// con valores copiados del código. Estos tests fallan si alguien cambia un
// valor en TypeScript y se olvida del SQL (o al revés): una diferencia haría
// que la base rechace el sellado o las medallas de usuarios reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHECK_COPY } from './missionCatalog.ts';
import { MEDAL_TIER_STEPS, MEDAL_TIER_XP } from './medals.ts';
import { rankPenaltyMultiplier, stageBadges } from './virtus.ts';

const sqlDir = new URL('../../supabase/sql/', import.meta.url);
const validarSql = readFileSync(new URL('2026-12-08-validar-puntos-virtus.sql', sqlDir), 'utf8');
const cerrarSql = readFileSync(new URL('2026-12-08-validar-puntos-virtus-cerrar.sql', sqlDir), 'utf8');

function sqlArray(source: string, variable: string): string[] {
  const match = source.match(new RegExp(`${variable}\\s+\\S+\\s*:=\\s*array\\[([^\\]]*)\\]`));
  assert.ok(match, `No encontré ${variable} en el SQL`);
  return match[1].split(',').map((value) => value.trim().replace(/^'|'$/g, ''));
}

test('medallas: nombres, XP y repeticiones acumuladas coinciden con medals.ts', () => {
  assert.deepEqual(
    sqlArray(validarSql, 'v_names'),
    MEDAL_TIER_STEPS.map((step) => step.name),
  );
  assert.deepEqual(
    sqlArray(validarSql, 'v_xp').map(Number),
    MEDAL_TIER_STEPS.map((step) => MEDAL_TIER_XP[step.name]),
  );
  let accumulated = 0;
  const cumulative = MEDAL_TIER_STEPS.map((step) => (accumulated += step.needed));
  assert.deepEqual(sqlArray(validarSql, 'v_needed').map(Number), cumulative);
});

test('multiplicadores de penalización: Carga del Rango × Tilt coinciden con virtus.ts', () => {
  const match = validarSql.match(/else array\[([^\]]*)\]::numeric\[\]/);
  assert.ok(match, 'No encontré los multiplicadores negativos en el SQL');
  const sqlMultipliers = match[1]
    .split(',')
    .map(Number)
    .sort((a, b) => a - b);

  const fromCode = stageBadges
    .map((stage) => rankPenaltyMultiplier(stage.level))
    .flatMap((rank) => [rank, rank * 1.5])
    .map((value) => Math.round(value * 1000) / 1000)
    .sort((a, b) => a - b);
  assert.deepEqual(sqlMultipliers, fromCode);
});

test('misiones deterministas: ninguna da más XP que el tope de la base (20)', () => {
  const maxXp = Math.max(...Object.values(CHECK_COPY).map((copy) => copy.missionXp));
  assert.ok(maxXp <= 20, `missionXp máximo ${maxXp} supera el tope del SQL`);
  assert.match(cerrarSql, /new\.reward_xp > 20/);
  assert.match(validarSql, /least\(greatest\(v_mission\.reward_xp, 0\), 20\)/);
});
