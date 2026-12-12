# Pirámide de testing y rendimiento: estado, huecos y plan

Documento vivo, adaptado del de Mi bella dama. Cada PR que cierra un paso marca aquí su estado y deja el detalle en [TESTING.md](TESTING.md) y en [ESTADO_ACTUAL.md](ESTADO_ACTUAL.md). Las reglas de trabajo siguen en [CLAUDE.md](../CLAUDE.md).

**Por qué una pirámide.** Muchas pruebas pequeñas y rápidas abajo (lógica pura), menos de integración en el medio (base de datos, Edge Functions) y muy pocas de punta a punta arriba (navegador). Las de abajo cuestan poco, corren en segundos y dicen exactamente qué se rompió. Las de arriba son lentas y frágiles; se reservan para los recorridos que no pueden fallar.

## Qué hay y qué falta (8 de diciembre de 2026)

| Capa | Estado | Evidencia o hueco |
|---|---|---|
| Unitarias (`src/lib/`) | **Empezada** | 23 tests en 4 módulos el 8/12; 83 el 11/12 (sumó `fundingRules`, `operationRules`, `storageRules`, `socialRules`, `calendar`, entre otros). Sin tests: `missionCatalog`, `medals`, `omegaCoachTemplates`, `omegaRecap`, `journalExport`, `calendar`, `economicCalendar`, y la lógica que vive dentro de `api.ts` (3.482 líneas) y de las páginas. |
| Tipos y lint | **Hecho** | `typecheck` y `lint` (0 errores) en CI. |
| Dependencias | **Hecho (paso 1)** | `npm audit --omit=dev --audit-level=high` en CI. |
| Cobertura | **Medida una vez (paso 2)** | [Informe](TESTING.md#cobertura-medida-una-vez-8-de-diciembre-de-2026). Sin meta de porcentaje. |
| Base de datos y RLS | **Hecho (paso 8)** | 97 comprobaciones de RLS, Storage y funciones sobre un Postgres desechable armado con la foto del esquema de producción, en CI. Encontró 6 hallazgos reales ([TESTING](TESTING.md#tests-de-rls-sobre-un-postgres-desechable-paso-8)). |
| Edge Functions (Deno) | **Hecho (paso 7)** | `deno test` de la caché del feed en CI, con feed falso. |
| Componentes React | **Hueco, no prioritario** | Se cubren mejor sacando la lógica a `src/lib/` (ver «Código limpio» en CLAUDE.md). |
| E2E en navegador | **Hecho (paso 9)** | 6 tests de Playwright en CI contra un Supabase falso: login (4), sesión del día de punta a punta y quiz post-sesión con sellado ([TESTING](TESTING.md#tests-e2e-con-playwright-paso-9)). |
| Rendimiento | **Medido (paso 6)** | Tope de tamaño en CI; Lighthouse de Login 91-97 (11/12). JS de entrada 146,5 kB gzip. |
| Carga y concurrencia | **No se hará** | Solo hay base de producción (ver abajo). |

## Plan en orden (marcar al cerrar cada paso)

Un PR pequeño por paso. Los pasos con **(OK)** necesitan el visto bueno de Ricardo antes de empezar: dependencia nueva, Docker o algo que toque producción.

| Paso | Qué | Estado |
|---|---|---|
| 1 | `npm audit` de dependencias de producción en CI | **Hecho** (este PR) |
| 2 | Medir la cobertura una vez | **Hecho** (este PR) |
| 3 | Unitarias de las cuentas de fondeo cargadas a mano: distancia al drawdown por tipo (EOD, trailing, diario), objetivo de ganancia, payouts; separar las reglas a `src/lib/` | **Hecho** (11/12/2026, `fundingRules.ts`). El MLL es fijo para los tres tipos: el cálculo por tipo es una funcionalidad aparte |
| 4 | Unitarias de misiones, medallas y plantillas del Coach (`missionCatalog`, `medals`, `omegaCoachTemplates`, `omegaRecap`) | **Hecho** (11/12/2026, `omegaRecapRules.ts`). La lógica de misiones dentro de `api.ts` (`reconcileDeterministicMissions`, candidatas a medalla) sigue en el paso 5 |
| 5 | Sacar lógica pura de `api.ts` y de `JournalEntry`/`Estadisticas` a `src/lib/*-rules.ts`, con tests, **solo cuando una tarea toque esa parte** | Continuo |
| 6 | Presupuesto de tamaño del build en CI y medición con Lighthouse en local (rendimiento de una persona) | **Hecho** (11/12/2026, `npm run size` en CI y Lighthouse de Login). Falta medir las pantallas con sesión con una cuenta de prueba ([TESTING](TESTING.md#tamaño-del-build-y-lighthouse)) |
| 7 | Tests de `economic-calendar` con `deno test` y un proveedor falso (OK: Deno en CI) | **Hecho** (11/12/2026, `feedCache.ts` y job de Deno en CI) |
| 8 | Tests de RLS y de los `.sql` sobre un Postgres desechable en Docker, nunca contra producción (OK: Docker) | **Hecho** (11/12/2026, `supabase/tests/`, job «Tests de RLS» del CI con un servicio `postgres:17`). Los `.sql` de `supabase/sql/` no se prueban todavía: muchos dependen del estado de producción en su fecha |
| 9 | 3 o 4 recorridos E2E con Playwright y Supabase simulado: login, journal del día, quiz post-sesión (OK: dependencia nueva) | **Hecho** (11/12/2026, `e2e/`, `@playwright/test` 1.66.0, job «Tests E2E (Playwright)» del CI) |
| Después | Accesibilidad automática (axe), regresión visual | Sin fecha |

Los hallazgos de la auditoría del backend se suman aquí como pasos nuevos o como prioridad de los existentes.

## Rendimiento: qué medir y cómo

- **Tamaño del build** (paso 6): fijar un tope para el JS principal y que el CI avise si lo pasa. Hoy todo lo común cae en un solo archivo de ~496 kB.
- **Lighthouse en local** sobre `npm run build && npm run preview`, con una cuenta de prueba: LCP, CLS e INP de Dashboard, Journal y Estadísticas. Se anotan las cifras en TESTING.md antes y después de cada mejora.
- **Consultas a Supabase**: contar cuántas consultas hace cada pantalla al abrir (pestaña Red del navegador). Una pantalla que pide lo mismo dos veces o una consulta por fila es la primera mejora a buscar.
- Toda mejora de rendimiento se mide **antes y después**; sin medición no se da por hecha.

## Qué no se hará (y por qué)

- **Pruebas de carga** contra Supabase o Vercel: la única base es producción; gastarían cuota y arriesgarían datos reales.
- **Perseguir un porcentaje de cobertura**: sirve para encontrar huecos, no para puntuar.
- **Tests que leen el código como texto**: un test ejecuta el código real o no sirve.
- **Un gran refactor de `api.ts` de una vez**: chocaría con el trabajo en paralelo; se separa por partes, cuando una tarea toca esa parte.
