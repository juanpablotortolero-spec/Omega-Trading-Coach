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

// Promesa que el test cumple a mano, para controlar cuándo responde «Supabase».
function diferida<T>() {
  let cumplir!: (valor: T) => void;
  const promesa = new Promise<T>((resolve) => {
    cumplir = resolve;
  });
  return { promesa, cumplir };
}

// Contraejemplo de TLA-ts (#75): A pide, se guarda un cambio, B pide antes de
// que A reciba respuesta. Sin forget(), B recibía la lectura de A, anterior al cambio.
test('después de forget(), un pedido nuevo consulta otra vez aunque haya una consulta vieja en vuelo', async () => {
  const respuestas = [diferida<string>(), diferida<string>()];
  let n = 0;
  const compartida = shareInFlight(() => respuestas[n++].promesa);
  const a = compartida();
  compartida.forget();
  const b = compartida();
  respuestas[0].cumplir('antes del cambio');
  respuestas[1].cumplir('después del cambio');
  assert.equal(await a, 'antes del cambio');
  assert.equal(await b, 'después del cambio');
  assert.equal(n, 2);
});

test('la consulta vieja, al terminar, no borra la consulta nueva que la reemplazó', async () => {
  const respuestas = [diferida<string>(), diferida<string>()];
  let n = 0;
  const compartida = shareInFlight(() => respuestas[n++].promesa);
  const a = compartida();
  compartida.forget();
  const b = compartida();
  respuestas[0].cumplir('vieja');
  await a;
  // b sigue en vuelo: un tercer pedido tiene que compartirla, no lanzar otra consulta.
  const c = compartida();
  respuestas[1].cumplir('nueva');
  assert.equal(await c, await b);
  assert.equal(n, 2);
});

// Con reuseMs el resultado sirve un rato más (issue #62): la puerta de la app
// pide el Manual y el Dashboard lo vuelve a pedir un instante después.
function relojFalso(inicio = 1_000) {
  let ahora = inicio;
  return { now: () => ahora, avanzar: (ms: number) => (ahora += ms) };
}

test('con reuseMs, un pedido dentro del plazo reutiliza el resultado y uno justo al cumplirse vuelve a llamar', async () => {
  const reloj = relojFalso();
  const { llamadas, fn } = contador(async (clave) => clave);
  const compartida = shareInFlight(fn, { reuseMs: 5_000, now: reloj.now });
  await compartida('ana');
  reloj.avanzar(4_999);
  assert.equal(await compartida('ana'), 'ana');
  assert.deepEqual(llamadas, ['ana']);
  reloj.avanzar(1);
  await compartida('ana');
  assert.deepEqual(llamadas, ['ana', 'ana']);
});

test('con reuseMs, el plazo cuenta desde que llega la respuesta y es por clave', async () => {
  const reloj = relojFalso();
  const { llamadas, fn } = contador(async (clave) => {
    reloj.avanzar(20_000);
    return clave;
  });
  const compartida = shareInFlight(fn, { reuseMs: 5_000, now: reloj.now });
  await compartida('ana');
  await compartida('ana');
  await compartida('beto');
  assert.deepEqual(llamadas, ['ana', 'beto']);
});

test('con reuseMs, forget() también suelta el resultado guardado', async () => {
  const { llamadas, fn } = contador(async (clave) => clave);
  const compartida = shareInFlight(fn, { reuseMs: 5_000 });
  await compartida('ana');
  compartida.forget();
  await compartida('ana');
  assert.deepEqual(llamadas, ['ana', 'ana']);
});

test('con reuseMs, una lectura que empezó antes de forget() y termina después no queda guardada', async () => {
  const pendientes: ((valor: string) => void)[] = [];
  const compartida = shareInFlight(() => new Promise<string>((resolve) => pendientes.push(resolve)), {
    reuseMs: 5_000,
  });
  const vieja = compartida();
  compartida.forget();
  pendientes[0]('plan viejo');
  assert.equal(await vieja, 'plan viejo');
  const nueva = compartida();
  assert.equal(pendientes.length, 2);
  pendientes[1]('plan nuevo');
  assert.equal(await nueva, 'plan nuevo');
});

test('con reuseMs, un error no queda guardado', async () => {
  let fallar = true;
  const { llamadas, fn } = contador(async () => {
    if (fallar) throw new Error('sin red');
    return 'ok';
  });
  const compartida = shareInFlight(fn, { reuseMs: 5_000 });
  await assert.rejects(compartida('ana'));
  fallar = false;
  assert.equal(await compartida('ana'), 'ok');
  assert.deepEqual(llamadas, ['ana', 'ana']);
});
