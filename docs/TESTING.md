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

## Tests de RLS sobre un Postgres desechable (paso 8)

Prueban que cada usuario ve y cambia solo lo suyo, con las políticas RLS **reales** de producción, sin tocar Supabase.

- **Cómo se arma la base.** `supabase/tests/correr.sh` crea una base `omega_test` vacía y la borra al terminar (se niega a correr con otro nombre, con un `PGHOST` de Supabase o con uno que no sea local sin `OMEGA_TESTS_OTRO_HOST=1`), carga `00-entorno-supabase.sql` (roles `anon`, `authenticated` y `service_role`, `auth.uid()` leído del JWT, `auth.users`, `storage.objects`), el esquema que `generarEsquema.mjs` arma desde la foto `supabase/esquema/esquema-produccion.json` (tablas, restricciones, funciones con sus permisos, triggers, políticas y buckets; la foto no trae permisos de tablas, así que valen los que Supabase da por defecto) y las ayudas de `01-ayudas.sql`.
- **Cómo se escribe un test.** Un archivo `supabase/tests/rls/NN-tema.sql` dentro de `begin; … rollback;`. `tests.crear_usuario(correo)` crea un usuario; `tests.como(id)` actúa como ese usuario (igual que una consulta de la app); `tests.como_anon()` y `tests.como_admin()` cambian de rol. Las comprobaciones son `tests.afirmar(condición, mensaje)`, `tests.debe_fallar(sql, mensaje, código)` y `tests.filas(sql)` (cuántas filas tocó un `update` o `delete`: RLS no da error, devuelve 0). `debe_fallar` exige el código de error (por defecto `42501`, rechazo de RLS o de permiso; `22023`/`P0001` para validaciones de funciones): sin eso, un test pasaría por un error distinto, como una recursión de políticas.
- **Hallazgos pendientes.** `tests.pendiente(condición_segura, mensaje)` marca un fallo conocido sin hacer fallar el CI (con `tests.falla_con(sql, código)` o `tests.funciona(sql)`), porque el arreglo es un `.sql` que se aplica a mano. Cuando se aplique y se refresque la foto del esquema, se cambia por `tests.afirmar`.
- **Correrlo en local** (opcional; el CI lo corre en cada PR): necesita Postgres 15 o más nuevo, `psql` y Node. Con Docker: `docker run -d --name omega-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17` y después, desde `trading-mind-coach/`, `PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash supabase/tests/correr.sh`.
- **Probar un `.sql` antes de aplicarlo.** `OMEGA_TESTS_EXTRA=supabase/sql/<archivo>.sql bash supabase/tests/correr.sh` lo aplica sobre la réplica antes de los tests: un arreglo de RLS tiene que convertir sus PENDIENTE en ok sin romper nada más.
- **Qué cubre** (11/12/2026, 97 comprobaciones y 11 PENDIENTE): toda tabla de `public` con RLS y nada visible para `anon` (`01`); journal, operaciones, compartir y feedback (`02`); cuentas de fondeo, payouts, enlaces y `apply_funding_account_pnl` (`03`); perfiles, amistades y Ágoras (`04`); capturas y archivos en Storage (`05`); Virtus, sellado y medallas (`06`).
- **Límite.** La foto del esquema es la del 11/12/2026: si alguien cambia políticas en el dashboard sin refrescarla, los tests prueban la versión vieja. Refrescarla con `supabase/diagnostico/exportar-esquema.sql`.

### Hallazgos del 11/12/2026 (pendientes de arreglo en producción)

| Test | Hallazgo | Efecto en la app |
|---|---|---|
| `02` | La política de insert de `journal_shares` lee `journal_entries`, y la de lectura de `journal_entries` vuelve a leer `journal_shares`. Postgres corta ese ciclo con «infinite recursion detected in policy». | Compartir un journal con un amigo o con un Ágora da error. Mientras siga, los rechazos de compartir (no amigos) tampoco se pueden probar. |
| `04` | `agora_members_admin_insert` y `agora_members_admin_delete` leen `agora_members` desde una política de `agora_members`: el mismo error de recursión. | Nadie puede sumar miembros (tampoco la dueña al crear el Ágora, que queda huérfana, ni al aceptar una solicitud) ni salir de un Ágora. |
| `04` | `respondToFriendRequest` (api.ts) guarda `status = 'rejected'`, pero la restricción de `friend_requests` solo admite `pending`, `accepted` y `declined`. | Rechazar una solicitud de amistad da error. |
| `04` | La política de insert de `friend_requests` no mira `status`. | Alguien puede crear una amistad ya aceptada sin que la otra persona diga que sí (ve su rango Virtus y le puede compartir journals). |
| `04` | Quien recibe una solicitud puede cambiar `from_user` al responderla. | Lo mismo: una amistad aceptada con un tercero que no la pidió. |
| `02` | La política de `operations` solo mira `user_id`, no de quién es el journal. | Alguien puede colgar una operación suya del journal de otro; quien reciba ese journal compartido la ve. |

## Pendiente [P]

- Sin tests de componentes ni de páginas (no hay librería para eso; agregar una requiere aprobación).
- Sin pruebas de los `.sql` de `supabase/sql/` (las políticas RLS sí, desde el paso 8).
