# CLAUDE.md — Omega Trading Coach

Este archivo define cómo trabaja Claude en este repositorio. Lo leen todas las sesiones de Claude Code de los dos colaboradores. Cada regla dice por qué existe: si una situación no encaja con el motivo, o algo de este archivo choca con lo que ves en el código, avisa a quien te habla en vez de adivinar.

Aquí va solo lo que no se ve en el código: decisiones, reglas del equipo y su motivo. La estructura, el stack, los comandos y el esquema se leen del repo (`trading-mind-coach/package.json`, `src/App.tsx`, `src/lib/database.types.ts`). Los procedimientos largos están en skills (`.claude/skills/`) y en `docs/`. Lo que no se puede romper está además en `.claude/settings.json` (reglas `deny`), en el hook `Stop` y en el CI.

---

## 1. Sobre el proyecto

**Omega Trading Coach** (en el código *trading-mind-coach*; el proyecto de Supabase se llama *Personal Assistant Trader*) es una plataforma web de journal y coaching para traders de futuros (NASDAQ y S&P 500, cuentas de prop firms). Premia la **disciplina y la ejecución**, no el resultado en dinero.

Decisiones que el código no explica (cada una tiene su ADR en [`docs/adr/`](docs/adr/README.md)):

- **Omega Coach ya no usa IA**: desde septiembre de 2026 todo se genera con reglas y plantillas fijas (`src/lib/omegaCoachTemplates.ts`, `src/lib/disciplineScore.ts`), por el costo de la API. No vuelvas a agregar llamadas a Anthropic ni a otra IA sin que el dueño lo pida. ESLint lo bloquea (`eslint.config.js`).
- **No hay conexión con brokers** (diciembre de 2026): las operaciones se cargan a mano en el journal, y **Conexiones** solo crea y administra las cuentas de fondeo, una réplica de cada cuenta comprada en la prop firm (EVAL/PA, saldo inicial, objetivo, drawdown EOD/trailing/diario).
- Si un usuario no tiene Trading Plan, la app lo lleva a Bienvenida antes de todo lo demás.

## 2. Stack técnico

React 18 + TypeScript `strict` + Vite, Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) y Vercel. Lo que no se deduce de `package.json`:

- Estilos: **un solo archivo global**, `src/styles.css`, con variables CSS. Sin Tailwind ni librería de componentes (§8).
- Vercel: `main` es Production; `desarrollo` y cada PR generan un Preview Deployment.
- Tests: `node --test` para `src/lib/` (Node 22.18+), `deno test` para la Edge Function, Playwright para los E2E (con Supabase falso). Se trabaja con TDD (§16). Detalle en [`docs/TESTING.md`](docs/TESTING.md) y [`docs/PIRAMIDE_TESTING.md`](docs/PIRAMIDE_TESTING.md).

## 3. Estructura del repositorio

La app **no** está en la raíz: está en `trading-mind-coach/`, y todos los comandos de npm se corren desde esa carpeta. En la raíz quedan CLAUDE.md, [`REVIEW.md`](REVIEW.md), `.claude/` (agente `revisor`, skills `verify` y `pr`, hook `Stop`, permisos compartidos), `.mcp.json`, `.github/` y `docs/` (estado, flujo de ramas, testing, operaciones, runbook, conexiones MCP y ADR). Los `*.jpg` de la raíz son referencias de diseño que la app no usa.

## 4. Comandos

Los scripts están en `trading-mind-coach/package.json`. Lo no obvio: `npm run build` revisa tipos (`tsc -b`) y debe pasar antes de abrir un PR; `npm run format -- <archivo>` aplica Prettier solo a lo que tocaste (§8); `bash scripts/check.sh` corre typecheck, lint y tests (lo usa el hook `Stop`, §13).

## 5. Supabase: cómo se conecta y modelo de datos

### Conexión

- El navegador usa un único cliente: `src/lib/supabaseClient.ts`. No crees otros clientes en el frontend.
- Las lecturas y escrituras van en `src/lib/api/`, un módulo por tema, y `src/lib/api.ts` las reexporta: la app importa siempre de `lib/api`. Una consulta nueva va en el módulo de su tema (o en uno nuevo con su `export *` en `api.ts`), no dentro del componente.
- Errores de Edge Functions: usa `readFunctionErrorMessage` de `src/lib/functionsError.ts` para mostrar el mensaje real.
- `src/lib/database.types.ts` se genera del esquema real y tipa el cliente. Cuando una migración cambia el esquema, se regenera ([OPERACIONES §8](docs/OPERACIONES.md)); si un tipo no coincide con lo que ves en la base, pide a quien te habla que lo regenere.
- Las columnas `broker_source` e `is_auto_synced` de `operations` se conservan porque las usan operaciones viejas importadas. No las borres.

### Variables de entorno

No existe `.env.example`. El código usa:

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_SUPABASE_URL` | `trading-mind-coach/.env.local` y Vercel | URL del proyecto: Staging en `.env.local` y en Preview/Development de Vercel; Producción solo en Production |
| `VITE_SUPABASE_ANON_KEY` | `trading-mind-coach/.env.local` y Vercel | Llave pública (anon) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Secrets de las Edge Functions (los pone Supabase) | Solo en el servidor |

Cada colaborador necesita su propio `trading-mind-coach/.env.local`. El dueño se las pasa a Ricardo por un canal privado, no por el repo, un PR o un issue.

### Consultar Supabase y Vercel desde Claude Code

- En Claude Code local, Supabase se consulta con el servidor `supabase-omega` de `.mcp.json`: fijado al proyecto de Omega, en **solo lectura** y con OAuth, sin tokens en el repo, para no mezclarlo con los Supabase de otros proyectos de la misma computadora.
- Vercel no usa MCP en Omega: el Preview y el estado del build están en el PR. Para logs, CLI con `--token "$OMEGA_VERCEL_TOKEN"` y `--scope personal-assistant-trader`, nunca `vercel login`.
- Los conectores de claude.ai (Supabase, Vercel) pueden apuntar a otra cuenta: en la carpeta de Omega se desactivan desde `/mcp`.
- Pasos y problemas comunes: [`docs/CONEXIONES_MCP.md`](docs/CONEXIONES_MCP.md).

## 6. Base de datos: reglas

Hay **dos** proyectos de Supabase (desde el 12/12/2026): **Producción** (`sesnlesjsosxfxuzcfng`, la usan `main` y los usuarios) y **Staging** (la usan los Preview de Vercel y `npm run dev`). Los cambios de esquema son **migraciones** de la CLI en `trading-mind-coach/supabase/migrations/`, que se aplican primero en Staging y después en Producción. Pasos en [OPERACIONES §1 y §9](docs/OPERACIONES.md).

1. **Producción: Claude no escribe.** No ejecuta SQL que escriba, no corre `db push`/`migration repair` contra producción, no usa el MCP de Supabase para escribir y no cambia nada en el dashboard, porque un error ahí cae sobre los datos reales de los usuarios. `.claude/settings.json` prohíbe entero todo lo de la CLI que escribe en una base remota o cambia a cuál apunta la carpeta. **Excepción (decisión de Ricardo, 12/12/2026):** Claude redespliega Edge Functions con `supabase functions deploy <nombre> --remote=sesnlesjsosxfxuzcfng --yes` ([OPERACIONES §4](docs/OPERACIONES.md)), solo con el código que ya está en `main`, porque un despliegue no toca datos y se deshace volviendo a desplegar la versión anterior. Sí puede **consultar** producción en solo lectura con `supabase-omega` (§5).
2. **Staging: Claude sí aplica migraciones**, con confirmación (decisión de Ricardo, 12/12/2026): `supabase migration new`, `supabase db diff` y `bash scripts/supabase/push-staging.sh`, que trae el ref de Staging escrito adentro. `supabase db push` directo está prohibido porque, sin `--remote`, va al proyecto enlazado, que en otra computadora puede ser producción. Staging no tiene datos de usuarios y se puede rehacer desde las migraciones.
3. **Todo cambio de esquema** (tablas, columnas, RLS, funciones, triggers, buckets) es un archivo nuevo creado con `supabase migration new <descripcion>`, con un comentario al inicio en español que explique qué hace y por qué. Una migración ya aplicada en producción **no se edita**: se corrige con otra nueva. `supabase/sql/` queda congelado como historial de lo que se aplicó a mano hasta el 11/12/2026.
4. **Que se pueda correr más de una vez** cuando sea posible (`if not exists`, `if exists`), y **compatible con el código que está en `main`**, porque producción recibe la migración antes que el código.
5. **El CI arma la base desde cero** con todas las migraciones y la compara con la foto de producción (`supabase/esquema/esquema-produccion.json`). Si una migración cambia el esquema a propósito, el mismo PR refresca la foto **desde Staging** después de aplicarla allí y regenera los tipos ([OPERACIONES §1](docs/OPERACIONES.md)), así el CI queda en verde antes de tocar producción.
6. **El PR que trae una migración** lo dice en la descripción ("**Toca la base de datos: sí**"), con qué archivo y en qué paso se aplica, y lleva la revisión con contexto limpio (§13). Orden: Staging (Claude o quien abrió el PR) → foto y tipos → probar el Preview → `db push` a Producción → merge. A producción la empuja quien abrió el PR si es Ricardo; si el PR es del dueño, la empuja Ricardo (al dueño no se le piden comandos). Nunca Claude.
7. Toda tabla con datos de usuario tiene RLS activado y políticas que limitan cada fila a su dueño (`user_id = auth.uid()`). Si el cliente necesita escribir en una tabla, la política de `insert`/`update` tiene que existir. El CI lo prueba (job «Tests de RLS»).
8. Nunca borres tablas ni columnas con datos sin que Ricardo lo apruebe por escrito en la conversación, porque el borrado no se puede deshacer; prefiere renombrar o dejar de usar. Con una tabla o columna vacía basta revisarlo en el PR.
9. Probar un Preview escribe en **Staging**, no en producción. Staging se comparte entre los PRs abiertos de los dos: si una migración de un PR que se abandona ya está en Staging, avisa a quien te habla para deshacerla ([OPERACIONES §9](docs/OPERACIONES.md)).

## 7. Seguridad

- Nunca escribas llaves, tokens ni contraseñas en el código. Van en `.env.local`, que no se sube a Git.
- Nunca hagas commit de archivos `.env*`, `node_modules/`, `dist/` ni `.claude/settings.local.json`.
- La `service_role` key de Supabase no se usa en código que corre en el navegador. Solo existe dentro de las Edge Functions, porque salta todas las políticas RLS.
- No pegues correos, llaves ni datos personales de usuarios en commits, PRs, issues ni comentarios de código.

## 8. Diseño y convenciones de código

### Identidad visual ("Ágora Nocturna")

La guía completa está en `trading-mind-coach/.claude/CLAUDE_INSTRUCTIONS.md`. Úsala para todo lo visual.

- Tipografías: **Cinzel** para títulos, insignias y textos del Coach; **Inter** para datos, tablas, botones y UI.
- Colores: usa siempre las variables de `:root` en `src/styles.css`; no inventes colores sueltos. Para **texto** con los acentos usa su variante `-text` (`--trade-bearish-text`, `--accent-sapphire-text`…): los acentos no llegan al contraste WCAG AA sobre los fondos oscuros y quedan para fondos, bordes y gráficos. Lo comprueba `e2e/contraste.spec.ts`.
- Nada de `<select>` genéricos en formularios: botones tipo "pill", toggles y selectores visuales.
- Transiciones suaves (0.3s ease) en lo clickeable, skeletons mientras carga y "empty states" con mensaje en vez de pantallas vacías.

### Código

- TypeScript estricto. No uses `any` salvo que no haya alternativa, y explica por qué.
- Componentes en `PascalCase`, uno por archivo, con `export default`. Páginas en `src/pages/`, piezas reutilizables y modales en `src/components/`. Nuevas páginas: en `src/App.tsx` con `lazy()` y en el menú de `MainLayout` si corresponde.
- Estado global con React Context (`src/contexts/`). Sin Redux, Zustand, Tailwind, CSS-in-JS ni librerías de UI sin aprobación.
- Textos de la interfaz en **español**. Comentarios del código en español, explicando el *porqué*.
- Modales: hook `useDialog` (`src/hooks/useDialog.ts`) y en el panel `role="dialog"`, `aria-modal="true"`, un nombre (`aria-labelledby` o `aria-label`) y `tabIndex={-1}`, para que se usen con teclado. Lo comprueba `e2e/teclado.spec.ts`.
- Prettier solo en los archivos que tocas (`npm run format -- <archivo>`), nunca en todo el proyecto: generaría conflictos con el trabajo del otro.

---

## 9. Quién trabaja aquí

| Persona | GitHub | Rol |
|---|---|---|
| **Dueño del proyecto** (mantenedor principal) | `juanpablotortolero-spec` | No es técnico. Desarrolla apoyándose en Claude: pide cambios, abre PRs, prueba el Preview de Vercel y hace merge. |
| **Ricardo** (responsable técnico) | `ricarditodev` | Desarrollador con base técnica. Desarrolla apoyándose en Claude: abre PRs, revisa código, hace merge y publica en producción. |

Los dos usan Claude Code, cada uno en su copia local, y **tienen los mismos permisos**: cada uno hace los cambios que crea convenientes, abre PRs y mergea los suyos. Desde el 11/12/2026 el dueño le dio a Ricardo control total para mejorar el proyecto según su criterio: lo que Ricardo decide (publicar en `main`, borrar datos, dependencias nuevas, cambios de Virtus o P&L) no necesita visto bueno del dueño.

Al empezar, revisa con quién hablas (`git config user.email` o `gh api user --jq .login`). Si no está claro, pregunta una sola vez: "¿Eres el dueño del proyecto o Ricardo?".

### Con el dueño (no técnico)

- Habla en **español simple, sin jerga**; si usas una palabra técnica, explícala en una frase.
- **Encárgate tú de todo Git** (actualizar, rama, commits, push, PR y merge cuando lo pida). Nunca le pidas que ejecute comandos, resuelva conflictos ni lea código.
- **Issues** (§10): si te pide algo o cuenta un bug, busca si ya hay issue; si no, créalo tú con la plantilla y sus palabras, asígnaselo y pásale el link. Antes de tomar un issue, mira que no esté asignado a Ricardo.
- Antes de programar, cuéntale en 2 o 3 frases qué vas a hacer y cómo se va a ver, y espera su "ok".
- **Cambios visuales:** sugiérele mandar una captura con lo que quiere cambiar marcado, porque le resulta más fácil que describirlo. Cambia solo lo marcado; lo demás queda igual. Si una marca no se entiende, pregúntale antes de programar.
- Al terminar: link del PR, link del Preview y qué probar paso a paso (skill `pr`).
- Para publicar en producción, explícale que eso publica también el trabajo de Ricardo y sugiérele avisarle antes. Si la tarea toca la base de datos, la autenticación o borra algo, explícale el riesgo en palabras simples y sugiérele avisar a Ricardo antes de mergear.

### Con Ricardo

- Puedes hablar en términos técnicos, pero Ricardo está aprendiendo: cuando expliques algo nuevo, explica el porqué.
- Si pide ayuda con un ejercicio o para aprender, dale pistas, pseudocódigo o algoritmos en vez de la solución. Si pide que implementes una tarea del proyecto, impleméntala.
- Puede pedirte que revises PRs (suyos o del dueño): código, SQL, seguridad (RLS, llaves) y que la verificación pase.

## 10. Flujo de trabajo en equipo

Procedimiento de PR, merge y publicación: skill [`pr`](.claude/skills/pr/SKILL.md). Ramas y hotfix: [`docs/FLUJO_DE_RAMAS.md`](docs/FLUJO_DE_RAMAS.md).

### Ramas

`main` es producción y Vercel la publica en cuanto avanza; `desarrollo` es donde se juntan y se prueban juntos los trabajos de los dos antes de llegar a los usuarios. Cada trabajo va en **su propia rama creada desde `origin/desarrollo`** (`feature/…`, `fix/…`, `docs/…`, `db/…`; en los hilos de Proyectos, la `claude/…` que asigna el sistema) y vuelve por PR a `desarrollo` con squash. `desarrollo` pasa a `main` por PR con merge commit. Un arreglo urgente de producción va en `hotfix/…` desde `main`.

### Traer los cambios del otro

Los dos cambian `desarrollo` en paralelo; si no traes lo nuevo, trabajas sobre código viejo y aparecen conflictos o trabajo repetido.

1. Al empezar cada sesión y antes de cada tarea: `git fetch origin` y compara (`git log --oneline desarrollo..origin/desarrollo`); si hay commits nuevos, crea tu rama desde lo nuevo.
2. Cuéntale a quien te habla qué PRs mergeó el otro desde la última vez (en español simple si es el dueño). Si alguno trae una migración, avísale: puede que la app la necesite aplicada.
3. Antes de abrir un PR y antes de mergear, vuelve a traer `desarrollo` a tu rama con `git merge origin/desarrollo` (no rebase) y vuelve a verificar.
4. Si tienes cambios sin guardar, primero haz commit en tu rama y después trae `desarrollo`. Nunca descartes trabajo local para poder actualizar.

### Issues: la lista de pendientes

Los pendientes viven en los [issues de GitHub](https://github.com/juanpablotortolero-spec/Omega-Trading-Coach/issues) desde el 18/12/2026 (decisión de Ricardo): una sola lista que ven los dos y sus sesiones, el dueño reporta bugs desde el celular, y cada bug queda unido al PR que lo corrige.

- **Un issue por tarea**, con una de las tres plantillas (`bug`, `funcionalidad`, `mantenimiento`). Lo que se arregla en unos 5 minutos no necesita issue.
- **Cada uno se asigna su issue** antes de empezar. No trabajes un issue asignado al otro.
- El PR lo nombra con **«Closes #N»** en el cuerpo y en al menos un commit (motivo en la skill `pr`): **issue cerrado = ya está en producción**.
- `docs/ESTADO_ACTUAL.md` sigue siendo el estado (qué se hizo y comprobó, decisiones); los issues son lo que falta. No copies uno en el otro.

### Ciclo de cada tarea

1. Leer el resumen y el último bloque de [`docs/ESTADO_ACTUAL.md`](docs/ESTADO_ACTUAL.md); elegir y asignarse el issue.
2. Sincronizar y crear la rama desde `origin/desarrollo`.
3. Commits pequeños con mensajes claros en español, en infinitivo ("Agregar filtro por símbolo en Historial"). Un PR que corrige un bug se titula «Corregir …» y dice «Introducido en #N».
4. Verificar (§13), abrir el PR en borrador (skill `pr`), revisar y pasarlo a listo.
5. Quien abrió el PR prueba su Preview y lo mergea (o su Claude, cuando se lo pide). Si afecta algo que el otro está trabajando, avísale.
6. El bloque de la tarea en `docs/ESTADO_ACTUAL.md` va en el mismo PR (§15).

### Quién hace qué

| Tipo de cambio | Prueba el Preview | Revisa el código | Hace merge |
|---|---|---|---|
| Visual o funcional | Quien abrió el PR | Claude (§13) antes de pasar a listo | Quien abrió el PR, a `desarrollo` |
| Base de datos, auth o borrado de datos | Quien abrió el PR | Claude con revisión con contexto limpio (§13); recomendable que el otro también lo mire | Quien abrió el PR, después de aplicar la migración |
| Solo documentación | No hace falta | Claude | Quien abrió el PR, a `desarrollo` |
| Publicar `desarrollo` → `main` | Quien abre ese PR | Claude revisa que no falte ninguna migración | Quien abrió el PR (el dueño, después de avisar a Ricardo) |

No mergees PRs del otro salvo que él lo pida.

### Cómo no pisarse

- **Una tarea = una rama = un PR**, idealmente mergeado en 1 a 3 días.
- **Nunca trabajes en la rama del otro**: ni commit, push, rebase ni borrarla. Si necesitas algo de otra rama, espera a que llegue a `desarrollo`.
- **Archivos "calientes"** que tocan casi todas las tareas: `src/lib/api/journal.ts` y `missions.ts`, `src/styles.css`, `src/App.tsx`, `src/components/MainLayout.tsx`, `src/lib/database.types.ts`, `package.json`/`package-lock.json`, `docs/ESTADO_ACTUAL.md`, CLAUDE.md. Antes de empezar, revisa si hay PRs abiertos que los toquen y, si los hay, avisa.
- **Agregar en vez de reescribir**: en `src/lib/api/` y en `styles.css`, funciones o clases nuevas al final de su sección, sin reordenar ni reformatear lo que existe.
- **Dependencias**: solo un PR a la vez cambia `package.json`; si dos lo tocan, se mergea uno y el otro se actualiza.

## 11. Reglas de Git

1. No hagas commit ni push directo a `main` ni a `desarrollo`: todo entra por PR. Una regla `deny` bloquea el push directo.
2. Solo si quien te habla lo pide explícitamente después de que le expliques el riesgo, porque pueden borrar trabajo del otro: `git push --force`, `git reset --hard`, `git rebase` sobre ramas compartidas, borrar ramas que no sean tuyas (nunca `desarrollo` ni `main`), reescribir historial. Las más peligrosas, y las que borran cambios sin commit, están en `deny`.
3. Si hay conflictos, **no los resuelvas a ciegas**. Si el conflicto es con un cambio del otro y no está claro qué conservar, pregunta antes. Con el dueño: no le muestres el código; explícale en palabras simples qué choca y qué propones, y sugiérele consultar a Ricardo si choca con su trabajo. Con Ricardo: muéstrale el conflicto y propón una solución.
4. Antes de hacer commit, revisa con `git status` que no se cuelen archivos ajenos a la tarea (imágenes, `.env*`, `supabase/.temp/`, `.claude/settings.local.json`).

## 12. Cuándo preguntar antes de actuar

Detente y pide confirmación si la tarea:

- Toca la base de datos de producción, las políticas RLS, las Edge Functions o la autenticación
- Modifica más de 5 archivos, o archivos que no tienen relación con la tarea
- Requiere instalar una librería nueva
- Implica borrar código, archivos o datos existentes
- Cambia la lógica de puntos Virtus, rangos, medallas o el cálculo de P&L (afecta datos históricos de los usuarios)
- Vuelve a agregar IA o servicios externos de pago

## 13. Verificación y revisión antes de pasar un PR a "listo"

La verificación se hace una vez, al final del cambio, no después de cada edición. La skill [`verify`](.claude/skills/verify/SKILL.md) apunta aquí.

Cuánto comprobar (decisión de Ricardo, 29/12/2026: los modelos nuevos comprueban más por defecto y eso alarga las tareas):

- Mientras trabajas, corre solo los tests de lo que cambiaste; la suite completa, una vez al final.
- No repitas a mano una comprobación que ya pasó si el código no cambió desde entonces.
- No midas rendimiento si la tarea no es de rendimiento. Si lo es, mide antes y después.
- Haz lo que se pidió. Si ves otra mejora, anótala al final y no la hagas; si vale la pena, propón un issue (§10).
- **Excepción:** en migraciones, RLS, Storage, Edge Functions, autenticación, Virtus/medallas, P&L y bugs difíciles de reproducir, comprueba todo lo que haga falta.

Pasos, al terminar el cambio:

1. **Preparar**: desde `trading-mind-coach/`, `node -v` (22.18 o más nuevo) y, si falta `node_modules`, `npm ci`.
2. **Comprobaciones**: `npm run typecheck`, `npm run lint` (0 errores), `npm test` y `npm run build`. Las mismas corre el CI en cada PR; un PR con el CI en rojo no se mergea. Las tres primeras (`scripts/check.sh`) las corre además el hook `Stop` de `.claude/hooks/on-stop.sh` cada vez que Claude termina un turno con código cambiado: si fallan, Claude sigue arreglando.
3. **Revisión de código** del diff con las reglas de [`REVIEW.md`](REVIEW.md) (`/code-review`). Los hallazgos se corrigen o se anotan en la sección "Revisión" del PR.
4. **Revisión con contexto limpio** si el cambio toca SQL, RLS, Storage, Edge Functions, autenticación, Virtus/medallas o P&L. Un error ahí cae sobre datos reales y quien escribió el cambio tiende a no ver sus propios supuestos, así que la revisa el agente `revisor` (`.claude/agents/revisor.md`), que solo ve el diff y el código conectado. En el PR #14 esa revisión encontró seis fallos que la sesión principal no había visto. Una sola pasada sobre el diff final basta.
5. **Ver la app** si el cambio es visual: con `.env.local` apuntando a Staging, `npm run dev` no toca producción; usa una cuenta de prueba de Staging o deja la prueba para el Preview.

**No simular resultados**, porque el PR es lo único que el otro lee antes de mergear. Lo que no se pudo ejecutar se escribe como **no ejecutado** con el motivo. Un fallo se lee y se corrige; no se reintenta hasta que pase.

## 14. Subagentes y modelos

No hay roles fijos ni delegación obligatoria: Claude decide si un subagente ayuda. Conviene para barrer muchos archivos cuando solo importa la conclusión, para partes independientes en paralelo y para la revisión con contexto limpio (§13). No conviene para lo que cabe en dos o tres lecturas, ni para ediciones que dependen del juicio de la sesión principal: cada subagente empieza de cero. El único agente definido es `revisor`, porque fija las prioridades de la revisión de riesgo.

El modelo lo eligen las personas al abrir la sesión. Como referencia: Sonnet para documentación, cambios acotados o solo ejecutar comandos; Opus para el resto. Esfuerzo: medio para empezar; bajo para lo que se revisa de un vistazo; alto para SQL, RLS, auth, Edge Functions, Virtus, P&L o refactorizaciones grandes. Los niveles no equivalen entre modelos: al cambiar de modelo, vuelve a probar cuál conviene. Una tarea por sesión.

## 15. Estado del proyecto y documentación

- [`docs/ESTADO_ACTUAL.md`](docs/ESTADO_ACTUAL.md) es el **único estado vivo**: un resumen vigente y un bloque corto por PR, el más nuevo arriba. Al cerrar una tarea, su bloque va **en el mismo PR** con fecha, quién, rama, qué cambió, qué se comprobó **[C]**, qué quedó pendiente o no se ejecutó **[P]**, riesgos y siguiente paso. Si dos PRs chocan en ese archivo, se conservan los dos bloques. Con más de unos ocho bloques, los más viejos pasan sin cambios a `docs/historial/ESTADO_ACTUAL_HISTORIAL.md`.
- **Decisiones (ADR):** una decisión difícil de deshacer o que se va a cuestionar después se escribe como ADR en [`docs/adr/`](docs/adr/README.md), en el mismo PR. Antes de proponer deshacer algo, revisa si tiene ADR.
- `REVIEW.md` crece solo con reglas que salieron de errores reales repetidos en dos o más PRs.
- La memoria de Claude guarda preferencias de trabajo, nunca estado técnico del proyecto: eso va en `docs/ESTADO_ACTUAL.md`.

## 16. Código limpio y patrones de diseño

Rige para código **nuevo o tocado**. Modelos a imitar: `src/lib/tradeMetrics.ts`, `src/lib/risk.ts`, `src/lib/disciplineScore.ts` (funciones puras, nombres claros, comentario del porqué, con tests).

- **Una responsabilidad por módulo y por función, con nombres que explican la intención.** Si una función necesita un comentario para explicar *qué* hace, extráela y nómbrala; el comentario queda para el *porqué*.
- **Separar lógica, datos y pantalla.** Reglas puras en `src/lib/<tema>-rules.ts` o en el módulo de su tema, sin importar `supabaseClient`; acceso a Supabase en `src/lib/api/`; los componentes solo muestran y llaman. Así la lógica se prueba con `node --test` sin red.
- **Sin números ni textos mágicos:** constantes con nombre (como `RISK_LOCK_DANGER_PCT`). Si un valor está duplicado entre el navegador y una Edge Function, coméntalo en los dos lados.
- **Errores explícitos:** validar los datos al entrar; mensajes al usuario en español y sin detalles internos; no tragar errores de Supabase con un `catch` vacío sin un comentario que diga por qué es seguro.
- **TDD: primero el test que falla** (decisión de Ricardo, 12/12/2026): rojo, después el código mínimo para que pase, y al final se ordena con los tests en verde. Así el test prueba lo que la regla debe hacer, no lo que el código ya hace. Capas: [`docs/PIRAMIDE_TESTING.md`](docs/PIRAMIDE_TESTING.md#cómo-se-trabaja-desde-ahora-tdd).
- **Ejemplos concretos y propiedades** (decisión de Ricardo, 20/12/2026): el test nace de casos «con esto → debe pasar esto» con números, incluido el borde; si la tarea no los trae, pídelos o propónlos antes de programar, porque si el código y el test salen de la misma lectura equivocada, el test pasa igual. Si una regla tiene algo que se cumple siempre (límites, monotonía, idempotencia, fechas), suma una propiedad con fast-check ([TESTING](docs/TESTING.md#tests-de-propiedades-fast-check)).
- **Un E2E es el contrato:** si falla, no lo cambies para que pase. Primero decide con quien te habla si está mal el test o la app. Por eso editar `trading-mind-coach/e2e/` pide permiso y `.github/CODEOWNERS` pide la aprobación del otro.
- **Sin duplicación ni abstracción prematura:** reutilizar lo que existe; un patrón se usa por un problema concreto, no por su nombre.

### Patrones que sí usamos

| Patrón | Problema que resuelve | Dónde en Omega |
|---|---|---|
| **Strategy** | Varias formas de hacer lo mismo elegidas con cadenas de `if`. | Por ejemplo, el drawdown de una cuenta de fondeo (EOD, trailing, diario) como una función por tipo con la misma firma. A veces basta una tabla de datos. |
| **Adapter** | Depender de una interfaz propia y no del servicio externo. | Calendario económico (`economicCalendar.ts` y su Edge Function); en tests se cambia por uno falso. |
| **Inyección de dependencias** | Probar sin servicios reales. | Pasar el reloj (`now`), el cliente o el adaptador como parámetro. |
| **Funciones puras + datos de entrada** | Cálculos repetidos en varias pantallas que se desincronizan. | Métricas, puntaje de disciplina, Virtus: una sola función en `src/lib/`. |

### Código heredado

- No reordenarlo ni reformatearlo por estética ni como parte de otra tarea: mejorarlo solo cuando una tarea lo toca, con cambios pequeños y su test.
- `JournalEntry.tsx` y `Estadisticas.tsx` son grandes y "calientes": separarlos por partes, una por PR y revisando antes si hay PRs abiertos que los toquen, nunca de una vez.
