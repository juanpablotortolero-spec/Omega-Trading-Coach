# CLAUDE.md — Omega Trading Coach

Este archivo define cómo trabaja Claude en este repositorio. Lo leen todas las sesiones de Claude Code de todos los colaboradores. Respétalo siempre. Si algo de este archivo choca con lo que ves en el código, avisa a quien te habla en vez de adivinar.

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
- **Conexiones**: importar trades por CSV (Tradovate, NinjaTrader, TradingView, Lucid) o sincronizar con la API de Tradovate.
- **Social**: amigos, compartir entradas del journal, feedback, y **Ágoras** (grupos con mensajes, miembros y archivos).
- **Buzón**: notificaciones internas. **Perfil** y **Logros**.

## 2. Stack técnico

| Pieza | Qué se usa |
|---|---|
| Frontend | React 18 + TypeScript 5 (modo `strict`) + Vite 5 |
| Rutas | React Router 7 (`react-router-dom`), páginas cargadas con `lazy()` |
| Datos y auth | Supabase (`@supabase/supabase-js` v2): Postgres, Auth, Storage, Realtime, Edge Functions |
| Otras librerías | `papaparse` (lectura de CSV) |
| Estilos | CSS plano en un solo archivo global: `src/styles.css` con variables CSS. **No hay Tailwind ni librería de componentes.** |
| Hosting | Vercel (SPA con rewrite a `index.html` en `vercel.json`). Cada PR genera un Preview Deployment. |
| Tests / lint | No hay tests ni ESLint configurados. La verificación mínima es `npm run build`. |

## 3. Estructura del repositorio

La app **no** está en la raíz: está en `trading-mind-coach/`. Todos los comandos de npm se corren desde esa carpeta.

```
/                               ← raíz del repo
├── CLAUDE.md                   ← este archivo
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
    │       ├── api.ts              ← casi todas las lecturas/escrituras a Supabase
    │       ├── database.types.ts   ← tipos generados del esquema
    │       ├── virtus.ts, medals.ts, missionCatalog.ts, disciplineScore.ts
    │       ├── omegaCoachTemplates.ts, omegaRecap.ts
    │       ├── tradeMetrics.ts, risk.ts, calendar.ts
    │       ├── csvSync.ts, tradovateApi.ts, economicCalendar.ts
    │       └── journalExport.ts, presence.ts, desktopNotifications.ts
    ├── supabase/
    │   ├── config.toml
    │   ├── functions/          ← Edge Functions (Deno)
    │   │   ├── economic-calendar/
    │   │   ├── tradovate-connect/
    │   │   ├── tradovate-sync/
    │   │   └── _shared/        ← cors.ts, tradovate.ts
    │   ├── sql/                ← scripts SQL con fecha (ver sección 6)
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
```

## 5. Supabase: cómo se conecta y modelo de datos

### Conexión

- El navegador usa un único cliente: `src/lib/supabaseClient.ts`. No crees otros clientes en el frontend.
- La sesión se guarda en `localStorage` si el usuario marcó "Recuérdame" y en `sessionStorage` si no (clave `pat_remember_me`).
- Las lecturas y escrituras van en `src/lib/api.ts`. Si agregas una consulta nueva, ponla ahí (o en un archivo de `src/lib/`), no dentro del componente.
- Errores de Edge Functions: usa `readFunctionErrorMessage` de `src/lib/functionsError.ts` para mostrar el mensaje real.

### Variables de entorno

No existe `.env.example`. Las variables que usa el código son:

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_SUPABASE_URL` | `trading-mind-coach/.env.local` y Vercel | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | `trading-mind-coach/.env.local` y Vercel | Llave pública (anon) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Secrets de las Edge Functions (los pone Supabase) | Solo en el servidor |

Cada colaborador necesita su propio `trading-mind-coach/.env.local` con las dos variables `VITE_`. El dueño se las pasa a Ricardo por un canal privado, **nunca** por el repo, un PR o un issue.

### Tablas principales (esquema `public`)

- **Journal y operaciones:** `journal_entries` (un registro por día y usuario), `operations` (trades del día, con `journal_entry_id`), `journal_templates`, `trade_embeddings` (histórico).
- **Sesión:** `pre_session_responses`, `post_session_responses` (está en Realtime para la barra de Ataraxia), `omega_briefings`.
- **Plan:** `trading_plan`, `weekday_playbook`, `user_rule_chunks`.
- **Virtus y misiones:** `virtus_events` (ledger de puntos), `medal_unlocks`, `weekly_missions`, `ai_missions` (nombre heredado, hoy la usan las misiones por reglas), `core_mission_completions`, `goal_notes` (diario de metas, antes `goal_progress_events`).
- **Fondeo:** `funding_accounts`, `funding_account_balance_events`, `funding_payouts`, `journal_funding_accounts`, `operation_funding_accounts`.
- **Conexiones:** `broker_connections`.
- **Social:** `profiles`, `friend_requests`, `journal_shares`, `entry_feedback`, `agoras`, `agora_members`, `agora_join_requests`, `agora_messages`, `agora_files`.
- **Funciones RPC:** `apply_funding_account_pnl`, `apply_mission_progress`, `is_agora_member`, `is_agora_owner`, `search_agoras`, `get_friend_virtus_stage`, `get_agora_member_virtus_stage`, `match_trades`, entre otras.
- **Storage (buckets):** `journal-screenshots` y `agora-files`.

Ojo: `src/lib/database.types.ts` está **desactualizado**. Todavía lista tablas que se borraron al quitar la IA (`omega_audits`, `virtus_ai_events`, `psychological_growth_events`, `ai_session_verdicts`, `goal_progress_events`). No las uses. Si necesitas saber el esquema real, pídele a quien te habla que lo confirme en el dashboard de Supabase.

### Edge Functions (`trading-mind-coach/supabase/functions/`)

- `economic-calendar`: trae el calendario económico desde el servidor (evita problemas de CORS).
- `tradovate-connect`: conecta la cuenta de Tradovate del usuario.
- `tradovate-sync`: trae las operaciones cerradas de hoy desde Tradovate. No escribe en la base; el navegador las guarda con la misma lógica que el CSV.

## 6. Base de datos: reglas

Hoy **no** hay carpeta `supabase/migrations/` ni entorno de desarrollo separado: existe un solo proyecto de Supabase, que es **producción**, y los cambios de esquema se aplican a mano en el SQL Editor de Supabase. Por eso:

1. **Claude nunca ejecuta SQL, nunca usa el MCP de Supabase para escribir, nunca despliega Edge Functions y nunca cambia nada en el dashboard de Supabase.** Solo escribe archivos.
2. Todo cambio de esquema (tablas, columnas, políticas RLS, funciones, triggers, buckets) se escribe como un archivo nuevo en `trading-mind-coach/supabase/sql/` con el nombre `AAAA-MM-DD-descripcion.sql`, con un comentario al inicio que explique en español qué hace y por qué.
3. El SQL debe poder correrse más de una vez sin romper nada cuando sea posible (`if not exists`, `if exists`).
4. El PR que trae un `.sql` lo dice claramente en la descripción ("**Toca la base de datos: sí**") y explica en qué orden se aplica respecto del merge.
5. Claude revisa el SQL con cuidado y se recomienda que el otro colaborador también lo mire. Lo aplica en el SQL Editor quien abrió el PR (nunca Claude). Un PR cuyo código depende de un SQL no se mergea hasta que ese SQL esté aplicado.
6. Toda tabla con datos de usuario tiene RLS activado y políticas que limitan cada fila a su dueño (`user_id = auth.uid()`). Si el cliente necesita escribir en una tabla, la política de `insert`/`update` tiene que existir (ver `supabase/fix_briefing_rls.sql` como ejemplo).
7. Nunca borres tablas ni columnas con datos sin que el dueño del proyecto lo apruebe por escrito; prefiere renombrar o dejar de usar.
8. Los Previews de Vercel probablemente usan la **misma base de producción**. Probar un Preview escribe datos reales: usa una cuenta de prueba.

## 7. Seguridad

- Nunca escribas llaves, tokens ni contraseñas en el código. Van en `.env.local`, que no se sube a Git (está en `trading-mind-coach/.gitignore`).
- Nunca hagas commit de archivos `.env*`, `node_modules/`, `dist/` ni `.claude/settings.local.json`.
- La `service_role` key de Supabase **nunca** se usa en código que corre en el navegador. Solo existe dentro de las Edge Functions.
- No pegues correos, llaves ni datos personales de usuarios en commits, PRs, issues ni comentarios de código.

## 8. Diseño y convenciones de código

### Identidad visual ("Ágora Nocturna")

La guía completa está en `trading-mind-coach/.claude/CLAUDE_INSTRUCTIONS.md`. Úsala para todo lo visual. Ten en cuenta que esa guía es anterior a quitar la IA y que sus rangos de puntos están desactualizados: los valores reales están en `src/lib/virtus.ts`.

- Tipografías: **Cinzel** para títulos, insignias y textos del Coach; **Inter** para datos, tablas, botones y UI.
- Colores: usa siempre las variables de `:root` en `src/styles.css` (`--bg-app`, `--bg-surface`, `--border-subtle`, `--text-primary`, `--text-muted`, `--accent-gold`, `--accent-bronze`, `--trade-bullish`, `--trade-bearish`, `--accent-sapphire`, `--accent-terracota`). No inventes colores sueltos.
- Nada de `<select>` genéricos en formularios: usa botones tipo "pill", toggles y selectores visuales.
- Transiciones suaves (0.3s ease) en todo lo clickeable, skeletons mientras carga y "empty states" con mensaje en vez de pantallas vacías.

### Código

- TypeScript estricto. No uses `any` salvo que no haya alternativa, y explica por qué.
- Componentes en `PascalCase`, uno por archivo, con `export default`. Páginas en `src/pages/`, piezas reutilizables y modales en `src/components/`.
- Estado global con React Context (`src/contexts/`). No agregues Redux, Zustand ni similares sin aprobación.
- Estilos: agrega clases en `src/styles.css`. No agregues Tailwind, CSS-in-JS ni librerías de UI sin aprobación.
- Textos de la interfaz: en **español**. Comentarios del código: en español, explicando el *porqué*.
- Nuevas páginas: regístralas en `src/App.tsx` con `lazy()` y en el menú de `MainLayout` si corresponde.
- Antes de abrir un PR, corre `npm run build` desde `trading-mind-coach/` y confirma que pasa sin errores.

---

## 9. Quién trabaja aquí

| Persona | GitHub | Rol |
|---|---|---|
| **Dueño del proyecto** (mantenedor principal) | `juanpablotortolero-spec` | No es técnico. Desarrolla apoyándose en Claude: pide cambios, abre PRs, prueba el Preview de Vercel y hace merge. |
| **Ricardo** (colaborador) | `ricarditodev` | Desarrollador con base técnica. Desarrolla apoyándose en Claude: abre PRs, revisa código y hace merge. |

Los dos usan Claude Code, cada uno en su copia local del repo, y **los dos tienen los mismos permisos**: cada uno puede hacer los cambios que crea convenientes, abrir PRs y hacer merge de sus PRs. No hay un único aprobador.

### Cómo saber con quién hablas

Al empezar una sesión, revisa quién está trabajando con `git config user.email` o `gh api user --jq .login`. Si no está claro, pregunta una sola vez: "¿Eres el dueño del proyecto o Ricardo?".

### Cómo comportarte con el dueño (no técnico)

- Habla en **español simple, sin jerga**. Si tienes que usar una palabra técnica, explícala en una frase.
- **Encárgate tú de todo Git**: actualizar `main`, crear la rama, commits, push, abrir el PR y hacer el merge cuando él lo pida. Nunca le pidas que ejecute comandos, que resuelva conflictos ni que lea código.
- Antes de programar, cuéntale en 2 o 3 frases qué vas a hacer y cómo se va a ver, y espera su "ok".
- Al terminar, dale: el link del PR, el link del Preview de Vercel (aparece en el PR unos minutos después) y una lista corta de **qué probar y cómo**, paso a paso.
- **Merge**: cuando él diga que el Preview se ve bien y pida mergear, hazlo tú (`gh pr merge <número> --squash --delete-branch`), siempre que `npm run build` haya pasado y la rama esté al día con `main`.
- Si la tarea toca la base de datos, la autenticación o borra algo, explícale el riesgo en palabras simples y sugiérele avisar a Ricardo antes de mergear.

### Cómo comportarte con Ricardo

- Puedes hablar en términos técnicos, pero Ricardo está aprendiendo: cuando expliques algo nuevo, explica el porqué.
- Si Ricardo pide ayuda con un ejercicio o para aprender, dale pistas, pseudocódigo o algoritmos en vez de la solución completa. Si pide que implementes una tarea del proyecto, impleméntala.
- Ricardo puede pedirte que revises PRs (suyos o del dueño): revisa código, SQL, seguridad (RLS, llaves) y que `npm run build` pase.

## 10. Flujo de trabajo en equipo

### Traer siempre los cambios del otro (obligatorio)

Los dos están haciendo cambios **en paralelo**, así que `main` cambia seguido sin que tú lo sepas. Tu copia local puede estar vieja aunque la hayas actualizado ayer. Por eso, **siempre** que vayas a hacer algo, primero revisa si hay cambios nuevos del otro y tráelos:

1. **Al empezar cada sesión y antes de cada tarea**: corre `git fetch origin` y compara tu `main` con el remoto (`git log --oneline main..origin/main`). Si hay commits nuevos, tráelos con `git checkout main && git pull origin main` antes de crear tu rama.
2. **Cuéntale a quien te habla qué cambió**: haz un resumen corto (en español simple si es el dueño) de los PRs que el otro mergeó desde la última vez (`gh pr list --state merged --limit 10`), para que nadie trabaje sobre algo que ya cambió o que ya está hecho.
3. **Antes de abrir un PR y antes de mergear**: vuelve a correr `git fetch origin`. Si `main` avanzó, trae esos cambios a tu rama con `git merge origin/main`, vuelve a correr `npm run build` y, si algo del otro cambió cómo funciona tu parte, avisa.
4. **Si tienes cambios sin guardar** cuando aparecen cambios nuevos, primero haz commit en tu rama y después trae `main`. Nunca descartes trabajo local para poder actualizar.
5. **Si el otro cambió algo de la base de datos** (un `.sql` nuevo en `supabase/sql/`), avisa a quien te habla: puede que la app necesite ese SQL aplicado para funcionar.

### Ciclo de cada tarea

1. **Sincronizar antes de empezar** (siempre, sin excepción; ver la sección anterior):
   ```bash
   git checkout main
   git pull origin main
   ```
2. **Crear una rama nueva desde `main`** con nombre descriptivo en minúsculas y con guiones:
   - `feature/<descripcion>` para funcionalidades nuevas (ej. `feature/filtro-por-simbolo`)
   - `fix/<descripcion>` para corregir errores (ej. `fix/capturas-journal`)
   - `docs/<descripcion>` para documentación
   - `db/<descripcion>` si el cambio es solo SQL
3. **Trabajar con commits pequeños** y mensajes claros en español, en infinitivo (ej. "Agregar filtro por símbolo en Historial"), igual que el historial actual.
4. **Verificar**: `npm run build` desde `trading-mind-coach/`.
5. **Push y PR**: `git push -u origin <rama>` y `gh pr create` hacia `main`. La descripción, en español simple, debe contar:
   - **Qué cambió**, visto desde el usuario
   - **Cómo probarlo** en el Preview de Vercel, paso a paso
   - **Toca la base de datos:** sí/no (si es sí, qué archivo SQL y cuándo aplicarlo)
6. **Probar el Preview**: quien abrió el PR prueba el Preview de Vercel. Si el cambio afecta algo que el otro está trabajando, avísale para que también lo mire.
7. **Merge**: lo hace **quien abrió el PR** (o su Claude, cuando lo pida), con "Squash and merge", cuando el Preview funciona y la rama está al día con `main`. Después se borra la rama del PR.

### Quién hace qué

| Tipo de cambio | Prueba el Preview | Revisa el código | Hace merge |
|---|---|---|---|
| Visual o funcional | Quien abrió el PR | Claude, antes de abrir el PR | Quien abrió el PR |
| Base de datos (SQL), auth o borrado de datos | Quien abrió el PR | Claude, con especial cuidado; recomendable que el otro también lo mire | Quien abrió el PR, después de aplicar el SQL |
| Solo documentación | No hace falta | Claude | Quien abrió el PR |

Cualquiera de los dos puede pedir la opinión del otro en un PR, pero no es obligatorio. No mergees PRs del otro salvo que él lo pida.

### Cómo no pisarse trabajando en paralelo

- **Una tarea = una rama = un PR.** Ramas cortas: idealmente se mergean en 1 a 3 días.
- **Nunca trabajes en la rama del otro.** No hagas commit, push, rebase ni borres ramas que no creaste en esta sesión. Si necesitas algo de otra rama, espera a que se mergee a `main`.
- **Avisar antes de tocar archivos "calientes".** Estos archivos los tocan casi todas las tareas y generan conflictos: `src/lib/api.ts`, `src/styles.css`, `src/App.tsx`, `src/components/MainLayout.tsx`, `src/lib/database.types.ts`, `package.json` / `package-lock.json`. Antes de empezar, revisa si hay PRs abiertos que los toquen (`gh pr list` y `gh pr diff <número>`). Si los hay, avisa a quien te habla.
- **Agregar en vez de reescribir.** En `api.ts` y `styles.css` agrega funciones o clases nuevas al final de su sección en vez de reordenar o reformatear lo que ya existe. No hagas cambios de formato masivos.
- **Mantener la rama al día.** Antes de mergear, y si `main` cambió mientras trabajabas, trae los cambios con `git fetch origin && git merge origin/main` (no rebase) y vuelve a correr `npm run build`.
- **Dependencias nuevas**: solo una persona a la vez cambia `package.json`; si dos PRs lo tocan, se mergea uno y el otro se actualiza.

## 11. Reglas de Git (obligatorias)

1. **Nunca** hagas commit ni push directo a `main`. Todo entra por PR.
2. **Prohibido** salvo que quien te habla lo pida explícitamente después de que le expliques el riesgo: `git push --force`, `git reset --hard`, `git rebase` sobre ramas compartidas, borrar ramas que no sean tuyas, reescribir historial.
3. Si hay conflictos con `main`, **no los resuelvas a ciegas**. Si el conflicto es con un cambio del otro y no está claro qué versión conservar, pregunta antes. Con el dueño: no le muestres el código del conflicto; explícale en palabras simples qué choca y qué propones, y sugiérele consultar a Ricardo si el choque es con su trabajo. Con Ricardo: muéstrale el conflicto y propón una solución.
4. Antes de hacer commit, revisa con `git status` que no se cuelen archivos que no tienen que ver con la tarea (imágenes, `.env*`, `supabase/.temp/`, `.claude/settings.local.json`).

## 12. Cuándo preguntar antes de actuar

Detente y pide confirmación si la tarea:

- Toca la base de datos, las políticas RLS, las Edge Functions o la autenticación
- Modifica más de 5 archivos, o archivos que no tienen relación con la tarea
- Requiere instalar una librería nueva
- Implica borrar código, archivos o datos existentes
- Cambia la lógica de puntos Virtus, rangos, medallas o el cálculo de P&L (afecta datos históricos de los usuarios)
- Vuelve a agregar IA o servicios externos de pago
