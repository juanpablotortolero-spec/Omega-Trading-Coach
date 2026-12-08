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
| `risk.test.ts` | % de drawdown consumido y el umbral del candado (80). |
| `disciplineScore.test.ts` | Puntaje de disciplina (Ataraxia), bandas A/B/C, colores, línea de tiempo y racha de flujo. |

## Cómo escribir un test

- Archivo `src/lib/<modulo>.test.ts` junto al módulo. Importar con extensión: `from './virtus.ts'`.
- Usar `node:test` y `node:assert/strict`. Nombres de tests en español que digan la regla, no el código.
- Solo funciones puras: nada que importe `supabaseClient` ni llame a la red. Si una función mezcla lógica y datos, separar la lógica antes de probarla.
- Toda lógica nueva o arreglada en `src/lib/` lleva su test. Un arreglo de bug empieza por un test que falla.
- Los tests están fuera de `tsconfig.app.json` (no entran al build); ESLint sí los revisa.

## Pendiente [P]

- Sin tests de componentes ni de páginas (no hay librería para eso; agregar una requiere aprobación).
- Sin pruebas de las políticas RLS ni de los `.sql`: se revisan a mano (REVIEW.md).
- `computeDangerPct` con `startingBalance === drawdownLimit` divide por cero y devuelve `NaN`. No se cambió; anotado para una tarea propia.
