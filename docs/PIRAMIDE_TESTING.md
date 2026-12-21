# Pirámide de testing y rendimiento: estado, huecos y plan

Documento vivo, adaptado del de Mi bella dama. Cada PR que cierra un paso marca aquí su estado y deja el detalle en [TESTING.md](TESTING.md) (cómo se corre cada capa) y en [ESTADO_ACTUAL.md](ESTADO_ACTUAL.md). Las reglas de trabajo siguen en [CLAUDE.md](../CLAUDE.md).

**Por qué una pirámide.** Muchas pruebas pequeñas y rápidas abajo (lógica pura), menos de integración en el medio (base de datos, Edge Functions) y muy pocas de punta a punta arriba (navegador). Las de abajo cuestan poco, corren en segundos y dicen exactamente qué se rompió. Las de arriba son lentas y frágiles; se reservan para los recorridos que no pueden fallar.

## Cómo se trabaja desde ahora: TDD

Decisión de Ricardo (12/12/2026): con la pirámide cubierta, **toda funcionalidad nueva y todo arreglo empiezan por un test que falla** (TDD, *test-driven development*). El ciclo es corto y se repite:

1. **Rojo.** Escribir el test de la regla tal como debería funcionar y verlo fallar. Si pasa sin código nuevo, el test no prueba nada.
2. **Verde.** Escribir el código mínimo para que pase.
3. **Ordenar.** Mejorar nombres y estructura con los tests en verde.

En qué capa va el test:

| Si el cambio es… | El primer test va en… |
|---|---|
| Una regla o un cálculo (P&L, drawdown, Virtus, misiones, validaciones) | `src/lib/<tema>.test.ts` (unitaria). Es lo normal: la lógica se saca del componente o de `api.ts` a `src/lib/`. Si la regla tiene algo que se cumple siempre (límites, monotonía, idempotencia, fechas), además una propiedad en `src/lib/<tema>.propiedades.test.ts` ([TESTING](TESTING.md#tests-de-propiedades-fast-check)). |
| Un `.sql` con tablas, políticas RLS o funciones | `supabase/tests/rls/*.sql` sobre el Postgres desechable. |
| La Edge Function del calendario | `supabase/functions/economic-calendar/*.test.ts` (Deno). |
| Un recorrido nuevo que no puede fallar (una pantalla clave, un paso del flujo de sesión) | `e2e/*.spec.ts` (Playwright), además de las unitarias de sus reglas. |

Un bug se arregla igual: primero el test que lo reproduce y falla, después el arreglo.

**Con ejemplos concretos.** Una tarea trae dos o tres casos «con esto → debe pasar esto», incluido el borde (la plantilla de funcionalidad los pide desde el 20/12/2026). Sin ellos, quien escribe el código y el test puede equivocarse en la misma dirección: si entiende «más de 100» como «100 o más», el código y el test coinciden y el test pasa, pero solo prueba lo que entendió.

**Un E2E es el contrato.** Si un E2E falla después de un cambio, no se edita para que pase: primero se decide si está mal el test o la app ([TESTING](TESTING.md#tests-e2e-con-playwright-paso-9)).

## Qué hay hoy (12 de diciembre de 2026)

| Capa | Estado | Qué hay |
|---|---|---|
| Unitarias (`src/lib/`) | **Hecho** | 143 tests en 24 archivos al 20/12/2026 (`npm test`), 17 de ellos de propiedades con fast-check (disciplina, Virtus, drawdown, semanas y métricas). Antes, 111 en 17: Virtus, medallas, misiones, plantillas y recaps del Coach, puntaje de disciplina, métricas de trades, riesgo, fondeo, operaciones, Storage, Social, calendario, paginación y filtros. Sin tests todavía: `journalExport`, `economicCalendar` (lado del navegador), `presence`, `desktopNotifications` y la lógica que sigue dentro de `api.ts` y de las páginas (paso 5). |
| Tipos y lint | **Hecho** | `typecheck` y `lint` (0 errores) en CI. |
| Dependencias | **Hecho (paso 1)** | `npm audit --omit=dev --audit-level=high` en CI. |
| Cobertura | **Medida una vez (paso 2)** | [Informe del 8/12](TESTING.md#cobertura-medida-una-vez-8-de-diciembre-de-2026). Sin meta de porcentaje. |
| Base de datos y RLS | **Hecho (paso 8)** | 124 comprobaciones al 20/12/2026 (las 14 nuevas prueban que sellar aplica el P&L a la cuenta una sola vez). Antes, 110 comprobaciones sobre un Postgres desechable armado con la foto del esquema, en CI (PR #37). Encontraron 6 fallos reales, arreglados con el SQL del PR #38 (aplicado el 12/12/2026). Con la foto del 12/12 (PR #41) no queda ninguna «PENDIENTE»: si un fallo vuelve, el CI falla. |
| Edge Functions (Deno) | **Hecho (paso 7)** | 9 tests de la caché de `economic-calendar` con un feed falso, y `deno check` de la función, en CI. |
| Componentes React | **No prioritario** | Se cubren mejor sacando la lógica a `src/lib/` (ver «Código limpio» en CLAUDE.md). |
| E2E en navegador | **Hecho (paso 9)** | 8 recorridos de Playwright en CI contra un Supabase falso: login (4), sesión del día de punta a punta, quiz post-sesión con sellado y, desde el 20/12/2026, crear una cuenta de fondeo y moverle el saldo, y operaciones en una cuenta con el mismo P&L en Estadísticas ([TESTING](TESTING.md#tests-e2e-con-playwright-paso-9)). |
| Accesibilidad | **Hecho** | axe revisa el login y 12 pantallas en los E2E, un test exige contraste AA a los colores de texto de la paleta y otro el foco visible y el comportamiento de los modales con teclado (17/12/2026, [TESTING](TESTING.md#accesibilidad)). |
| Rendimiento | **Medido (paso 6)** | Tope de tamaño del build en CI (`npm run size`). JS de entrada 146,5 kB gzip. Lighthouse de Login 91-97 (11/12). Falta medir las pantallas con sesión. |
| Carga y concurrencia | **Medido una vez** | `carga/apertura.js` (k6), solo contra Staging. 17/12/2026: 50 usuarios simultáneos, p95 281 ms, 0 % de fallos, con una cuenta sin datos ([TESTING](TESTING.md#prueba-de-carga-k6)). Falta una corrida con datos realistas. |

## Plan de la pirámide

| Paso | Qué | Estado |
|---|---|---|
| 1 | `npm audit` de dependencias de producción en CI | **Hecho** (8/12/2026) |
| 2 | Medir la cobertura una vez | **Hecho** (8/12/2026) |
| 3 | Unitarias de las cuentas de fondeo cargadas a mano, con las reglas en `src/lib/fundingRules.ts` | **Hecho** (11/12/2026, PR #33). El MLL es fijo para los tres tipos de drawdown: el cálculo por tipo es una funcionalidad aparte |
| 4 | Unitarias de misiones, medallas y plantillas del Coach | **Hecho** (11/12/2026, PR #34) |
| 5 | Sacar lógica pura de `api.ts` y de `JournalEntry`/`Estadisticas` a `src/lib/`, con tests, **solo cuando una tarea toque esa parte** | Continuo |
| 6 | Tope de tamaño del build en CI y Lighthouse en local | **Hecho** (11/12/2026, PR #35). Falta Lighthouse de Dashboard, Journal y Estadísticas con una cuenta de prueba |
| 7 | Tests de `economic-calendar` con `deno test` y un feed falso | **Hecho** (11/12/2026, PR #36). Hay que volver a desplegar la función cuando llegue a `main` |
| 8 | Tests de RLS y de los `.sql` sobre un Postgres desechable, nunca contra producción | **Hecho** (12/12/2026, PR #37; arreglos en el PR #38) |
| 9 | Recorridos E2E con Playwright y Supabase simulado: login, sesión del día, quiz post-sesión | **Hecho** (11/12/2026, PR #39) |

## Qué sigue

1. **Regenerar `database.types.ts`.** La foto del esquema y los tests de RLS ya están al día (PR #41); falta regenerar los tipos desde Claude Code local por las dos funciones nuevas del PR #38 (no bloquea: la app no las usa).
2. **Tests con cada funcionalidad nueva (TDD).** Ninguna funcionalidad entra sin su test escrito antes, en la capa de la tabla de arriba. REVIEW.md lo revisa en cada PR.
3. **Un test por cada bug.** Primero el test que lo reproduce; así ese bug no puede volver sin que el CI lo note.
4. **Cobertura otra vez.** Volver a medirla para encontrar módulos sin tests (empezar por `journalExport` y lo que quede en `api.ts`). Sirve para ver huecos, no para perseguir un porcentaje.
5. **Un E2E contra el Preview.** Hoy los E2E corren contra un Supabase falso. Falta uno de humo que entre al Preview de Vercel con una cuenta de prueba y abra las pantallas principales, sin crear datos (la base del Preview es la de producción). Antes hay que decidir dónde se guarda la clave de la cuenta de prueba.
6. **Accesibilidad:** axe en los E2E, contraste de la paleta y teclado desde el 17/12/2026 ([TESTING](TESTING.md#accesibilidad)). Regresión visual, sin fecha.

Los hallazgos de la auditoría del backend se suman aquí como pasos nuevos o como prioridad de los existentes.

## Rendimiento: qué medir y cómo

- **Tamaño del build:** el CI falla si el JS de entrada, una página o el CSS pasan su tope (`scripts/checkBundleSize.mjs`).
- **Lighthouse en local** sobre `npm run build && npm run preview`, con una cuenta de prueba: LCP, CLS e INP de Dashboard, Journal y Estadísticas. Se anotan las cifras en TESTING.md antes y después de cada mejora.
- **Consultas a Supabase**: contar cuántas consultas hace cada pantalla al abrir (pestaña Red del navegador). Una pantalla que pide lo mismo dos veces o una consulta por fila es la primera mejora a buscar.
- Toda mejora de rendimiento se mide **antes y después**; sin medición no se da por hecha.

## Qué no se hará (y por qué)

- **Pruebas de carga contra producción**: arriesgarían a los usuarios reales. Desde el 12/12/2026 hay Staging y la prueba corre solo ahí (el script se niega con el ref de producción).
- **Perseguir un porcentaje de cobertura**: sirve para encontrar huecos, no para puntuar.
- **Tests que leen el código como texto**: un test ejecuta el código real o no sirve.
- **Un gran refactor de `api.ts` de una vez**: chocaría con el trabajo en paralelo. Excepción decidida por Ricardo el 12/12/2026: `api.ts` se separó en módulos de `src/lib/api/` moviendo el código tal cual, sin PRs abiertos que lo tocaran; sacar lógica pura de esos módulos sigue yendo por partes.
