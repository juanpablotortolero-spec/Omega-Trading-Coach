// Tests de propiedades de los rangos de Virtus (ver la explicación en
// risk.propiedades.test.ts). Los ejemplos fijos están en virtus.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { currentStage, stageBadges, stageProgressPct } from './virtus.ts';

const puntos = fc.integer({ min: 0, max: 100_000 });

test('propiedad: con más puntos nunca se baja de rango', async () => {
  await fc.assert(
    fc.property(puntos, fc.integer({ min: 0, max: 50_000 }), (antes, ganados) => {
      const rangoAntes = stageBadges.indexOf(currentStage(antes));
      const rangoDespues = stageBadges.indexOf(currentStage(antes + ganados));
      assert.ok(
        rangoDespues >= rangoAntes,
        `${antes} pts daba ${stageBadges[rangoAntes].level} y ${antes + ganados} pts da ${stageBadges[rangoDespues].level}`,
      );
    }),
  );
});

test('propiedad: el rango es el más alto cuyo mínimo ya se alcanzó', async () => {
  await fc.assert(
    fc.property(puntos, (total) => {
      const rango = currentStage(total);
      const siguiente = stageBadges[stageBadges.indexOf(rango) + 1];
      assert.ok(total >= rango.minPoints, `${total} pts no alcanza el mínimo de ${rango.level}`);
      if (siguiente) assert.ok(total < siguiente.minPoints, `${total} pts ya alcanza ${siguiente.level}`);
    }),
  );
});

test('propiedad: el avance dentro del rango es un entero entre 0 y 100', async () => {
  await fc.assert(
    fc.property(puntos, (total) => {
      const pct = stageProgressPct(total);
      assert.ok(Number.isInteger(pct) && pct >= 0 && pct <= 100, `esperaba 0..100, llegó ${pct}`);
    }),
  );
});
