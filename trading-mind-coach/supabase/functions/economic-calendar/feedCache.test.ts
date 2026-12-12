// Tests de la caché del feed de ForexFactory (Edge Function economic-calendar).
// Corren con `deno test` (paso 7 de docs/PIRAMIDE_TESTING.md): sin red, con una
// descarga falsa y un reloj que se adelanta a mano.
import assert from 'node:assert/strict';
import {
  createFeedCache,
  downloadFeed,
  FEED_FRESH_MS,
  FEED_RETRY_MS,
  FEED_STALE_MAX_MS,
  readPublicKey,
} from './feedCache.ts';

const MINUTE = 60 * 1000;

/** Descarga falsa: devuelve las respuestas en orden y cuenta las llamadas. */
function fakeDownloads(results: (string | Error)[]) {
  let calls = 0;
  const download = () => {
    const result = results[Math.min(calls, results.length - 1)];
    calls += 1;
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  };
  return { download, calls: () => calls };
}

function fakeClock(start = 1_000_000) {
  let current = start;
  return { now: () => current, advance: (ms: number) => (current += ms) };
}

Deno.test('createFeedCache: durante 10 minutos responde con la copia sin volver a descargar', async () => {
  const feed = fakeDownloads(['[1]', '[2]']);
  const clock = fakeClock();
  const cache = createFeedCache({ download: feed.download, now: clock.now });

  assert.equal(await cache.load(), '[1]');
  clock.advance(FEED_FRESH_MS - 1);
  assert.equal(await cache.load(), '[1]');
  assert.equal(feed.calls(), 1);

  clock.advance(1); // 10 minutos justos: ya no está fresca
  assert.equal(await cache.load(), '[2]');
  assert.equal(feed.calls(), 2);
});

Deno.test('createFeedCache: pedidos simultáneos comparten una sola descarga', async () => {
  const feed = fakeDownloads(['[1]']);
  const cache = createFeedCache({ download: feed.download, now: fakeClock().now });
  const bodies = await Promise.all([cache.load(), cache.load(), cache.load()]);
  assert.deepEqual(bodies, ['[1]', '[1]', '[1]']);
  assert.equal(feed.calls(), 1);
});

Deno.test(
  'createFeedCache: si el feed falla usa la copia de menos de 6 horas y espera 1 minuto para reintentar',
  async () => {
    const feed = fakeDownloads(['[1]', new Error('429'), '[3]']);
    const clock = fakeClock();
    const fallbacks: unknown[] = [];
    const cache = createFeedCache({
      download: feed.download,
      now: clock.now,
      onStaleFallback: (e) => fallbacks.push(e),
    });

    await cache.load();
    clock.advance(FEED_FRESH_MS);
    assert.equal(await cache.load(), '[1]'); // falló: copia guardada
    assert.equal(fallbacks.length, 1);

    clock.advance(FEED_RETRY_MS - 1);
    assert.equal(await cache.load(), '[1]'); // dentro del minuto: ni lo intenta
    assert.equal(feed.calls(), 2);

    clock.advance(1);
    assert.equal(await cache.load(), '[3]'); // pasó el minuto: reintenta y se recupera
    assert.equal(feed.calls(), 3);
  },
);

Deno.test('createFeedCache: con la copia de más de 6 horas, el error llega al usuario', async () => {
  const feed = fakeDownloads(['[1]', new Error('caído')]);
  const clock = fakeClock();
  const cache = createFeedCache({ download: feed.download, now: clock.now });

  await cache.load();
  clock.advance(FEED_STALE_MAX_MS);
  await assert.rejects(cache.load(), /caído/);
});

Deno.test(
  'createFeedCache: sin copia guardada, el primer fallo es un error y el siguiente pedido reintenta',
  async () => {
    const feed = fakeDownloads([new Error('caído'), '[2]']);
    const clock = fakeClock();
    const cache = createFeedCache({ download: feed.download, now: clock.now });

    await assert.rejects(cache.load(), /caído/);
    clock.advance(MINUTE / 2);
    // Sin copia no hay nada que servir: no espera el minuto de reintento.
    assert.equal(await cache.load(), '[2]');
  },
);

const response = (body: string, status = 200) => Promise.resolve(new Response(body, { status }));

Deno.test('downloadFeed: devuelve la lista como texto JSON', async () => {
  const body = await downloadFeed('https://feed.test', () => response('[{"title":"CPI m/m"}]'));
  assert.deepEqual(JSON.parse(body), [{ title: 'CPI m/m' }]);
});

Deno.test('downloadFeed: falla con un estado HTTP de error o si no es una lista', async () => {
  await assert.rejects(
    downloadFeed('https://feed.test', () => response('', 429)),
    /respondió 429/,
  );
  await assert.rejects(
    downloadFeed('https://feed.test', () => response('{"error":"limit"}')),
    /no devolvió una lista/,
  );
  await assert.rejects(downloadFeed('https://feed.test', () => response('<html>')));
});

Deno.test('downloadFeed: corta la descarga que no responde', async () => {
  // El temporizador de AbortSignal.timeout no mantiene vivo el proceso: este
  // otro sí, hasta que termina el test (si no, el runner corta antes del aborto).
  const keepAlive = setTimeout(() => {}, 5000);
  const hanging = (_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    });
  try {
    await assert.rejects(
      downloadFeed('https://feed.test', hanging, 20),
      (error: Error) => error.name === 'TimeoutError',
    );
  } finally {
    clearTimeout(keepAlive);
  }
});

Deno.test('readPublicKey: prefiere la clave publishable nueva y cae a las heredadas', () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  assert.equal(
    readPublicKey(env({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"pk_nueva"}', SUPABASE_ANON_KEY: 'anon' })),
    'pk_nueva',
  );
  assert.equal(readPublicKey(env({ SUPABASE_PUBLISHABLE_KEYS: '{"otra":"pk_otra"}' })), 'pk_otra');
  assert.equal(readPublicKey(env({ SUPABASE_PUBLISHABLE_KEYS: 'no es json', SUPABASE_ANON_KEY: 'anon' })), 'anon');
  assert.equal(readPublicKey(env({ SUPABASE_PUBLISHABLE_KEY: 'pk_sola', SUPABASE_ANON_KEY: 'anon' })), 'pk_sola');
  assert.throws(() => readPublicKey(env({})), /Falta la clave pública/);
});
