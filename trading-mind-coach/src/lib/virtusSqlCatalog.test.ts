// Los puntos Virtus se validan en la base (supabase/sql/2026-12-08-validar-puntos-virtus*.sql)
// con valores copiados del código. Estos tests fallan si alguien cambia un
// valor en TypeScript y se olvida del SQL (o al revés): una diferencia haría
// que la base rechace el sellado o las medallas de usuarios reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CHECK_COPY } from './missionCatalog.ts';
import { MEDAL_TIER_STEPS, MEDAL_TIER_XP } from './medals.ts';
import { rankPenaltyMultiplier, stageBadges } from './virtus.ts';

const sqlDir = new URL('../../supabase/sql/', import.meta.url);

// En Windows, git con core.autocrlf descarga los archivos con CRLF y las
// expresiones de abajo esperan "\n": se normaliza para que el test dé lo
// mismo en cualquier computador que en el CI.
function readText(url: URL): string {
  return readFileSync(url, 'utf8').replace(/\r\n/g, '\n');
}
const validarSql = readText(new URL('2026-12-08-validar-puntos-virtus.sql', sqlDir));
const cerrarSql = readText(new URL('2026-12-08-validar-puntos-virtus-cerrar.sql', sqlDir));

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

// El acceso a datos (api.ts y sus módulos en api/) no se puede importar en
// node --test (crea el cliente de Supabase), así que se lee como texto para
// comparar sus catálogos con el SQL. Se leen todos los módulos para que el test
// siga encontrando cada catálogo aunque cambie de archivo.
const apiDir = new URL('./api/', import.meta.url);
const apiSource = [
  new URL('./api.ts', import.meta.url),
  ...readdirSync(apiDir)
    .filter((file) => file.endsWith('.ts'))
    .sort()
    .map((file) => new URL(file, apiDir)),
]
  .map(readText)
  .join('\n');

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  assert.ok(start >= 0, `No encontré ${name}`);
  const end = source.indexOf('\n}\n', start);
  return source.slice(start, end);
}

test('sellado: etiquetas y puntos base de computeVirtusEventsV2 coinciden con el SQL', () => {
  const body = functionBody(apiSource, 'computeVirtusEventsV2');
  const fromCode = [...body.matchAll(/label: '([A-Z_]+)', points: (-?\d+)/g)]
    .map(([, label, points]) => `${label}=${points}`)
    .sort();
  const fromSql = [...validarSql.matchAll(/when '([A-Z_]+)' then (-?\d+)\n/g)]
    .filter(([, label]) => label !== 'WEEKLY_CLEAN_WEEK' && label !== 'WEEKLY_FULL_WEEK')
    .map(([, label, points]) => `${label}=${points}`)
    .sort();
  assert.equal(fromCode.length, 18);
  assert.deepEqual(fromSql, fromCode);
});

test('misiones deterministas: títulos y XP de CHECK_COPY coinciden con el SQL', () => {
  const fromSql = [...validarSql.matchAll(/when '([^']+)' then (\d+)\n/g)]
    .filter(([, title]) => !/^[A-Z_]+$/.test(title))
    .map(([, title, xp]) => `${title}=${xp}`)
    .sort();
  const fromCode = Object.values(CHECK_COPY)
    .map((copy) => `${copy.missionTask}=${copy.missionXp}`)
    .sort();
  assert.deepEqual(fromSql, [...new Set(fromCode)]);
});

test('misiones deterministas: la parte 2 solo deja crear misiones del catálogo', () => {
  assert.match(cerrarSql, /new\.reward_xp is distinct from public\.ai_mission_catalog_xp\(new\.title\)/);
});

test('quiz y emociones: claves del quiz y emociones constructivas coinciden con el SQL', () => {
  const quizBlock = apiSource.slice(apiSource.indexOf('export const postMarketQuizQuestions'));
  const quizKeys = [...quizBlock.slice(0, quizBlock.indexOf('];')).matchAll(/key: '([a-z_]+)'/g)].map(([, key]) => key);
  const sqlQuizKeys = validarSql
    .match(/from unnest\(array\[([^\]]*)\]\) as q\(k\)/)?.[1]
    .split(',')
    .map((key) => key.trim().replace(/^'|'$/g, ''));
  assert.deepEqual(sqlQuizKeys, quizKeys);

  const codeEmotions = apiSource.match(/constructiveEmotionsSet = new Set\(\[([^\]]*)\]\)/)?.[1];
  const sqlEmotions = validarSql.match(/where e in \(([^)]*)\)/)?.[1];
  assert.equal(sqlEmotions, codeEmotions);
});

test('misiones semanales: claves y puntos coinciden con el SQL', () => {
  const block = apiSource.slice(apiSource.indexOf('export const weeklyMissionDefinitions'));
  const fromCode = [...block.matchAll(/key: '(WEEKLY_[A-Z_]+)',[\s\S]*?points: (\d+)/g)]
    .slice(0, 2)
    .map(([, key, points]) => `${key}=${points}`);
  for (const entry of fromCode) {
    const [key, points] = entry.split('=');
    assert.match(validarSql, new RegExp(`when '${key}' then ${points}\\n`));
  }
  assert.equal(fromCode.length, 2);
});

// Lee el archivo de 2026-12-11 por nombre: si otro .sql posterior redefine
// virtus_stage_for_points, hay que apuntar este test al archivo nuevo.
test('rangos: los umbrales de virtus_stage_for_points coinciden con stageBadges', () => {
  const rangoSql = readText(new URL('2026-12-11-rango-virtus-unico.sql', sqlDir));
  const body = rangoSql.slice(rangoSql.indexOf('function public.virtus_stage_for_points'));
  const sqlStages = [...body.slice(0, body.indexOf('end;')).matchAll(/when p_points >= (\d+) then '([A-Z]+)'/g)]
    .map(([, points, level]) => [level, Number(points)])
    .reverse();
  const fromCode = stageBadges.filter((badge) => badge.minPoints > 0).map((badge) => [badge.level, badge.minPoints]);
  assert.deepEqual(sqlStages, fromCode);
  assert.match(body, new RegExp(`else '${stageBadges[0].level}'`));
});
