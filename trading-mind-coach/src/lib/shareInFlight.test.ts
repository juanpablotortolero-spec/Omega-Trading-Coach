import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareInFlight } from './shareInFlight.ts';

function contador<T>(respuesta: (clave: string) => Promise<T>) {
  const llamadas: string[] = [];
  const fn = (clave: string) => {
    llamadas.push(clave);
    return respuesta(clave);
  };
  return { llamadas, fn };
}

test('dos pedidos simultáneos con la misma clave hacen una sola llamada y reciben lo mismo', async () => {
  const { llamadas, fn } = contador(async (clave) => ({ clave }));
  const compartida = shareInFlight(fn);
  const [a, b] = await Promise.all([compartida('ana'), compartida('ana')]);
  assert.deepEqual(llamadas, ['ana']);
  assert.equal(a, b);
});

test('claves distintas no se comparten', async () => {
  const { llamadas, fn } = contador(async (clave) => clave);
  const compartida = shareInFlight(fn);
  await Promise.all([compartida('ana'), compartida('beto')]);
  assert.deepEqual(llamadas, ['ana', 'beto']);
});

test('cuando la llamada termina, el siguiente pedido vuelve a llamar (no guarda resultados viejos)', async () => {
  const { llamadas, fn } = contador(async (clave) => clave);
  const compartida = shareInFlight(fn);
  await compartida('ana');
  await compartida('ana');
  assert.deepEqual(llamadas, ['ana', 'ana']);
});

test('un error llega a todos los que esperaban y no queda guardado', async () => {
  let fallar = true;
  const { llamadas, fn } = contador(async () => {
    if (fallar) throw new Error('sin red');
    return 'ok';
  });
  const compartida = shareInFlight(fn);
  const resultados = await Promise.allSettled([compartida('ana'), compartida('ana')]);
  assert.deepEqual(
    resultados.map((r) => r.status),
    ['rejected', 'rejected'],
  );
  fallar = false;
  assert.equal(await compartida('ana'), 'ok');
  assert.deepEqual(llamadas, ['ana', 'ana']);
});

test('la clave puede armarse con varios argumentos', async () => {
  const llamadas: string[] = [];
  const compartida = shareInFlight(
    async (usuario: string, fecha: string) => {
      llamadas.push(`${usuario}|${fecha}`);
      return fecha;
    },
    (usuario, fecha) => `${usuario}|${fecha}`,
  );
  await Promise.all([
    compartida('ana', '2026-12-17'),
    compartida('ana', '2026-12-17'),
    compartida('ana', '2026-12-18'),
  ]);
  assert.deepEqual(llamadas, ['ana|2026-12-17', 'ana|2026-12-18']);
});
