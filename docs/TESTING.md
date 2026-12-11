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
| `supabase/functions/economic-calendar/feedCache.test.ts` (Deno) | Caché del calendario: 10 min fresca, una descarga para pedidos simultáneos, copia de hasta 6 h si el feed falla, reintento al minuto, límite de tiempo, validación del feed y clave pública. |
| `fundingRules.test.ts` | Cuentas de fondeo: barra MLL→meta, ganancia hacia la meta, conteo por estado, Trading Days, variación de 7 días y validación del formulario, del saldo y del payout. |
| `disciplineScore.test.ts` | Puntaje de disciplina (Ataraxia), bandas A/B/C, colores, línea de tiempo y racha de flujo. |

## Cómo escribir un test

- Archivo `src/lib/<modulo>.test.ts` junto al módulo. Importar con extensión: `from './virtus.ts'`.
- Usar `node:test` y `node:assert/strict`. Nombres de tests en español que digan la regla, no el código.
- Solo funciones puras: nada que importe `supabaseClient` ni llame a la red. Si una función mezcla lógica y datos, separar la lógica antes de probarla.
- Toda lógica nueva o arreglada en `src/lib/` lleva su test. Un arreglo de bug empieza por un test que falla.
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

## Auditoría de dependencias

- CI: `npm audit --omit=dev --audit-level=high` (solo dependencias que llegan al navegador; falla con «high» o «critical»).
- 8/12/2026: `react-router` 7.18.2 tenía avisos «high» (uno aplica a una SPA: ReDoS en `matchPath`). Se subió a 7.18.7 con `npm audit fix` (solo `package-lock.json`). También `source-map-js` (desarrollo).
- **[P]** Queda `esbuild` (moderado, solo afecta al servidor de desarrollo `npm run dev`): se arregla subiendo Vite a una versión mayor, que es un cambio aparte.

## Pendiente [P]

- Sin tests de componentes ni de páginas (no hay librería para eso; agregar una requiere aprobación).
- Sin pruebas de las políticas RLS ni de los `.sql`: se revisan a mano (REVIEW.md).
