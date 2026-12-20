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

// Decisión de Ricardo (20/12/2026, #75): el primer intento deja una marca de
// sello pendiente; mientras exista, la Fase 3 no se edita y el reintento usa lo mismo.
import { isFinalSealPending, isPhase3Locked, virtusTotalBeforeSession } from './finalSeal.ts';

test('el sello queda pendiente cuando hay seal_started_at y todavía no sealed_at', () => {
  assert.equal(isFinalSealPending({ seal_started_at: '2026-12-20T15:00:00Z', sealed_at: null }), true);
  assert.equal(isFinalSealPending({ seal_started_at: null, sealed_at: null }), false);
  assert.equal(isFinalSealPending({ seal_started_at: '2026-12-20T15:00:00Z', sealed_at: '2026-12-20T15:00:05Z' }), false);
});

test('la Fase 3 se bloquea sellada, sellándose o con un sello pendiente', () => {
  const abierta = { seal_started_at: null, sealed_at: null };
  assert.equal(isPhase3Locked(abierta, false), false);
  assert.equal(isPhase3Locked(abierta, true), true);
  assert.equal(isPhase3Locked({ seal_started_at: '2026-12-20T15:00:00Z', sealed_at: null }, false), true);
  assert.equal(isPhase3Locked({ seal_started_at: null, sealed_at: '2026-12-20T15:00:05Z' }, false), true);
});

test('con un sello pendiente, el total de antes de la sesión descuenta los puntos ya guardados de este día', () => {
  // Total 7.600 (rango PRAXIS) con 300 puntos de hoy ya guardados: antes de hoy eran 7.300 (ETHOS).
  assert.equal(virtusTotalBeforeSession({ totalNow: 7600, savedForThisEntry: 300, sealPending: true }), 7300);
  // Penalizaciones también cuentan: −50 guardados suben el total de antes.
  assert.equal(virtusTotalBeforeSession({ totalNow: 2450, savedForThisEntry: -50, sealPending: true }), 2500);
});

test('sin sello pendiente, el total de antes de la sesión es el total actual (como hasta ahora)', () => {
  assert.equal(virtusTotalBeforeSession({ totalNow: 7600, savedForThisEntry: 300, sealPending: false }), 7600);
});
