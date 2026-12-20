# CLAUDE.md — Omega Trading Coach

Este archivo define cómo trabaja Claude en este repositorio. Lo leen todas las sesiones de Claude Code de los dos colaboradores. Cada regla dice por qué existe: si una situación no encaja con el motivo, o algo de este archivo choca con lo que ves en el código, avisa a quien te habla en vez de adivinar.

---

## 1. Sobre el proyecto

**Omega Trading Coach** (nombre interno en el código: *trading-mind-coach*; el proyecto de Supabase se llama *Personal Assistant Trader*) es una plataforma web de journal y coaching para traders de futuros (NASDAQ y S&P 500, cuentas de prop firms). Premia la **disciplina y la ejecución**, no el resultado en dinero.

Qué puede hacer hoy un usuario:

- **Journal diario**: registrar el día (contexto de mercado, top-down, directriz, estado emocional, capturas) y sus **operaciones** (símbolo, long/short, hora y precio de entrada/salida, contratos, SL/TP, P&L, R:R, calidad, si rompió el plan, lección, capturas).
- **Flujo de sesión**: check-in pre-sesión (carrusel de 4 pasos) → Briefing obligatorio → journal → Quiz post-sesión obligatorio → sesión "sellada". Existe la opción de "día sin ejecución".
- **Manual Operativo (Trading Plan)**: plan de trading del usuario y playbook por día de la semana. Si un usuario no tiene plan, la app lo lleva a la pantalla de Bienvenida antes de todo lo demás.
- **Historial y Estadísticas**: revisión por año, mes, semana y día; P&L, Profit Factor, histórico semanal y mensual, gráfico de disciplina.
- **Gamificación Virtus**: puntos por disciplina, 5 rangos (Logos, Ethos, Praxis, Kairos, Omega), medallas ("Museo"), misiones semanales y misiones base.
- **Barra de Ataraxia**: índice de disciplina en vivo (Supabase Realtime) con intervención si el usuario entra en zona de Miedo/Indisciplina.
- **Omega Coach**: dashboard de coaching con briefings, misiones y recaps semanal/mensual. **Ya no usa IA**: desde septiembre de 2026 todo se genera con reglas y plantillas fijas (`src/lib/omegaCoachTemplates.ts`, `src/lib/disciplineScore.ts`). No vuelvas a agregar llamadas a la API de Anthropic ni a otra IA sin que el dueño lo pida.
- **Cuentas de fondeo**: cuentas de prop firm, saldo, eventos de balance y payouts.
- **Conexiones**: crear y administrar a mano las cuentas de fondeo (una réplica de cada cuenta comprada en la prop firm: tipo EVAL/PA, saldo inicial, objetivo, drawdown EOD/trailing/diario). **No hay conexión con brokers**: las operaciones se cargan a mano en el journal (decisión de diciembre de 2026; ver `docs/ESTADO_ACTUAL.md`).
- **Social**: amigos, compartir entradas del journal, feedback, y **Ágoras** (grupos con mensajes, miembros y archivos).
- **Buzón**: notificaciones internas. **Perfil** y **Logros**.

## 2. Stack técnico

| Pieza | Qué se usa |
|---|---|
| Frontend | React 18 + TypeScript 5 (modo `strict`) + Vite 5 |
| Rutas | React Router 7 (`react-router-dom`), páginas cargadas con `lazy()` |
| Datos y auth | Supabase (`@supabase/supabase-js` v2): Postgres, Auth, Storage, Realtime, Edge Functions |
| Estilos | CSS plano en un solo archivo global: `src/styles.css` con variables CSS. **No hay Tailwind ni librería de componentes.** |
| Hosting | Vercel (SPA con rewrite a `index.html` en `vercel.json`). `main` es Production; `desarrollo` y cada PR generan un Preview Deployment. |
| Tests / lint | `node --test` para la lógica de `src/lib/` (Node 22.18+), `deno test` para la Edge Function, Playwright para los E2E (Supabase falso), ESLint 10, Prettier y CI en GitHub Actions. Se trabaja con TDD. Detalle en [`docs/TESTING.md`](docs/TESTING.md) y [`docs/PIRAMIDE_TESTING.md`](docs/PIRAMIDE_TESTING.md). |

## 3. Estructura del repositorio

La app **no** está en la raíz: está en `trading-mind-coach/`. Todos los comandos de npm se corren desde esa carpeta.

```
/                               ← raíz del repo
├── CLAUDE.md                   ← este archivo
├── REVIEW.md                   ← reglas para revisar PRs (sección 13)
├── .claude/                    ← agente `revisor`, skill `verify` y permisos compartidos (`settings.json`)
├── .mcp.json                   ← servidor `supabase-omega` (solo lectura, sección 5)
├── .github/workflows/ci.yml    ← CI: typecheck, lint, tests y build en cada PR
├── .github/dependabot.yml      ← PRs automáticos de dependencias a `desarrollo` (OPERACIONES §10)
├── .github/ISSUE_TEMPLATE/     ← plantillas de issue: bug, funcionalidad y mantenimiento (sección 10)
├── docs/                       ← ESTADO_ACTUAL, FLUJO_DE_RAMAS, TESTING, OPERACIONES, RUNBOOK_INCIDENTES, CONEXIONES_MCP y adr/ (decisiones)
├── *.jpg                       ← imágenes de referencia del diseño (no se usan en la app)
└── trading-mind-coach/         ← la aplicación
    ├── package.json
    ├── vercel.json
    ├── index.html
    ├── public/assets/          ← logos, insignias de rango, medallas, imágenes de onboarding
    ├── src/
    │   ├── main.tsx            ← punto de entrada (providers de Auth y Refresh)
    │   ├── App.tsx             ← rutas y "puertas" (login → plan → app)
    │   ├── styles.css          ← TODOS los estilos y la paleta
    │   ├── pages/              ← una página por ruta
    │   ├── components/         ← modales, tarjetas, barras, layout
    │   ├── contexts/           ← Auth, Refresh, Mailbox, Medal, AtaraxiaRealtime
    │   ├── hooks/
    │   └── lib/                ← lógica y acceso a datos
    │       ├── supabaseClient.ts   ← cliente único de Supabase
    │       ├── api.ts              ← reexporta los módulos de api/ (la app importa de aquí)
    │       ├── api/                ← lecturas/escrituras a Supabase, un módulo por tema (journal, funding, agoras…)
    │       ├── database.types.ts   ← tipos generados del esquema
    │       ├── virtus.ts, medals.ts, missionCatalog.ts, disciplineScore.ts
    │       ├── omegaCoachTemplates.ts, omegaRecap.ts
    │       ├── tradeMetrics.ts, risk.ts, calendar.ts
    │       ├── economicCalendar.ts
    │       └── journalExport.ts, presence.ts, desktopNotifications.ts
    ├── supabase/
    │   ├── config.toml
    │   ├── functions/          ← Edge Functions (Deno)
    │   │   ├── economic-calendar/
    │   │   └── _shared/        ← cors.ts
    │   ├── migrations/         ← migraciones de la CLI (el esquema, ver sección 6)
    │   ├── sql/                ← SQL aplicado a mano hasta el 11/12/2026 (historial congelado)
    │   └── *.sql               ← scripts SQL sueltos ya aplicados (históricos)
    └── .claude/
        └── CLAUDE_INSTRUCTIONS.md  ← guía de identidad visual (ver sección 8)
```

### Rutas de la app (`src/App.tsx`)

Sin sesión se muestra `Login`. Con sesión pero sin Trading Plan se muestra `Bienvenida`. Con todo listo, dentro de `MainLayout`:

| Ruta | Página |
|---|---|
| `/dashboard` | Dashboard (inicio; cualquier ruta desconocida redirige aquí) |
| `/omega-coach` | OmegaDashboard |
| `/manual-operativo` | TradingPlan |
| `/journal/nuevo` | JournalEntry |
| `/historial` | Historial |
| `/estadisticas` | Estadisticas |
| `/social`, `/social/entrada/:id` | Social, SharedEntry |
| `/agoras`, `/agoras/:agoraId` | Agoras, AgoraDetail |
| `/perfil` | Perfil |
| `/buzon` | Buzon |
| `/conexiones` | Conexiones |
| `/logros` | Logros |
| `/preview-medallas` | Galería de diseño de medallas (pública, no lee Supabase) |

## 4. Comandos

Desde `trading-mind-coach/`:

```bash
npm install        # instalar dependencias (la primera vez o si cambió package-lock.json)
npm run dev        # servidor local en http://localhost:5173
npm run build      # revisa tipos (tsc -b) y genera la build. Debe pasar antes de abrir un PR.
npm run preview    # sirve la build en http://localhost:4173
npm run typecheck  # solo revisa tipos
npm run lint       # ESLint (meta: 0 errores)
npm test           # tests de src/lib/*.test.ts con node --test
npm run format -- <archivo>   # Prettier, solo en archivos que tocaste
```

## 5. Supabase: cómo se conecta y modelo de datos

### Conexión

- El navegador usa un único cliente: `src/lib/supabaseClient.ts`. No crees otros clientes en el frontend.
- La sesión se guarda en `localStorage` si el usuario marcó "Recuérdame" y en `sessionStorage` si no (clave `pat_remember_me`).
- Las lecturas y escrituras van en `src/lib/api/`, un módulo por tema (`journal.ts`, `funding.ts`, `agoras.ts`…), y `src/lib/api.ts` las reexporta: la app importa siempre de `lib/api`. Si agregas una consulta nueva, ponla en el módulo de su tema (o en uno nuevo, sumando su `export *` en `api.ts`), no dentro del componente.
- Errores de Edge Functions: usa `readFunctionErrorMessage` de `src/lib/functionsError.ts` para mostrar el mensaje real.

### Variables de entorno

No existe `.env.example`. Las variables que usa el código son:

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_SUPABASE_URL` | `trading-mind-coach/.env.local` y Vercel | URL del proyecto Supabase: Staging en `.env.local` y en Preview/Development de Vercel; Producción solo en Production |
| `VITE_SUPABASE_ANON_KEY` | `trading-mind-coach/.env.local` y Vercel | Llave pública (anon) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Secrets de las Edge Functions (los pone Supabase) | Solo en el servidor |

Cada colaborador necesita su propio `trading-mind-coach/.env.local` con las dos variables `VITE_`. El dueño se las pasa a Ricardo por un canal privado, no por el repo, un PR o un issue.

### Tablas principales (esquema `public`)

- **Journal y operaciones:** `journal_entries` (un registro por día y usuario), `operations` (trades del día, con `journal_entry_id`), `journal_templates`.
- **Sesión:** `pre_session_responses`, `post_session_responses` (está en Realtime para la barra de Ataraxia), `omega_briefings`.
- **Plan:** `trading_plan`, `weekday_playbook`.
- **Virtus y misiones:** `virtus_events` (ledger de puntos), `medal_unlocks`, `weekly_missions`, `ai_missions` (nombre heredado, hoy la usan las misiones por reglas), `core_mission_completions`, `goal_notes` (diario de metas, antes `goal_progress_events`).
- **Fondeo:** `funding_accounts`, `funding_account_balance_events`, `funding_payouts`, `journal_funding_accounts`, `operation_funding_accounts`.
- **Restos de brokers:** las columnas `broker_source` e `is_auto_synced` de `operations` se conservan porque las usan operaciones viejas importadas. No las borres.
- **Social:** `profiles`, `friend_requests`, `journal_shares`, `entry_feedback`, `agoras`, `agora_members`, `agora_join_requests`, `agora_messages`, `agora_files`.
- **Funciones RPC:** `apply_funding_account_pnl`, `apply_mission_progress`, `is_agora_member`, `is_agora_owner`, `search_agoras`, `get_friend_virtus_stage`, `get_agora_member_virtus_stage`, `save_journal_operations`, `replace_virtus_events`, `complete_ai_mission`, entre otras. Los restos de la IA (`trade_embeddings`, `user_rule_chunks`, `match_*`, `get_friend_gamification`) se borraron el 11/12/2026 (`supabase/sql/2026-12-10-borrar-restos-ia.sql`).
- **Storage (buckets):** `journal-screenshots` y `agora-files`.

`src/lib/database.types.ts` se genera del esquema real (11/12/2026) y el cliente está tipado con él (`createClient<Database>`): TypeScript revisa tablas, columnas y argumentos de RPC. Cuando un `.sql` aplicado cambia el esquema, hay que regenerarlo ([OPERACIONES §8](docs/OPERACIONES.md)); si un tipo no coincide con lo que ves en la base, pide a quien te habla que lo regenere.

### Edge Functions (`trading-mind-coach/supabase/functions/`)

- `economic-calendar`: trae el calendario económico desde el servidor (evita problemas de CORS). Es la única.

### Consultar Supabase y Vercel desde Claude Code

- En Claude Code local, Supabase se consulta con el servidor `supabase-omega` de `.mcp.json` (raíz del repo): fijado al proyecto de Omega con `project_ref`, en **solo lectura** y con inicio de sesión OAuth, sin tokens en el repo. Así no se mezcla con los Supabase de otros proyectos de la misma computadora.
- Vercel no usa MCP en Omega: el Preview y el estado del build están en el PR. Para logs, CLI con `--token "$OMEGA_VERCEL_TOKEN"` y `--scope personal-assistant-trader`, nunca `vercel login`.
- Los conectores de claude.ai (Supabase, Vercel) pueden apuntar a otra cuenta: en la carpeta de Omega se desactivan desde `/mcp`.
- Pasos, reglas y problemas comunes: [`docs/CONEXIONES_MCP.md`](docs/CONEXIONES_MCP.md).

## 6. Base de datos: reglas

Hay **dos** proyectos de Supabase (desde el 12/12/2026): **Producción** (`sesnlesjsosxfxuzcfng`, la usan `main` y los usuarios) y **Staging** (la usan los Preview de Vercel y `npm run dev`). Los cambios de esquema son **migraciones** de la CLI de Supabase en `trading-mind-coach/supabase/migrations/`, que se aplican primero en Staging y después en Producción. Pasos en [OPERACIONES §1 y §9](docs/OPERACIONES.md).

1. **Producción: Claude no escribe.** No ejecuta SQL que escriba, no corre `db push`/`migration repair` contra producción, no usa el MCP de Supabase para escribir y no cambia nada en el dashboard, porque un error ahí cae sobre los datos reales de los usuarios. `.claude/settings.json` prohíbe entero todo lo de la CLI que escribe en una base remota o cambia a cuál apunta la carpeta (`db push`, `db reset`, `db pull`, `db dump`, `migration up/down/repair`, `config`, `seed`, `link`), sea cual sea el ref. **Excepción (decisión de Ricardo, 12/12/2026):** Claude redespliega Edge Functions con `supabase functions deploy <nombre> --remote=sesnlesjsosxfxuzcfng --yes` ([OPERACIONES §4](docs/OPERACIONES.md)), solo con el código que ya está en `main`, porque un despliegue no toca datos y se deshace volviendo a desplegar la versión anterior. Sí puede **consultar** producción en solo lectura con el servidor `supabase-omega` (sección 5).
2. **Staging: Claude sí aplica migraciones**, con confirmación (decisión de Ricardo, 12/12/2026): `supabase migration new`, `supabase db diff` y `bash scripts/supabase/push-staging.sh`, que trae el ref de Staging escrito adentro. `supabase db push` directo está prohibido porque, sin `--remote`, va al proyecto enlazado, que en otra computadora puede ser producción. Staging no tiene datos de usuarios y se puede rehacer desde las migraciones.
3. **Todo cambio de esquema** (tablas, columnas, políticas RLS, funciones, triggers, buckets) es un archivo nuevo creado con `supabase migration new <descripcion>` (nombre `AAAAMMDDHHMMSS_descripcion.sql`), con un comentario al inicio en español que explique qué hace y por qué. Una migración ya aplicada en producción **no se edita**: se corrige con otra nueva. `supabase/sql/` queda congelado como historial de lo que se aplicó a mano hasta el 11/12/2026.
4. **Que se pueda correr más de una vez** cuando sea posible (`if not exists`, `if exists`), y **compatible con el código que está en `main`**, porque producción recibe la migración antes que el código.
5. **El CI arma la base desde cero** con todas las migraciones (job «Migraciones desde cero») y la compara con la foto de producción (`supabase/esquema/esquema-produccion.json`). Si una migración cambia el esquema a propósito, el mismo PR refresca la foto **desde Staging** después de aplicarla allí (los dos proyectos tienen el mismo esquema) y regenera los tipos ([OPERACIONES §1](docs/OPERACIONES.md)), así el CI queda en verde antes de tocar producción.
6. **El PR que trae una migración** lo dice en la descripción ("**Toca la base de datos: sí**"), con qué archivo y en qué paso se aplica. Claude lo revisa con la revisión con contexto limpio (sección 13). Orden: Staging (Claude o quien abrió el PR) → foto y tipos → probar el Preview → `db push` a Producción → merge. A producción la empuja quien abrió el PR si es Ricardo; si el PR es del dueño, la empuja Ricardo (al dueño no se le piden comandos). Nunca Claude.
7. Toda tabla con datos de usuario tiene RLS activado y políticas que limitan cada fila a su dueño (`user_id = auth.uid()`). Si el cliente necesita escribir en una tabla, la política de `insert`/`update` tiene que existir (ver `supabase/fix_briefing_rls.sql` como ejemplo).
8. Nunca borres tablas ni columnas con datos sin que Ricardo lo apruebe por escrito en la conversación, porque el borrado no se puede deshacer; prefiere renombrar o dejar de usar. Con una tabla o columna vacía basta revisarlo en el PR.
9. Probar un Preview escribe en **Staging**, no en producción. Staging se comparte entre los PRs abiertos de los dos: si una migración de un PR que se abandona ya está en Staging, avisa a quien te habla para deshacerla ([OPERACIONES §9](docs/OPERACIONES.md)).

## 7. Seguridad

- Nunca escribas llaves, tokens ni contraseñas en el código. Van en `.env.local`, que no se sube a Git (está en `trading-mind-coach/.gitignore`).
- Nunca hagas commit de archivos `.env*`, `node_modules/`, `dist/` ni `.claude/settings.local.json`.
- La `service_role` key de Supabase no se usa en código que corre en el navegador. Solo existe dentro de las Edge Functions, porque salta todas las políticas RLS.
- No pegues correos, llaves ni datos personales de usuarios en commits, PRs, issues ni comentarios de código.

## 8. Diseño y convenciones de código

### Identidad visual ("Ágora Nocturna")

La guía completa está en `trading-mind-coach/.claude/CLAUDE_INSTRUCTIONS.md`. Úsala para todo lo visual. Los rangos y puntos de Virtus están en `src/lib/virtus.ts`.

- Tipografías: **Cinzel** para títulos, insignias y textos del Coach; **Inter** para datos, tablas, botones y UI.
- Colores: usa siempre las variables de `:root` en `src/styles.css` (`--bg-app`, `--bg-surface`, `--border-subtle`, `--text-primary`, `--text-muted`, `--accent-gold`, `--accent-bronze`, `--trade-bullish`, `--trade-bearish`, `--accent-sapphire`, `--accent-terracota`). No inventes colores sueltos. Para **texto** con esos acentos usa su variante `-text` (`--trade-bearish-text`, `--trade-bullish-text`, `--accent-sapphire-text`, `--accent-bronze-text`, `--accent-terracota-text`): los acentos no llegan al contraste WCAG AA (4,5:1) sobre los fondos oscuros y quedan para fondos, bordes y gráficos. Lo comprueba `e2e/contraste.spec.ts`.
- Nada de `<select>` genéricos en formularios: usa botones tipo "pill", toggles y selectores visuales.
- Transiciones suaves (0.3s ease) en todo lo clickeable, skeletons mientras carga y "empty states" con mensaje en vez de pantallas vacías.

### Código

- TypeScript estricto. No uses `any` salvo que no haya alternativa, y explica por qué.
- Componentes en `PascalCase`, uno por archivo, con `export default`. Páginas en `src/pages/`, piezas reutilizables y modales en `src/components/`.
- Estado global con React Context (`src/contexts/`). No agregues Redux, Zustand ni similares sin aprobación.
- Estilos: agrega clases en `src/styles.css`. No agregues Tailwind, CSS-in-JS ni librerías de UI sin aprobación.
- Textos de la interfaz: en **español**. Comentarios del código: en español, explicando el *porqué*.
- Nuevas páginas: regístralas en `src/App.tsx` con `lazy()` y en el menú de `MainLayout` si corresponde.
- Modales: usa el hook `useDialog` (`src/hooks/useDialog.ts`) y pon en el panel `role="dialog"`, `aria-modal="true"`, un nombre (`aria-labelledby` o `aria-label`) y `tabIndex={-1}`, para que se puedan usar con teclado (foco adentro, Tab atrapado, Escape y foco de vuelta). Lo comprueba `e2e/teclado.spec.ts`.
- TDD: toda lógica nueva o corregida empieza por un test que falla (sección 16).
- Prettier se aplica solo a los archivos que tocas (`npm run format -- <archivo>`), nunca a todo el proyecto: generaría conflictos con el trabajo del otro.

---

## 9. Quién trabaja aquí

| Persona | GitHub | Rol |
|---|---|---|
| **Dueño del proyecto** (mantenedor principal) | `juanpablotortolero-spec` | No es técnico. Desarrolla apoyándose en Claude: pide cambios, abre PRs, prueba el Preview de Vercel y hace merge. |
| **Ricardo** (responsable técnico) | `ricarditodev` | Desarrollador con base técnica. Desarrolla apoyándose en Claude: abre PRs, revisa código, hace merge y publica en producción. |

Los dos usan Claude Code, cada uno en su copia local del repo, y **los dos tienen los mismos permisos**: cada uno puede hacer los cambios que crea convenientes, abrir PRs y hacer merge de sus PRs.

Desde el 11/12/2026 el dueño le dio a Ricardo control total para mejorar el proyecto según su criterio: lo que Ricardo decide (publicar `desarrollo` en `main`, borrar datos, dependencias nuevas, cambios de Virtus o P&L) no necesita aviso ni visto bueno del dueño. El dueño sigue haciendo cambios, así que traer `desarrollo` antes de cada tarea (sección 10) sigue valiendo.

### Cómo saber con quién hablas

Al empezar una sesión, revisa quién está trabajando con `git config user.email` o `gh api user --jq .login`. Si no está claro, pregunta una sola vez: "¿Eres el dueño del proyecto o Ricardo?".

### Cómo comportarte con el dueño (no técnico)

- Habla en **español simple, sin jerga**. Si tienes que usar una palabra técnica, explícala en una frase.
- **Encárgate tú de todo Git**: actualizar `desarrollo`, crear la rama, commits, push, abrir el PR y hacer el merge cuando él lo pida. Nunca le pidas que ejecute comandos, que resuelva conflictos ni que lea código.
- **Issues** (sección 10): cuando te pida algo o te cuente un bug, busca si ya hay un issue; si no, créalo tú con la plantilla que corresponde y con sus palabras, asígnaselo y pásale el link. No le pidas que llene plantillas. Antes de tomar un issue, mira que no esté asignado a Ricardo.
- Antes de programar, cuéntale en 2 o 3 frases qué vas a hacer y cómo se va a ver, y espera su "ok".
- Al terminar, dale: el link del PR, el link del Preview de Vercel (aparece en el PR unos minutos después) y una lista corta de **qué probar y cómo**, paso a paso.
- **Merge**: cuando él diga que el Preview se ve bien y pida mergear, hazlo tú: a `desarrollo` con squash (`gh pr merge <número> --squash --delete-branch`), siempre que `npm run build` haya pasado y la rama esté al día con `desarrollo`. Para publicar en producción (`desarrollo` → `main`), explícale que eso publica también el trabajo de Ricardo y sugiérele avisarle antes (sección 10).
- Si la tarea toca la base de datos, la autenticación o borra algo, explícale el riesgo en palabras simples y sugiérele avisar a Ricardo antes de mergear.

### Cómo comportarte con Ricardo

- Puedes hablar en términos técnicos, pero Ricardo está aprendiendo: cuando expliques algo nuevo, explica el porqué.
- Si Ricardo pide ayuda con un ejercicio o para aprender, dale pistas, pseudocódigo o algoritmos en vez de la solución completa. Si pide que implementes una tarea del proyecto, impleméntala.
- Ricardo puede pedirte que revises PRs (suyos o del dueño): revisa código, SQL, seguridad (RLS, llaves) y que `npm run build` pase.

## 10. Flujo de trabajo en equipo

### Ramas: `desarrollo` → `main`

El detalle y los casos especiales están en [`docs/FLUJO_DE_RAMAS.md`](docs/FLUJO_DE_RAMAS.md). En resumen:

| Rama | Para qué | Vercel |
|---|---|---|
| `main` | Lo que usan los usuarios. Solo recibe PRs desde `desarrollo` (o un `hotfix/`). | **Production** |
| `desarrollo` | Integración: aquí se juntan los trabajos terminados de los dos y se prueban juntos. | Preview con URL fija de la rama |
| `feature/…`, `fix/…`, `docs/…`, `db/…` (local) o `claude/…` (hilos de Proyectos) | **Una rama por trabajo**, creada desde `desarrollo`. | Preview propio del PR |
| `hotfix/…` | Arreglo urgente de algo roto en producción. Se crea desde `main`. | Preview propio del PR |

Por qué: `main` es producción y Vercel la publica en cuanto avanza. Con `desarrollo` en medio, los cambios de los dos se prueban juntos antes de llegar a los usuarios.

### Traer los cambios del otro antes de empezar

Los dos están haciendo cambios **en paralelo**, así que `desarrollo` cambia seguido sin que tú lo sepas. Si no lo traes, trabajas sobre código viejo y aparecen conflictos o trabajo repetido. Por eso, antes de cada tarea, trae lo nuevo:

1. **Al empezar cada sesión y antes de cada tarea**: `git fetch origin` y compara (`git log --oneline desarrollo..origin/desarrollo`). Si hay commits nuevos: `git checkout desarrollo && git pull origin desarrollo` antes de crear tu rama.
2. **Cuéntale a quien te habla qué cambió**: resumen corto (en español simple si es el dueño) de los PRs que el otro mergeó desde la última vez, para que nadie trabaje sobre algo que ya cambió o que ya está hecho.
3. **Antes de abrir un PR y antes de mergear**: vuelve a `git fetch origin`. Si `desarrollo` avanzó, tráelo a tu rama con `git merge origin/desarrollo`, vuelve a correr `npm run build` y, si algo del otro cambió cómo funciona tu parte, avisa.
4. **Si tienes cambios sin guardar** cuando aparecen cambios nuevos, primero haz commit en tu rama y después trae `desarrollo`. Nunca descartes trabajo local para poder actualizar.
5. **Si el otro cambió algo de la base de datos** (una migración nueva en `supabase/migrations/`), avisa a quien te habla: puede que la app necesite ese SQL aplicado para funcionar.

### Issues: la lista de pendientes

Los pendientes viven en los [issues de GitHub](https://github.com/juanpablotortolero-spec/Omega-Trading-Coach/issues) desde el 18/12/2026 (decisión de Ricardo). Por qué: es una sola lista que ven los dos y sus sesiones de Claude, el dueño puede reportar un bug desde la web o el celular sin pasar por Ricardo, y cada bug queda unido al PR que lo corrige (lo que necesita `/eval-builder`, paso 3 del ciclo).

- **Un issue por tarea**, con una de las tres plantillas, que pone su etiqueta: `bug` (algo no funciona), `funcionalidad` (algo nuevo o distinto que el usuario ve) o `mantenimiento` (trabajo técnico sin cambio visible: monitoreo, backups, dependencias, deuda técnica, rendimiento). Lo que se arregla en unos 5 minutos no necesita issue.
- **Cada uno se asigna su issue** antes de empezar, para que el otro sepa que ya está tomado. No trabajes un issue asignado al otro.
- **El PR lo nombra con «Closes #N»** en el cuerpo y en el mensaje de al menos un commit. Por qué los dos: la rama por defecto del repo es `main`, así que GitHub no cierra el issue al mergear en `desarrollo`; con el squash el mensaje de los commits pasa al commit de `desarrollo`, y el issue se cierra solo cuando ese commit llega a `main`. Así, **issue cerrado = ya está en producción**.
- **Bug → PR «Corregir …»** con «Closes #N» e «Introducido en #N» (paso 3 del ciclo).
- **`docs/ESTADO_ACTUAL.md` sigue siendo el estado** (qué se hizo, qué se comprobó, qué decisiones hay); los issues son la lista de lo que falta. No copies uno en el otro: el bloque del PR menciona el issue y listo.

### Ciclo de cada tarea

1. **Leer el estado**: el resumen y el último bloque de [`docs/ESTADO_ACTUAL.md`](docs/ESTADO_ACTUAL.md). **Elegir el issue** y asignártelo (o crearlo con su plantilla), salvo que sea un arreglo de 5 minutos.
2. **Sincronizar** (siempre, ver arriba) y **crear una rama nueva desde `desarrollo`**, en minúsculas y con guiones:
   - `feature/<descripcion>` para funcionalidades nuevas (ej. `feature/filtro-por-simbolo`)
   - `fix/<descripcion>` para corregir errores (ej. `fix/capturas-journal`)
   - `docs/<descripcion>` para documentación
   - `db/<descripcion>` si el cambio es solo SQL
   - En los hilos de Proyectos de Claude la rama la asigna el sistema (`claude/…`): úsala, pero créala igual desde `origin/desarrollo`.
3. **Trabajar con commits pequeños** y mensajes claros en español, en infinitivo (ej. "Agregar filtro por símbolo en Historial").
   - Un PR que corrige un bug se titula **«Corregir …»** (ej. "Corregir capturas del journal") y su cuerpo dice **«Introducido en #N»** con el PR que trajo el bug (o «Introducido en: desconocido» si no se encuentra). Por qué: `/eval-builder` de Claude Code mide qué bugs reales se le escapan a `/code-review` usando los PRs que los introdujeron, y necesita unos 20 casos para dar una nota estable (decisión de Ricardo, 17/12/2026).
4. **Verificar** (sección 13): typecheck, lint, tests y build desde `trading-mind-coach/`.
5. **Push y PR contra `desarrollo`**, abierto como **borrador** hasta que la verificación pase. Cuerpo del PR en español (simple si es el dueño):
   - **Qué cambió**, visto desde el usuario
   - **Cómo probarlo** en el Preview de Vercel, paso a paso
   - **Toca la base de datos:** sí/no (si es sí, qué archivo SQL y cuándo aplicarlo)
   - **Comandos ejecutados** y su resultado real
   - **No ejecutado** y por qué (nunca simular un resultado)
   - **Riesgos** y **Revisión** (hallazgos de la revisión de la sección 13)
   - **Closes #N** con el issue que resuelve (ver «Issues: la lista de pendientes»)
   - **Introducido en #N**, solo si el PR corrige un bug (ver paso 3)
6. **Revisar y pasar a "listo"**: revisión de código según [`REVIEW.md`](REVIEW.md); con hallazgos corregidos o anotados, el PR pasa de borrador a listo.
7. **Probar el Preview** del PR: lo prueba quien lo abrió. Si afecta algo que el otro está trabajando, avísale.
8. **Merge a `desarrollo`**: lo hace **quien abrió el PR** (o su Claude, cuando lo pida), con "Squash and merge", con la rama al día con `desarrollo`. Después se borra la rama.
9. **Actualizar el estado**: el bloque de la tarea en `docs/ESTADO_ACTUAL.md` va **en el mismo PR** (sección 15).

### Publicar en producción (`desarrollo` → `main`)

1. Cuando `desarrollo` tiene un conjunto de cambios listo, cualquiera de los dos abre un PR **de `desarrollo` a `main`**. Su descripción lista los PRs que incluye y los `.sql` que necesitan estar aplicados.
2. Se prueba el Preview de `desarrollo` (o del PR) con una cuenta de prueba. Si publica el dueño, antes avisa a Ricardo, porque ese merge publica también su trabajo y Ricardo es quien responde por producción. Si publica Ricardo, no hace falta avisar al dueño.
3. Merge con **"Create a merge commit"** (no squash), para que `desarrollo` y `main` sigan compartiendo historia. **No se borra `desarrollo`.**
4. Si algo sale mal en producción: rollback desde Vercel al despliegue anterior y un `hotfix/` (ver `docs/FLUJO_DE_RAMAS.md`).

### Quién hace qué

| Tipo de cambio | Prueba el Preview | Revisa el código | Hace merge |
|---|---|---|---|
| Visual o funcional | Quien abrió el PR | Claude (revisión de la sección 13) antes de pasar a listo | Quien abrió el PR, a `desarrollo` |
| Base de datos (SQL), auth o borrado de datos | Quien abrió el PR | Claude, con la revisión con contexto limpio del paso 4 de la sección 13; recomendable que el otro también lo mire | Quien abrió el PR, después de aplicar el SQL |
| Solo documentación | No hace falta | Claude | Quien abrió el PR, a `desarrollo` |
| Publicar `desarrollo` → `main` | Quien abre ese PR | Claude revisa que no falte ningún SQL | Quien abrió el PR (el dueño, después de avisar a Ricardo) |

Cualquiera de los dos puede pedir la opinión del otro en un PR, pero no es obligatorio. No mergees PRs del otro salvo que él lo pida.

### Merge hecho por Claude

Claude **puede hacer el merge** de un PR a `desarrollo` (en sesión local o en un hilo de Proyectos) cuando quien le habla se lo pide en la conversación ("mergea", "fusiona", "haz el merge"). Esa petición es la autorización. Antes de mergear comprueba, y lo dice en su respuesta:

1. Que el PR va contra `desarrollo`, lo abrió quien le habla (o su Claude) y no es un PR del otro (salvo que el otro lo pida).
2. Que la rama está al día con `desarrollo` (`git fetch origin` y `git merge origin/desarrollo` si hace falta) y sin conflictos.
3. Que `npm run build` pasó en el último commit (o que el PR es solo de documentación o configuración y no toca la app) y que el check de Vercel no está en rojo.
4. Que la revisión de la sección 13 está hecha y, si el PR trae `.sql`, que quien le habla confirmó que ya está aplicado.

Merge con squash y borrando la rama: `gh pr merge <número> --squash --delete-branch` (o la API de GitHub con `merge_method=squash`). Si algo de la lista falla, no mergea y explica qué falta. No mergea a `main` sin que quien le habla lo pida explícitamente para ese PR; si es el dueño, además confirma que avisó a Ricardo.

### Cómo no pisarse trabajando en paralelo

- **Una tarea = una rama = un PR.** Ramas cortas: idealmente se mergean en 1 a 3 días.
- **Nunca trabajes en la rama del otro.** No hagas commit, push, rebase ni borres ramas que no creaste en esta sesión. Si necesitas algo de otra rama, espera a que se mergee a `desarrollo`.
- **Avisar antes de tocar archivos "calientes".** Estos archivos los tocan casi todas las tareas y generan conflictos: los módulos de `src/lib/api/` más usados (`journal.ts`, `missions.ts`), `src/styles.css`, `src/App.tsx`, `src/components/MainLayout.tsx`, `src/lib/database.types.ts`, `package.json` / `package-lock.json`, `docs/ESTADO_ACTUAL.md`. Antes de empezar, revisa si hay PRs abiertos que los toquen. Si los hay, avisa a quien te habla.
- **Agregar en vez de reescribir.** En los módulos de `src/lib/api/` y en `styles.css` agrega funciones o clases nuevas al final de su sección en vez de reordenar o reformatear lo que ya existe. No hagas cambios de formato masivos.
- **Mantener la rama al día** con `git fetch origin && git merge origin/desarrollo` (no rebase) y vuelve a correr `npm run build`.
- **Dependencias nuevas**: solo una persona a la vez cambia `package.json`; si dos PRs lo tocan, se mergea uno y el otro se actualiza.

## 11. Reglas de Git

1. No hagas commit ni push directo a `main` ni a `desarrollo`: `main` se publica sola en Vercel y `desarrollo` es donde se junta el trabajo de los dos. Todo entra por PR: los trabajos a `desarrollo`; a `main` solo PRs desde `desarrollo` o desde un `hotfix/`.
2. Solo si quien te habla lo pide explícitamente después de que le expliques el riesgo, porque pueden borrar trabajo del otro: `git push --force`, `git reset --hard`, `git rebase` sobre ramas compartidas, borrar ramas que no sean tuyas (nunca `desarrollo` ni `main`), reescribir historial.
3. Si hay conflictos, **no los resuelvas a ciegas**. Si el conflicto es con un cambio del otro y no está claro qué versión conservar, pregunta antes. Con el dueño: no le muestres el código del conflicto; explícale en palabras simples qué choca y qué propones, y sugiérele consultar a Ricardo si el choque es con su trabajo. Con Ricardo: muéstrale el conflicto y propón una solución.
4. Antes de hacer commit, revisa con `git status` que no se cuelen archivos que no tienen que ver con la tarea (imágenes, `.env*`, `supabase/.temp/`, `.claude/settings.local.json`).

## 12. Cuándo preguntar antes de actuar

Detente y pide confirmación si la tarea:

- Toca la base de datos de producción, las políticas RLS, las Edge Functions o la autenticación
- Modifica más de 5 archivos, o archivos que no tienen relación con la tarea
- Requiere instalar una librería nueva
- Implica borrar código, archivos o datos existentes
- Cambia la lógica de puntos Virtus, rangos, medallas o el cálculo de P&L (afecta datos históricos de los usuarios)
- Vuelve a agregar IA o servicios externos de pago

## 13. Verificación y revisión antes de pasar un PR a "listo"

La verificación se hace una vez, al final del cambio, no después de cada edición. La skill [`verify`](.claude/skills/verify/SKILL.md) apunta aquí; está escrito en este archivo porque los hilos de Proyectos de Claude no cargan `.claude/agents/` ni `.claude/skills/`.

1. **Preparar**: desde `trading-mind-coach/`, comprobar `node -v` (22.18 o más nuevo) y, si falta `node_modules`, `npm ci`.
2. **Comprobaciones**: `npm run typecheck`, `npm run lint` (0 errores), `npm test` y `npm run build`. Las mismas corre el CI en cada PR; un PR con el CI en rojo no se mergea. Las tres primeras (`scripts/check.sh`) las corre además el hook `Stop` de `.claude/hooks/on-stop.sh` cada vez que Claude termina un turno con código cambiado: si fallan, Claude sigue arreglando.
3. **Revisión de código** del diff del PR con las reglas de [`REVIEW.md`](REVIEW.md) (en Claude Code, `/code-review`). Los hallazgos se corrigen o se anotan en la sección "Revisión" del cuerpo del PR.
4. **Revisión con contexto limpio** si el cambio toca SQL, políticas RLS, Storage, Edge Functions, autenticación, puntos Virtus/medallas o el cálculo de P&L. En esos casos un error cae sobre datos reales y quien escribió el cambio tiende a no ver sus propios supuestos, así que la revisión la hace un subagente que solo ve el diff y el código conectado (en local, el agente `revisor`; en un hilo de Proyectos, la herramienta Agent con las reglas de `.claude/agents/revisor.md`). En el PR #14 esa revisión encontró seis fallos que la sesión principal no había visto. Una sola pasada sobre el diff final basta.
5. **Ver la app** si el cambio es visual: con `.env.local` apuntando a Staging, `npm run dev` no toca producción; usa una cuenta de prueba de Staging o deja la prueba para el Preview.

**No simular resultados**, porque el PR es lo único que el otro lee antes de mergear. Lo que no se pudo ejecutar se escribe como **no ejecutado** con el motivo. Un fallo se lee y se corrige; no se reintenta hasta que pase.

## 14. Subagentes y modelos

### Cuándo delegar

No hay roles fijos ni delegación obligatoria: Claude decide si un subagente ayuda. Conviene cuando:

- hay que barrer muchos archivos y solo importa la conclusión (así la sesión principal no se llena de lecturas);
- hay partes independientes que se pueden hacer en paralelo;
- hace falta una mirada sin los supuestos de quien escribió el cambio: la revisión del paso 4 de la sección 13.

No conviene para lo que cabe en dos o tres lecturas directas, ni para ediciones que dependen del juicio de la sesión principal: cada subagente empieza de cero y vuelve a leer lo que la sesión ya sabe.

El único agente definido es `revisor` (`.claude/agents/revisor.md`), porque fija las prioridades de la revisión de riesgo. Para buscar o editar se usan los agentes generales de Claude Code.

### Modelos

Lo eligen las personas al abrir la sesión. Como referencia: Sonnet para documentación, cambios acotados o solo ejecutar comandos; Opus para el resto; esfuerzo alto para SQL, RLS, auth, Edge Functions, Virtus, P&L o refactorizaciones grandes. Una tarea por sesión: cerrar al terminar y abrir otra con un plan corto.

## 15. Estado del proyecto y documentación

- [`docs/ESTADO_ACTUAL.md`](docs/ESTADO_ACTUAL.md) es el **único estado vivo**: un resumen vigente y un bloque corto por PR, el más nuevo arriba.
- Al empezar: leer el resumen y el último bloque. Al cerrar una tarea: agregar su bloque **en el mismo PR** con fecha, quién (dueño o Ricardo), rama, qué cambió, qué se comprobó **[C]**, qué quedó pendiente o no se ejecutó **[P]**, riesgos y el siguiente paso. Si dos PRs chocan en ese archivo, se conservan los dos bloques.
- Cuando haya más de unos ocho bloques, mover los más viejos, sin cambiarlos, a `docs/historial/ESTADO_ACTUAL_HISTORIAL.md`.
- **Decisiones (ADR):** una decisión difícil de deshacer o que se va a cuestionar después (elegir o dejar un servicio, quitar una funcionalidad, cambiar cómo se guardan los datos o el flujo de trabajo) se escribe como ADR en [`docs/adr/`](docs/adr/README.md), en el mismo PR. Antes de proponer deshacer algo, revisar si tiene ADR.
- `REVIEW.md` crece solo con reglas que salieron de errores reales repetidos en dos o más PRs.
- La memoria de Claude guarda preferencias de trabajo, nunca estado técnico del proyecto: eso va en `docs/ESTADO_ACTUAL.md`.

## 16. Código limpio y patrones de diseño

Rige para código **nuevo o tocado**. Modelos a imitar: `src/lib/tradeMetrics.ts`, `src/lib/risk.ts`, `src/lib/disciplineScore.ts` (funciones puras, nombres claros, comentario del porqué, con tests).

- **Una responsabilidad por módulo y por función; nombres que explican la intención.** Si una función necesita un comentario para explicar *qué* hace, extraerla y nombrarla. El comentario queda para el *porqué*.
- **Separar lógica de datos y de pantalla.** Reglas puras (cálculos, validaciones, transformaciones) en `src/lib/<tema>-rules.ts` o en el módulo de su tema, sin importar `supabaseClient`; acceso a Supabase en el módulo de su tema en `src/lib/api/`; los componentes solo muestran y llaman. Así la lógica se prueba con `node --test` sin red.
- **Sin números ni textos mágicos:** constantes con nombre (como `RISK_LOCK_DANGER_PCT`). Si un valor está duplicado entre el navegador y una Edge Function, comentarlo en los dos lados.
- **Errores explícitos:** validar los datos al entrar (formularios, respuestas de servicios externos); mensajes al usuario en español y sin detalles internos; no tragar errores de Supabase con un `catch` vacío sin un comentario que diga por qué es seguro.
- **TDD: primero el test que falla.** Decisión de Ricardo (12/12/2026): toda funcionalidad nueva y todo arreglo de bug empiezan por un test que falla (rojo), después el código mínimo para que pase (verde) y al final se ordena con los tests en verde. Así el test prueba lo que la regla debe hacer, no lo que el código ya hace. En qué capa va cada test: [`docs/PIRAMIDE_TESTING.md`](docs/PIRAMIDE_TESTING.md#cómo-se-trabaja-desde-ahora-tdd).
- **Sin duplicación ni abstracción prematura:** reutilizar lo que existe; un patrón se usa por un problema concreto, no por su nombre.

### Patrones que sí usamos (y dónde)

| Patrón | Problema que resuelve | Dónde en Omega |
|---|---|---|
| **Strategy** (estrategia) | Varias formas de hacer lo mismo que hoy se eligen con cadenas de `if`. | Reglas que cambian por tipo: por ejemplo, el drawdown de una cuenta de fondeo (EOD, trailing, diario) como una función por tipo con la misma firma. A veces basta una tabla de datos en vez de clases. |
| **Adapter** (adaptador) | Que el resto del código dependa de una interfaz propia y no del servicio externo. | Calendario económico (`economicCalendar.ts` y su Edge Function); en tests se cambia por uno falso. |
| **Inyección de dependencias** | Probar sin servicios reales. | Pasar el reloj (`now`), el cliente o el adaptador como parámetro a la lógica que los necesita, en vez de importarlos adentro. |
| **Funciones puras + datos de entrada** | Cálculos repetidos en varias pantallas que se desincronizan. | Métricas, puntaje de disciplina, Virtus: una sola función en `src/lib/` usada por todas las pantallas. |

### Código heredado

- No reordenarlo ni reformatearlo por estética ni como parte de otra tarea: mejorarlo solo cuando una tarea lo toca, con cambios pequeños y su test.
- `api.ts` ya está separado por temas en `src/lib/api/` (12/12/2026). `JournalEntry.tsx` y `Estadisticas.tsx` son grandes y "calientes" (sección 10): separarlos por partes, una parte por PR y revisando antes si hay PRs abiertos que los toquen, nunca de una vez.
- El plan de pruebas y rendimiento está en [`docs/PIRAMIDE_TESTING.md`](docs/PIRAMIDE_TESTING.md).
