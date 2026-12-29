# Testing en Omega Trading Coach

Qué se comprueba, cómo y qué falta. Las reglas generales están en [CLAUDE.md](../CLAUDE.md) (sección 13).

## Comandos (desde `trading-mind-coach/`)

| Comando | Qué hace | Efectos |
|---|---|---|
| `npm run typecheck` | Revisa los tipos de TypeScript (`tsc -b`). | Ninguno |
| `npm run lint` | ESLint sobre `src/`. Meta: **0 errores**; los avisos viejos se corrigen cuando una tarea toca ese archivo. | Ninguno |
| `npm test` | Tests de `src/lib/*.test.ts` con el test runner de Node (`node --test`), incluidos los de propiedades (fast-check, con semilla fija). `FC_SEED=123 npm test` o `FC_SEED=random npm test` prueba otros casos generados. | Ninguno: no tocan Supabase ni la red |
| `npm run build` | Tipos + build de Vite. | Ninguno |
| `npm run size` | Después de `build`: falla si el JS inicial (suma), un archivo con `lazy()` o el CSS pasan su tope en gzip ([abajo](#tamaño-del-build-y-lighthouse)). | Ninguno |
| `npm run format -- <archivo>` | Formatea con Prettier **solo los archivos que tocaste**. | Reescribe el archivo |

Requiere **Node 22.18 o más nuevo** (Node lee TypeScript directamente desde esa versión). El CI usa Node 24.

Los cuatro primeros corren solos en cada PR a `desarrollo` o `main` ([.github/workflows/ci.yml](../.github/workflows/ci.yml)). Los PRs que solo cambian Markdown, `docs/` o imágenes no lo disparan.

## Qué se prueba hoy

Unitarias de lógica pura de `src/lib/` (la que cambia lo que el usuario ya ganó o ve en sus números), la Edge Function del calendario y los recorridos E2E (secciones de abajo). Unitarias principales:

| Archivo | Qué cubre |
|---|---|
| `virtus.test.ts` | Umbrales de los 5 rangos, progreso dentro del rango, multiplicador de castigo. |
| `tradeMetrics.test.ts` | Profit Factor, win rate, conteo de etiquetas, agrupación por semana y mes. |
| `risk.test.ts` | % de drawdown consumido (también sin colchón o con el MLL mal cargado) y el umbral de «en riesgo» (80). |
| `medals.test.ts` | Progreso de medallas con contador que se reinicia en cada escalón, Esmeralda como tope y XP creciente. |
| `missionCatalog.test.ts` | Que cada regla del puntaje de disciplina tenga su texto y misión en `CHECK_COPY`, con XP positivo. |
| `omegaCoachTemplates.test.ts` | Auditoría del día (banda A/B/C, debilidades, 2 misiones), Briefing (diagnóstico, «ayer», regla de oro, noticia macro) y veredictos semanal y mensual. |
| `omegaRecapRules.test.ts` | Recap Semanal y Cierre Mensual (fuga principal, plan de acción, estadísticas del mes) y el «ayer» del Briefing. |
| `supabase/functions/economic-calendar/feedCache.test.ts` (Deno) | Caché del calendario: 10 min fresca, una descarga para pedidos simultáneos, copia de hasta 6 h si el feed falla, reintento al minuto, límite de tiempo, validación del feed y clave pública. |
| `fundingRules.test.ts` | Cuentas de fondeo: barra MLL→meta, ganancia hacia la meta, conteo por estado, Trading Days, variación de 7 días y validación del formulario, del saldo y del payout. |
| `disciplineScore.test.ts` | Puntaje de disciplina (Ataraxia), bandas A/B/C, colores, línea de tiempo y racha de flujo. |

También tienen tests `operationRules`, `storageRules`, `socialRules`, `calendar`, `pagination`, `postgrestFilters`, `virtusSqlCatalog` y la zona horaria de `tradeMetrics` (`tradeMetrics.timezone.test.ts`). Al 20/12/2026: 143 tests en 24 archivos, 17 de ellos de propiedades ([abajo](#tests-de-propiedades-fast-check)).

## Cómo escribir un test

- Archivo `src/lib/<modulo>.test.ts` junto al módulo. En el test, importar con extensión: `from './virtus.ts'`.
- Los módulos de `src/lib/` pueden importarse entre sí sin extensión (como los resuelve Vite): `npm test` carga `test/registerTsResolve.mjs`, que prueba con `.ts` cuando el import relativo no existe. Antes de eso, un módulo que importaba a otro no se podía probar.
- Usar `node:test` y `node:assert/strict`. Nombres de tests en español que digan la regla, no el código.
- Solo funciones puras: nada que importe `supabaseClient` ni llame a la red. Si una función mezcla lógica y datos, separar la lógica antes de probarla.
- TDD (CLAUDE.md §16): primero el test, verlo fallar, después el código. Un arreglo de bug empieza por un test que reproduce el bug.
- Los tests están fuera de `tsconfig.app.json` (no entran al build); ESLint sí los revisa.

## Tests de propiedades (fast-check)

Desde el 20/12/2026 (issue #73). Un test de ejemplo prueba un caso que alguien pensó («50.000 con MLL 48.000 y saldo 49.000 da 50 %»). Un test de propiedades dice algo que tiene que cumplirse **para toda entrada** y [fast-check](https://fast-check.dev/) genera cientos de entradas al azar; si una falla, la reduce al caso más simple («Counterexample: …») y ese caso se copia como test de ejemplo. Sirve sobre todo para lo que no se le ocurre a quien escribe el código, y es difícil de «hacer pasar» escribiendo el código para los casos del test, porque no se sabe cuáles van a ser.

| Archivo | Propiedades |
|---|---|
| `risk.propiedades.test.ts` | El % de drawdown es un entero de 0 a 100; si el saldo baja, nunca baja (da igual si perdió un long o un short); en ganancia es 0 y en el MLL es 100; con la cuenta mal cargada no da NaN. |
| `virtus.propiedades.test.ts` | Con más puntos nunca se baja de rango; el rango es el más alto alcanzado; el avance va de 0 a 100. |
| `disciplineScore.propiedades.test.ts` | El puntaje es null o de 0 a 100; marcar una operación como «rompió el plan» nunca lo sube; cada regla cae en aciertos o en fallos, no en los dos; sin fallos es 100 y sin aciertos 0; más puntaje nunca da peor banda. |
| `tradeMetrics.propiedades.test.ts` | Toda fecha cae en la semana de un lunes 0 a 6 días antes y el lunes es su propia semana; el profit factor es null solo sin pérdidas y nunca negativo; operar k veces los contratos no cambia profit factor ni win rate; el win rate va de 0 a 100. |

- **Cómo escribir una.** Archivo `src/lib/<modulo>.propiedades.test.ts`, `import * as fc from 'fast-check'` y `await fc.assert(fc.property(generadores, (entrada) => { … }))` dentro de un test `async` (en fast-check 5 `fc.assert` devuelve una promesa: sin `await`, un fallo se pierde). Los mensajes dicen qué entrada rompió qué regla.
- **Patrones que sirven:** límites (nunca negativo, siempre de 0 a 100), monotonía (más pérdida nunca menos riesgo), idempotencia (hacerlo dos veces da lo mismo que una), consistencia (el mismo resultado por dos caminos) e ida y vuelta (guardar y leer devuelve lo mismo).
- **Una propiedad sola no basta:** una función que siempre devuelve 0 también queda «entre 0 y 100». Cada módulo conserva sus tests de ejemplo.
- **Siempre el mismo resultado.** `test/fastCheckSetup.mjs` fija la semilla y 300 casos por propiedad: un fallo no puede aparecer y desaparecer entre corridas. Para explorar, `FC_SEED=random npm test`.
- **Se comprobó que prueban algo** (20/12/2026): rompiendo el código a propósito (sin el tope de 0–100 en el drawdown, el rango sin `reverse()`, la semana corrida un día y «rompió el plan» invertido) cada propiedad correspondiente falló.

## Edge Functions (Deno)

`supabase/functions/economic-calendar/feedCache.ts` tiene la descarga y la caché del feed, con la descarga y el reloj como parámetros: `feedCache.test.ts` las prueba con un feed falso, sin red. `index.ts` solo arma el servidor y valida al usuario.

- En CI: job «Tests de Edge Functions (Deno)» con `deno test` y `deno check` de `index.ts`.
- En local (opcional, necesita Deno 2): desde `trading-mind-coach/supabase/functions/`, `DENO_NO_PACKAGE_JSON=1 deno test --no-config .` (igual que el CI).
- Un cambio en `supabase/functions/` solo llega a producción cuando alguien despliega la función ([OPERACIONES §4](OPERACIONES.md)).

## Cobertura medida una vez (8 de diciembre de 2026)

Comando: `node --test --experimental-test-coverage src/lib/*.test.ts` (sin dependencias nuevas; no se agregó al CI).

- **Módulos con tests:** `virtus.ts`, `tradeMetrics.ts`, `risk.ts` al 100 % de líneas; `disciplineScore.ts` al 98 % (sin cubrir: el último tramo de `scoreToColor` y la rama `null` de la línea de tiempo).
- **Ojo con el 99 % que muestra el informe:** Node solo cuenta los archivos que los tests importan. Medido sobre todo `src/lib/` (sin `database.types.ts` ni los tests), las líneas cubiertas son unas 360 de unas 5.100 (**~7 %**). Páginas, componentes y Edge Functions: 0 %.
- Uso: elegir qué probar después (ver [PIRAMIDE_TESTING.md](PIRAMIDE_TESTING.md)), no como meta.

## Tamaño del build y Lighthouse

**Tope en CI** (`scripts/checkBundleSize.mjs`, `npm run size` después de `npm run build`). Mide en gzip, que es lo que viaja por la red:

| Archivo | Medido 12/12/2026 | Tope |
|---|---|---|
| JS inicial: entrada + `vendor-react` + `vendor-supabase` (lo que `index.html` carga antes de pintar) | 121,4 kB (4,2 + 59,7 + 57,4) | 130 kB en total |
| Archivo con `lazy()` más grande (`AppAutenticada`: plan, layout, `api.ts`) | 26,8 kB | 35 kB por archivo |
| CSS | 18,1 kB | 20 kB |

Antes del 12/12/2026 todo el JS inicial era un solo archivo de 146,5 kB. Cómo se partió: la parte con sesión (`src/components/AppAutenticada.tsx`) se carga con `lazy()` y se precarga cuando el navegador queda libre; React, React Router y supabase-js van en archivos propios (`manualChunks` en `vite.config.ts`), que no cambian entre despliegues y quedan en la caché del navegador.

Si un PR sube un tope a propósito, lo dice en su descripción y corrige esta tabla.

**Lighthouse en local** (Login, móvil simulado, `vite build` + `vite preview` con variables de Supabase falsas):

| Fecha | Corridas | Rendimiento | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|
| 11/12/2026 (un solo JS) | 3 | 91-97 | 1,5 s | 2,6-3,5 s | 10-60 ms | 0,008 |
| 12/12/2026 antes de partir (mismo día y máquina) | 5 | 93-97 | 1,4-1,5 s | 2,6-3,1 s | 0-10 ms | 0,008 |
| 12/12/2026 después de partir | 4 | 96-97 | 1,4-1,6 s | 2,4-2,8 s | 0-10 ms | 0,008 |
| 29/12/2026 antes de las imágenes WebP (mediana) | 5 | 93 | 1,46 s | 3,23 s | 22 ms | 0,008 |
| 29/12/2026 con WebP y logo precargado (mediana, misma máquina) | 5 | 99 | 1,46 s | 1,83 s | 9 ms | 0,008 |

El elemento del LCP es el logo. Era un PNG de 208 kB que el navegador recién descubría cuando el JS pintaba el Login; desde el 29/12/2026 es un WebP de 26 kB que `index.html` precarga. Las 23 imágenes de `public/assets/` pasaron de 3.761 kB a 616 kB: **las nuevas se suben en WebP**, al doble del tamaño en que se ven. **[P]** Lo que queda en el primer pintado es la hoja de Google Fonts, que lo bloquea.

**Pantallas con sesión (29/12/2026)**, medidas con un Supabase local (`supabase start`) cargado con 200 traders y 18 meses de journals (392 días y 784 operaciones del usuario medido), 80 ms de latencia y 10 Mbps, mediana de 7 aperturas:

| Pantalla | Contenido visible | Datos de Supabase (sin comprimir) | Consultas |
|---|---|---|---|
| Dashboard | 1.365 → 948 ms | 1.173 → 254 kB | 35 → 32 |
| Estadísticas | 924 → 878 ms | 1.876 → 351 kB | 16 → 15 |
| Journal | 1.110 → 997 ms | 1.194 → 248 kB | 31 → 29 |
| Omega Coach | 672 → 685 ms (igual) | 256 → 61 kB | 22 → 20 |

- El peso bajó por pedir solo las columnas que se usan (`disciplineInputRules.ts`, `getDisciplineOperations`); el tiempo del Dashboard, por dejar de pedir en fila lo que se puede pedir a la vez.
- `EXPLAIN ANALYZE` con RLS: todas las consultas del Dashboard usan índice y tardan menos de 5 ms. **No hace falta ningún índice nuevo.** Sacar las respuestas del jsonb cuesta unos 3 ms más de base (de 1,2 a 4,2 ms) a cambio de 740 kB menos de red.
- React Profiler con la CPU 4 veces más lenta: escribir en el Journal cuesta 3 ms por letra. Los renders no son un cuello de botella; no agregar `memo` por las dudas.

Pantallas con sesión (Dashboard, Journal, Estadísticas): las mide Ricardo con una cuenta de prueba, porque necesitan iniciar sesión.

1. `npm run build && npm run preview` (usa el `.env.local`, o sea, producción: solo mirar, sin crear datos).
2. Chrome en `http://localhost:4173`, iniciar sesión con la cuenta de prueba e ir a la pantalla.
3. DevTools → Lighthouse → «Navigation», «Mobile», solo «Performance» → Analyze. Repetir 3 veces y anotar aquí LCP, CLS y TBT.

## Auditoría de dependencias

- CI: `npm audit --omit=dev --audit-level=high` (solo dependencias que llegan al navegador; falla con «high» o «critical»).
- 8/12/2026: `react-router` 7.18.2 tenía avisos «high» (uno aplica a una SPA: ReDoS en `matchPath`). Se subió a 7.18.7 con `npm audit fix` (solo `package-lock.json`). También `source-map-js` (desarrollo).
- 29/12/2026: Vite 5.4.21 → 6.4.6 por un aviso crítico del servidor de desarrollo (GHSA-p4f5-76q4-ffq7); con él se va también el de `esbuild`. **[P]** Queda `semver` (moderado, solo herramientas de desarrollo).

## Tests de RLS sobre un Postgres desechable (paso 8)

Prueban que cada usuario ve y cambia solo lo suyo, con las políticas RLS **reales** de producción, sin tocar Supabase.

- **Cómo se arma la base.** `supabase/tests/correr.sh` crea una base `omega_test` vacía y la borra al terminar (se niega a correr con otro nombre, con un `PGHOST` de Supabase o con uno que no sea local sin `OMEGA_TESTS_OTRO_HOST=1`), carga `00-entorno-supabase.sql` (roles `anon`, `authenticated` y `service_role`, `auth.uid()` leído del JWT, `auth.users`, `storage.objects`), el esquema que `generarEsquema.mjs` arma desde la foto `supabase/esquema/esquema-produccion.json` (tablas, restricciones, funciones y tablas con sus permisos de producción, triggers, políticas y buckets) y las ayudas de `01-ayudas.sql`.
- **Cómo se escribe un test.** Un archivo `supabase/tests/rls/NN-tema.sql` dentro de `begin; … rollback;`. `tests.crear_usuario(correo)` crea un usuario; `tests.como(id)` actúa como ese usuario (igual que una consulta de la app); `tests.como_anon()` y `tests.como_admin()` cambian de rol. Las comprobaciones son `tests.afirmar(condición, mensaje)`, `tests.debe_fallar(sql, mensaje, código)` y `tests.filas(sql)` (cuántas filas tocó un `update` o `delete`: RLS no da error, devuelve 0). `debe_fallar` exige el código de error (por defecto `42501`, rechazo de RLS o de permiso; `22023`/`P0001` para validaciones de funciones): sin eso, un test pasaría por un error distinto, como una recursión de políticas.
- **Hallazgos pendientes.** `tests.pendiente(condición_segura, mensaje)` marca un fallo conocido sin hacer fallar el CI (con `tests.falla_con(sql, código)` o `tests.funciona(sql)`), porque el arreglo es un `.sql` que se aplica a mano. Cuando se aplique y se refresque la foto del esquema, se cambia por `tests.afirmar` o `tests.debe_fallar`. Hoy no queda ninguno.
- **Correrlo en local** (opcional; el CI lo corre en cada PR): necesita Postgres 15 o más nuevo, `psql` y Node. Con Docker: `docker run -d --name omega-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17` y después, desde `trading-mind-coach/`, `PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash supabase/tests/correr.sh`.
- **Probar un `.sql` antes de aplicarlo.** `OMEGA_TESTS_EXTRA=supabase/sql/<archivo>.sql bash supabase/tests/correr.sh` lo aplica sobre la réplica antes de los tests: un arreglo de RLS tiene que convertir sus PENDIENTE en ok sin romper nada más.
- **Qué cubre** (20/12/2026, 124 comprobaciones, sin PENDIENTE): toda tabla de `public` con RLS y nada visible para `anon` (`01`); journal, operaciones, compartir y feedback (`02`); cuentas de fondeo, payouts, enlaces y `apply_funding_account_pnl` (`03`); perfiles, amistades y Ágoras (`04`); capturas y archivos en Storage (`05`); Virtus, sellado y medallas (`06`); sellar la Fase 2 con `save_journal_operations` aplica el P&L a la cuenta una sola vez (`07`: guardar sin sellar no lo mueve, sellar dos veces no lo duplica, corregir una operación aplica solo la diferencia, cambiar de cuenta lo devuelve a la primera y una cuenta ajena se ignora). Este último no es de RLS sino de integración: la lógica del dinero vive en la base y se prueba en un Postgres real.
- **Límite.** La foto del esquema es la del 12/12/2026: si alguien cambia políticas en el dashboard sin refrescarla, los tests prueban la versión vieja. Refrescarla con `supabase/diagnostico/exportar-esquema.sql`.

### Hallazgos del 11/12/2026 (arreglados con el SQL del PR #38, aplicado en producción el 12/12/2026)

Con la foto del 12/12/2026 los tests de estos hallazgos pasaron de PENDIENTE a comprobaciones normales: si alguno vuelve, el CI falla.

| Test | Hallazgo | Efecto en la app |
|---|---|---|
| `02` | La política de insert de `journal_shares` lee `journal_entries`, y la de lectura de `journal_entries` vuelve a leer `journal_shares`. Postgres corta ese ciclo con «infinite recursion detected in policy». | Compartir un journal con un amigo o con un Ágora da error. Mientras siga, los rechazos de compartir (no amigos) tampoco se pueden probar. |
| `04` | `agora_members_admin_insert` y `agora_members_admin_delete` leen `agora_members` desde una política de `agora_members`: el mismo error de recursión. | Nadie puede sumar miembros (tampoco la dueña al crear el Ágora, que queda huérfana, ni al aceptar una solicitud) ni salir de un Ágora. |
| `04` | `respondToFriendRequest` (api.ts) guarda `status = 'rejected'`, pero la restricción de `friend_requests` solo admite `pending`, `accepted` y `declined`. | Rechazar una solicitud de amistad da error. |
| `04` | La política de insert de `friend_requests` no mira `status`. | Alguien puede crear una amistad ya aceptada sin que la otra persona diga que sí (ve su rango Virtus y le puede compartir journals). |
| `04` | Quien recibe una solicitud puede cambiar `from_user` al responderla. | Lo mismo: una amistad aceptada con un tercero que no la pidió. |
| `02` | La política de `operations` solo mira `user_id`, no de quién es el journal. | Alguien puede colgar una operación suya del journal de otro; quien reciba ese journal compartido la ve. |

## Migraciones desde cero (job «migraciones» del CI)

Levanta el Postgres local de la CLI de Supabase (`supabase db start`, misma imagen que Supabase), que aplica todas las migraciones de `supabase/migrations/` en orden. Después corre [`exportar-esquema.sql`](../trading-mind-coach/supabase/diagnostico/exportar-esquema.sql) sobre esa base y [`compararEsquema.mjs`](../trading-mind-coach/supabase/tests/compararEsquema.mjs) la compara con la foto de producción: columnas, RLS, políticas (public y Storage), funciones, triggers, triggers de evento, buckets y Realtime. Si algo falta o sobra, el job falla y lo lista. También compara los triggers de evento propios (`ensure_rls`, [ADR 0010](adr/0010-rls-automatico-en-todos-los-entornos.md)). Antes de levantar la base, [`migracionesRls.mjs`](../trading-mind-coach/supabase/tests/migracionesRls.mjs) revisa que cada tabla que una migración crea en `public` active RLS en una migración: `ensure_rls` la activaría igual, pero el olvido tiene que verse. Tests: `node --test supabase/tests/compararEsquema.test.mjs supabase/tests/migracionesRls.test.mjs`.

## Tests E2E con Playwright (paso 9)

Recorren la app en un Chromium real, como un usuario, **sin tocar Supabase**.

- **Cómo.** `playwright.config.ts` construye la app con `VITE_SUPABASE_URL=http://supabase.test` en `dist-e2e/` y la sirve en el puerto 4174. Cada test crea un `SupabaseFalso` (`e2e/supabaseFalso.ts`) que intercepta esas peticiones con `page.route`: login, tablas (filtros `eq`, `is`, `in`, `gt/gte/lt/lte`, orden y límite), RPC, Storage y Realtime responden desde una memoria del test. Lo que la app escribe queda en `db.tablas` y `db.escrituras` para afirmarlo.
- **Qué cubre** (11/12/2026, 6 tests; más los 13 de accesibilidad del 17/12/2026, ver «Accesibilidad»):
  - `login.spec.ts`: con Manual Operativo entra al Inicio; sin él va a la Bienvenida; con contraseña equivocada muestra el error; cerrar sesión vuelve al login.
  - `sesion-del-dia.spec.ts`: el journal de hoy está bloqueado sin check-in; check-in en 4 pasos, briefing aceptado, Fase 1 sellada, una operación NQ long con captura y Fase 2 sellada; comprueba lo que se guarda (journal, `save_journal_operations`).
  - `quiz-post-sesion.spec.ts`: con la ejecución ya sellada, las 16 pantallas del quiz, el análisis post-mercado y el sellado; comprueba `sealed_at`, las respuestas, `post_session_responses` y que `replace_virtus_events` incluya `MISSION_QUIZ_COMPLETED`.
  - `cuentas-fondeo.spec.ts` (20/12/2026): un MLL por encima del saldo no se guarda; se crea una cuenta EVAL de 50K (0 % de drawdown); actualizar el saldo a 48.400 marca 80 % «en riesgo»; al recargar sigue igual (se lee de la base).
  - `journal-fondeo.spec.ts` (20/12/2026): un long NQ +250 y un short ES −100 en la cuenta APEX 50K; al sellar, cada operación viaja con su P&L y su cuenta; Estadísticas muestra el mismo día (+$150.00, profit factor 2.50, 50 % de aciertos, 2 trades). Lo que la base hace después con el saldo lo prueba `supabase/tests/rls/07-sellado-pnl.sql`.
  - `journal-borrador.spec.ts` (29/12/2026): si falla la carga se avisa y el borrador sigue al reintentar; si falla el sello de la Fase 1 o la 2 se ve el error; dos usuarios en el mismo navegador ven cada uno su borrador; pasar de un día a otro no copia el borrador.
- **Contrato con el agente.** Un E2E dice qué tiene que poder hacer el usuario, no cómo está hecho: si falla, no se cambia para que pase. Primero se decide con quien pidió el cambio si está mal el test o la app (al escribir los dos de arriba apareció un fallo real de accesibilidad en Conexiones). Por eso editar `e2e/` pide permiso en Claude Code (regla `ask` de `.claude/settings.json`) y `.github/CODEOWNERS` pide la aprobación del otro en el PR (obliga cuando el dueño active «Require review from Code Owners» en la protección de ramas).
- **Que prueben algo.** Un test nuevo se rompe a propósito una vez: el 20/12/2026, sin guardar el saldo en la base falló `cuentas-fondeo` y sin mandar la cuenta de cada operación falló `journal-fondeo`.
- **Correrlo en local:** `npx playwright install chromium` (una vez) y `npm run test:e2e`. No necesita `.env.local`.
- **Escribir uno nuevo.** `baseConPlan()` y `entrar(page, db)` de `e2e/ayudas.ts` dejan al usuario dentro de la app; cargar datos con `db.tabla('nombre').push({...})` y responder RPC con `db.rpcs.nombre = (args) => …`. `db.sinRespuesta` lista lo que la app pidió y el falso no supo contestar. Buscar elementos por texto o rol, como los ve el usuario.
- **Límite.** El falso no aplica RLS ni restricciones ni corre las funciones de la base (como `save_journal_operations`): eso lo cubren los tests del paso 8. Si una pantalla nueva usa otro filtro de PostgREST, hay que sumarlo en `cumpleFiltro`. Una RPC que otra pantalla necesita ver se simula en el test con lo mínimo (guardar filas), sin copiar la lógica de la base.

## Accesibilidad

Plan en 3 PRs (decisión de Ricardo, 17/12/2026): (1) axe en los E2E, (2) colores de texto con contraste AA, (3) teclado.

- **Automático (axe).** `e2e/accesibilidad.spec.ts` pasa [axe](https://github.com/dequelabs/axe-core) (`@axe-core/playwright`) por el login y las 12 pantallas con sesión, con el Supabase falso. Falla si hay un fallo de WCAG 2.1 A/AA con impacto `serious` o `critical`; el mensaje dice la regla y el elemento. Corre con el resto de los E2E (`npm run test:e2e`, también en CI). Para revisar una pantalla nueva, sumar su ruta a `PANTALLAS`.
- **Qué no ve axe.**
  - **Contraste:** con los degradados y transparencias de la app axe lo deja como «incompleto», no como fallo. Se revisa calculando la relación entre el color del texto y el fondo (mínimo 4,5:1 para texto normal y 3:1 para texto grande, WCAG AA). Medido el 17/12/2026 sobre `--bg-surface`: `--text-primary` 15,6, `--text-muted` 6,9, `--accent-gold` 7,6, `--accent-terracota` 4,4, `--accent-bronze` 3,6, `--trade-bullish` 3,6, `--accent-sapphire` 3,1 y `--trade-bearish` 2,3. Los cuatro últimos fallan como color de texto. **Arreglado en el PR 2 (17/12/2026):** variantes `-text` (y la de terracota, que daba 4,4) entre 4,7 y 5,3:1; las comprueba `e2e/contraste.spec.ts` leyendo del navegador las variables reales, con `src/lib/contrast.ts` (fórmula de WCAG, con sus tests).
  - **Teclado:** que se llegue a todo con Tab y que el foco se vea. Los 33 `div` con `onClick` contados el 17/12/2026 eran fondos de modal (cada modal tiene además su botón ✕) y las 9 reglas `outline: none` tienen un foco de reemplazo. **PR 3 (17/12/2026):** `e2e/teclado.spec.ts` recorre 4 pantallas con Tab y falla si un elemento enfocado no muestra foco, y comprueba en un modal que el foco entra, no se escapa con Tab y vuelve al cerrar con Escape. Todo modal nuevo usa `useDialog` (`src/hooks/useDialog.ts`) y lleva `role="dialog"`, `aria-modal="true"`, un nombre (`aria-labelledby` o `aria-label`) y `tabIndex={-1}`. Revisión manual: recorrer la pantalla con Tab, Shift+Tab, Enter y Espacio, sin mouse.
  - **Pantallas con datos y modales:** el escaneo usa cuentas vacías (empty states). El check-in, el briefing y el quiz se cubren cuando un recorrido E2E los abre.
- **Hallazgos del primer escaneo (17/12/2026), arreglados en el mismo PR:** 4 campos de «Calidades de Setup» del Manual Operativo sin etiqueta, y el filtro de periodo de Estadísticas, cuyo `aria-label` («Filtrar por periodo») no incluía el texto visible («Mes»).

## Prueba de carga (k6)

`trading-mind-coach/carga/apertura.js` simula traders que abren el Dashboard a la vez, como en la apertura de Nueva York. Cada usuario virtual hace las consultas que la app hace al cargar el Dashboard (29 en la corrida del 17/12/2026, 26 desde que se juntan las repetidas y 24 desde el 29/12/2026) (`http.batch`, en paralelo como el navegador), espera 5-10 s y repite. Sube en escalones: 10, 25 y 50 usuarios en 6 minutos.

- **Solo contra Staging.** El script falla si la URL es la de producción. Staging es un proyecto del plan gratis: la prueba gasta su cuota, no la de producción.
- **Metas** (si se pasan, k6 termina con error): menos de 1 % de consultas fallidas y p95 menor a 1,5 s (el 95 % de las consultas responde en menos de 1,5 s).
- **Cómo correrla** (desde `trading-mind-coach/`, con [k6 instalado](https://grafana.com/docs/k6/latest/set-up/install-k6/)):
  ```bash
  k6 run --no-usage-report -e PERFIL=humo -e SUPABASE_URL=https://<ref-staging>.supabase.co \
    -e SUPABASE_ANON_KEY=<anon de staging> -e EMAIL=<cuenta de prueba> -e PASSWORD=<clave> carga/apertura.js
  ```
  `PERFIL=humo` corre 1 usuario 30 s para comprobar que todo anda; sin `PERFIL` corre la subida completa. Las credenciales van por `-e` en la terminal, nunca en el archivo. `--no-usage-report` evita que k6 mande estadísticas de uso a Grafana.
- **Cómo leer el resultado:** `http_req_duration` p(95) y `http_req_failed` en el resumen; con `--summary-mode=full`, cada consulta por nombre (`GET journal_entries`, `POST rpc/get_my_virtus_total`…). Si falla en un escalón y no en el anterior, ese es el límite actual. Anotar la corrida aquí (fecha, perfil, p95, fallos).
- **Si la app cambia sus consultas:** la lista salió el 17/12/2026 de un test de Playwright que registraba las peticiones al Supabase falso al abrir `/dashboard`. Si el Dashboard cambia mucho, repetir esa captura y actualizar `consultasDelDashboard`.
- **Comprobado (17/12/2026):** el script corre con k6 1.8.3 contra un servidor falso local (perfil `humo`, 100 % de respuestas 2xx) y se niega con la URL de producción. **No ejecutado** contra Staging: este entorno no llega a Supabase.
- **Corridas:**

  | Fecha | Perfil | Usuarios máx. | Consultas | p95 | p90 | Máx. | Fallos | Notas |
  |---|---|---|---|---|---|---|---|---|
  | 17/12/2026 | apertura (6 min) | 50 | 28.131 (77/s) | 281 ms | 261 ms | 1,72 s | 0 % | Ricardo desde Chile, cuenta de prueba **sin datos** (respuestas vacías). El mínimo de 166 ms es casi todo la ida y vuelta por red. |
  | 29/12/2026 | 25 y 50 en 50 s, antes | 50 | 7.749 (130/s) | 9,4 ms | 6,8 ms | 76 ms | 0 % | Supabase local en la misma máquina, cuenta con 18 meses de datos. 1,27 MB por apertura. |
  | 29/12/2026 | 25 y 50 en 50 s, después | 50 | 6.961 (118/s) | 9,0 ms | 7,0 ms | 74 ms | 0 % | Lo mismo con las consultas nuevas: 0,34 MB por apertura (-73 %). |

  Lectura: con 50 traders abriendo el Dashboard cada 5-10 s, Staging (plan gratis) respondió sin errores y sin degradarse. Como la cuenta no tenía datos, esto mide la capacidad de Supabase para atender pedidos, no el costo de consultas pesadas: un trader con meses de operaciones devuelve hasta 1.000 filas en las consultas de `operations` y `journal_entries`. Siguiente corrida útil: con una cuenta de prueba cargada con datos parecidos a los reales, o con más usuarios (100) para buscar el límite.
- **Consultas repetidas (17/12/2026).** La primera captura contaba también pedidos de la página anterior. Contadas bien (`e2e/consultas-dashboard.spec.ts`, que empieza a contar desde una página en blanco), al abrir el Dashboard la app hacía 29 consultas: `trading_plan` 3 veces y `omega_briefings` 2 (las 2 de `weekly_missions` son consultas distintas). Con `shareInFlight` (`src/lib/shareInFlight.ts`), los pedidos simultáneos iguales se juntan en uno: 27 consultas, `trading_plan` 2 (la puerta de AppAutenticada va antes y por separado) y `omega_briefings` 1. Desde el 29/12/2026 `trading_plan` es 1: el resultado se reutiliza 10 s (`PLAN_REUSE_MS`, #62). El test falla si vuelven a repetirse.

## Pendiente [P]

- Sin tests de componentes ni de páginas (no hay librería para eso; agregar una requiere aprobación).
- Sin pruebas de los `.sql` de `supabase/sql/` (las políticas RLS sí, desde el paso 8).
