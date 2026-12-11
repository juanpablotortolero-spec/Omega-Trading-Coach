# Testing en Omega Trading Coach

Qué se comprueba, cómo y qué falta. Las reglas generales están en [CLAUDE.md](../CLAUDE.md) (sección 13).

## Comandos (desde `trading-mind-coach/`)

| Comando | Qué hace | Efectos |
|---|---|---|
| `npm run typecheck` | Revisa los tipos de TypeScript (`tsc -b`). | Ninguno |
| `npm run lint` | ESLint sobre `src/`. Meta: **0 errores**; los avisos viejos se corrigen cuando una tarea toca ese archivo. | Ninguno |
| `npm test` | Tests de `src/lib/*.test.ts` con el test runner de Node (`node --test`). | Ninguno: no tocan Supabase ni la red |
| `npm run build` | Tipos + build de Vite. | Ninguno |
| `npm run format -- <archivo>` | Formatea con Prettier **solo los archivos que tocaste**. | Reescribe el archivo |

Requiere **Node 22.18 o más nuevo** (Node lee TypeScript directamente desde esa versión). El CI usa Node 24.

Los cuatro primeros corren solos en cada PR a `desarrollo` o `main` ([.github/workflows/ci.yml](../.github/workflows/ci.yml)). Los PRs que solo cambian Markdown, `docs/` o imágenes no lo disparan.

## Qué se prueba hoy

Solo lógica pura de `src/lib/`, la que cambia lo que el usuario ya ganó o ve en sus números:

| Archivo | Qué cubre |
|---|---|
| `virtus.test.ts` | Umbrales de los 5 rangos, progreso dentro del rango, multiplicador de castigo. |
| `tradeMetrics.test.ts` | Profit Factor, win rate, conteo de etiquetas, agrupación por semana y mes. |
| `risk.test.ts` | % de drawdown consumido (también sin colchón o con el MLL mal cargado) y el umbral de «en riesgo» (80). |
| `fundingRules.test.ts` | Cuentas de fondeo: barra MLL→meta, ganancia hacia la meta, conteo por estado, Trading Days, variación de 7 días y validación del formulario, del saldo y del payout. |
| `disciplineScore.test.ts` | Puntaje de disciplina (Ataraxia), bandas A/B/C, colores, línea de tiempo y racha de flujo. |

## Cómo escribir un test

- Archivo `src/lib/<modulo>.test.ts` junto al módulo. Importar con extensión: `from './virtus.ts'`.
- Usar `node:test` y `node:assert/strict`. Nombres de tests en español que digan la regla, no el código.
- Solo funciones puras: nada que importe `supabaseClient` ni llame a la red. Si una función mezcla lógica y datos, separar la lógica antes de probarla.
- Toda lógica nueva o arreglada en `src/lib/` lleva su test. Un arreglo de bug empieza por un test que falla.
- Los tests están fuera de `tsconfig.app.json` (no entran al build); ESLint sí los revisa.

## Cobertura medida una vez (8 de diciembre de 2026)

Comando: `node --test --experimental-test-coverage src/lib/*.test.ts` (sin dependencias nuevas; no se agregó al CI).

- **Módulos con tests:** `virtus.ts`, `tradeMetrics.ts`, `risk.ts` al 100 % de líneas; `disciplineScore.ts` al 98 % (sin cubrir: el último tramo de `scoreToColor` y la rama `null` de la línea de tiempo).
- **Ojo con el 99 % que muestra el informe:** Node solo cuenta los archivos que los tests importan. Medido sobre todo `src/lib/` (sin `database.types.ts` ni los tests), las líneas cubiertas son unas 360 de unas 5.100 (**~7 %**). Páginas, componentes y Edge Functions: 0 %.
- Uso: elegir qué probar después (ver [PIRAMIDE_TESTING.md](PIRAMIDE_TESTING.md)), no como meta.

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
