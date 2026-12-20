import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFinalSeal } from './finalSeal.ts';

// Contraejemplo de TLA-ts (#75): sealed_at se guardaba en el primer paso; si
// después fallaba Virtus/misiones/quiz (o el usuario recargaba), el día quedaba
// sellado sin puntos y sin forma de reintentar.

function pasosFalsos(opciones: { fallaGuardar?: boolean; fallaSesion?: boolean } = {}) {
  const llamadas: string[] = [];
  return {
    llamadas,
    pasos: {
      saveEntry: async (sealed: boolean) => {
        llamadas.push(sealed ? 'guardar sellado' : 'guardar sin sellar');
        if (opciones.fallaGuardar && !sealed) throw new Error('sin red');
        return 'entrada-1';
      },
      persistSession: async (entryId: string) => {
        llamadas.push(`sesión ${entryId}`);
        if (opciones.fallaSesion) throw new Error('Puntos Virtus no válidos');
      },
    },
  };
}

test('guarda la entrada sin sellar, después la sesión y recién al final la marca de sellado', async () => {
  const { llamadas, pasos } = pasosFalsos();
  assert.equal(await runFinalSeal(pasos), 'entrada-1');
  assert.deepEqual(llamadas, ['guardar sin sellar', 'sesión entrada-1', 'guardar sellado']);
});

test('si falla guardar la sesión (Virtus, misiones, quiz), la entrada no queda sellada', async () => {
  const { llamadas, pasos } = pasosFalsos({ fallaSesion: true });
  await assert.rejects(runFinalSeal(pasos), /Puntos Virtus no válidos/);
  assert.deepEqual(llamadas, ['guardar sin sellar', 'sesión entrada-1']);
});

test('si falla el primer guardado, no sigue con nada más', async () => {
  const { llamadas, pasos } = pasosFalsos({ fallaGuardar: true });
  await assert.rejects(runFinalSeal(pasos), /sin red/);
  assert.deepEqual(llamadas, ['guardar sin sellar']);
});
