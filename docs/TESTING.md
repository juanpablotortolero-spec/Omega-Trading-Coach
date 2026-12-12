# Testing en Omega Trading Coach

Qué se comprueba, cómo y qué falta. Las reglas generales están en [CLAUDE.md](../CLAUDE.md) (sección 13).

## Comandos (desde `trading-mind-coach/`)

| Comando | Qué hace | Efectos |
|---|---|---|
| `npm run typecheck` | Revisa los tipos de TypeScript (`tsc -b`). | Ninguno |
| `npm run lint` | ESLint sobre `src/`. Meta: **0 errores**; los avisos viejos se corrigen cuando una tarea toca ese archivo. | Ninguno |
| `npm test` | Tests de `src/lib/*.test.ts` con el test runner de Node (`node --test`). | Ninguno: no tocan Supabase ni la red |
| `npm run build` | Tipos + build de Vite. | Ninguno |
| `npm run size` | Después de `build`: falla si el JS de entrada, una página o el CSS pasan su tope en gzip ([abajo](#tamaño-del-build-y-lighthouse)). | Ninguno |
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

También tienen tests `operationRules`, `storageRules`, `socialRules`, `calendar`, `pagination`, `postgrestFilters`, `virtusSqlCatalog` y la zona horaria de `tradeMetrics` (`tradeMetrics.timezone.test.ts`): 111 tests en 17 archivos al 12/12/2026.

## Cómo escribir un test

- Archivo `src/lib/<modulo>.test.ts` junto al módulo. En el test, importar con extensión: `from './virtus.ts'`.
- Los módulos de `src/lib/` pueden importarse entre sí sin extensión (como los resuelve Vite): `npm test` carga `test/registerTsResolve.mjs`, que prueba con `.ts` cuando el import relativo no existe. Antes de eso, un módulo que importaba a otro no se podía probar.
- Usar `node:test` y `node:assert/strict`. Nombres de tests en español que digan la regla, no el código.
- Solo funciones puras: nada que importe `supabaseClient` ni llame a la red. Si una función mezcla lógica y datos, separar la lógica antes de probarla.
- TDD (CLAUDE.md §16): primero el test, verlo fallar, después el código. Un arreglo de bug empieza por un test que reproduce el bug.
- Los tests están fuera de `tsconfig.app.json` (no entran al build); ESLint sí los revisa.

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

| Archivo | Medido 11/12/2026 | Tope |
|---|---|---|
| JS de entrada (el que carga `index.html`) | 146,5 kB | 155 kB |
| Página más grande (`JournalEntry`, con `lazy()`) | 16,5 kB | 35 kB por página |
| CSS | 18,1 kB | 20 kB |

Si un PR sube un tope a propósito, lo dice en su descripción y corrige esta tabla.

**Lighthouse en local** (11/12/2026, Login, móvil simulado, 3 corridas sobre `vite build` + `vite preview` con variables de Supabase falsas): rendimiento 91-97, FCP 1,5 s, LCP 2,6-3,5 s, TBT 10-60 ms, CLS 0,008. El LCP alto viene de cargar los 146 kB del JS de entrada antes de pintar: es lo primero a bajar (separar código común en otro archivo).

Pantallas con sesión (Dashboard, Journal, Estadísticas): las mide Ricardo con una cuenta de prueba, porque necesitan iniciar sesión.

1. `npm run build && npm run preview` (usa el `.env.local`, o sea, producción: solo mirar, sin crear datos).
2. Chrome en `http://localhost:4173`, iniciar sesión con la cuenta de prueba e ir a la pantalla.
3. DevTools → Lighthouse → «Navigation», «Mobile», solo «Performance» → Analyze. Repetir 3 veces y anotar aquí LCP, CLS y TBT.

## Auditoría de dependencias

- CI: `npm audit --omit=dev --audit-level=high` (solo dependencias que llegan al navegador; falla con «high» o «critical»).
- 8/12/2026: `react-router` 7.18.2 tenía avisos «high» (uno aplica a una SPA: ReDoS en `matchPath`). Se subió a 7.18.7 con `npm audit fix` (solo `package-lock.json`). También `source-map-js` (desarrollo).
- **[P]** Queda `esbuild` (moderado, solo afecta al servidor de desarrollo `npm run dev`): se arregla subiendo Vite a una versión mayor, que es un cambio aparte.

## Tests E2E con Playwright (paso 9)

Recorren la app en un Chromium real, como un usuario, **sin tocar Supabase**.

- **Cómo.** `playwright.config.ts` construye la app con `VITE_SUPABASE_URL=http://supabase.test` en `dist-e2e/` y la sirve en el puerto 4174. Cada test crea un `SupabaseFalso` (`e2e/supabaseFalso.ts`) que intercepta esas peticiones con `page.route`: login, tablas (filtros `eq`, `is`, `in`, `gt/gte/lt/lte`, orden y límite), RPC, Storage y Realtime responden desde una memoria del test. Lo que la app escribe queda en `db.tablas` y `db.escrituras` para afirmarlo.
- **Qué cubre** (11/12/2026, 6 tests):
  - `login.spec.ts`: con Manual Operativo entra al Inicio; sin él va a la Bienvenida; con contraseña equivocada muestra el error; cerrar sesión vuelve al login.
  - `sesion-del-dia.spec.ts`: el journal de hoy está bloqueado sin check-in; check-in en 4 pasos, briefing aceptado, Fase 1 sellada, una operación NQ long con captura y Fase 2 sellada; comprueba lo que se guarda (journal, `save_journal_operations`).
  - `quiz-post-sesion.spec.ts`: con la ejecución ya sellada, las 16 pantallas del quiz, el análisis post-mercado y el sellado; comprueba `sealed_at`, las respuestas, `post_session_responses` y que `replace_virtus_events` incluya `MISSION_QUIZ_COMPLETED`.
- **Correrlo en local:** `npx playwright install chromium` (una vez) y `npm run test:e2e`. No necesita `.env.local`.
- **Escribir uno nuevo.** `baseConPlan()` y `entrar(page, db)` de `e2e/ayudas.ts` dejan al usuario dentro de la app; cargar datos con `db.tabla('nombre').push({...})` y responder RPC con `db.rpcs.nombre = (args) => …`. `db.sinRespuesta` lista lo que la app pidió y el falso no supo contestar. Buscar elementos por texto o rol, como los ve el usuario.
- **Límite.** El falso no aplica RLS ni restricciones: eso lo cubren los tests del paso 8. Si una pantalla nueva usa otro filtro de PostgREST, hay que sumarlo en `cumpleFiltro`.

## Pendiente [P]

- Sin tests de componentes ni de páginas (no hay librería para eso; agregar una requiere aprobación).
- Sin pruebas de las políticas RLS ni de los `.sql`: se revisan a mano (REVIEW.md).
