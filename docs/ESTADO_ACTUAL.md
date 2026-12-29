# Omega Trading Coach — estado y continuidad

**Único estado vivo del proyecto** (ver [CLAUDE.md](../CLAUDE.md), sección 15). Primero el resumen vigente y después los bloques recientes, el más nuevo arriba.

**Mantenimiento:** al cerrar una tarea, agregar su bloque arriba, en el mismo PR, y corregir el resumen si cambió. Con más de unos ocho bloques, mover los más viejos, sin cambiarlos, a `historial/ESTADO_ACTUAL_HISTORIAL.md`.

**Clave:** **[C]** comprobado en la fecha del bloque · **[H]** histórico o contado, sin comprobar · **[P]** pendiente o no ejecutado.

## Resumen vigente (7 de diciembre de 2026)

- **Ramas.** `main` es Production (Vercel). `desarrollo` es la rama de integración: cada trabajo va en su propia rama desde `desarrollo` y vuelve por PR; `desarrollo` pasa a `main` por PR ([flujo](FLUJO_DE_RAMAS.md)).
- **Base de datos.** Pasando a dos proyectos de Supabase (Staging y Producción) con migraciones de la CLI en `trading-mind-coach/supabase/migrations/` ([OPERACIONES §1 y §9](OPERACIONES.md)). Staging (`hrvgmdsmymrpdizsnwan`) tiene el esquema de producción desde el 12/12/2026; los Previews lo usan cuando estén las variables de Vercel. Hasta el 11/12/2026 los cambios se escribían en `supabase/sql/` y se aplicaban a mano. **[P]** No hay registro aquí de qué scripts de `supabase/sql/` ya están aplicados: anotarlo en cada bloque desde ahora.
- **Verificación.** `typecheck`, `lint` (ESLint 10, 0 errores y 11 avisos previos), `npm test` (162 tests de `src/lib/` con `node --test`, 17 de propiedades) y `build`, también en CI de GitHub Actions en cada PR a `desarrollo` y `main` ([TESTING](TESTING.md)). Operaciones de producción en [OPERACIONES](OPERACIONES.md).
- **Pendientes conocidos.** Ninguno de operaciones: el despliegue de Edge Functions ya está en [OPERACIONES §4](OPERACIONES.md).
- **Pendientes.** Desde el 18/12/2026 la lista de lo que falta vive en los [issues de GitHub](https://github.com/juanpablotortolero-spec/Omega-Trading-Coach/issues) (etiquetas `bug`, `funcionalidad` y `mantenimiento`; reglas en CLAUDE.md §10, «Issues: la lista de pendientes»). Este archivo sigue siendo el estado: qué se hizo, qué se comprobó y qué se decidió.
- **Prácticas profesionales pendientes, en orden** (acordadas con Ricardo el 12/12/2026; los backups con restauración probada quedan fuera por ahora). Hecho: Staging y migraciones (PR #47), runbook de incidentes y Dependabot (PR #49), accesibilidad (PRs #50, #51 y #52), ADR ([`adr/`](adr/README.md)). Sigue:
  1. Prueba de carga medida (50 usuarios, p95 281 ms, 0 % fallos; falta repetirla con datos realistas); los SLO, después de Sentry (los mide Sentry). Feature flags: pospuestos hasta abrir Omega al público (decisión de Ricardo, 17/12/2026), cuando haya usuarios a quienes probarles algo; la opción preferida entonces es una tabla `feature_flags` en Supabase.
  2. Sentry y PostHog, con el monitoreo de disponibilidad (uptime) de Sentry. Al final de la lista por decisión de Ricardo (17/12/2026): eligió no montar UptimeRobot ni un cron de GitHub Actions y esperar a Sentry.

## Rendimiento: imágenes, datos de más y consultas en fila (29 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-j10mix` desde `desarrollo`, PR contra `desarrollo`, issue #62)

- **[C] Decisión.** Ricardo pidió revisar 8 puntos de rendimiento midiendo antes y después, y aprobó (29/12) que el E2E del Dashboard exija 1 consulta del Manual en vez de 2.
- **[C] Cambios.** (1) Imágenes de PNG a WebP y logo precargado. (2) El Dashboard, Estadísticas, el Journal y el Coach piden solo las columnas que usan. (3) El Dashboard y el Journal piden a la vez lo que pedían en fila; el Manual se reutiliza 10 s; las misiones semanales solo se escriben si hay una nueva. (4) Buscar Ágoras (15 consultas → 1 con 15 resultados) y firmar capturas: una consulta en vez de una por resultado. Sin cambios en la base.
- **[C] Medido** (Supabase local, 200 traders, 18 meses): LCP del Login 3,23 → 1,83 s; Dashboard visible 1.365 → 948 ms y 1.173 → 254 kB; k6 con 50 usuarios, 1,27 → 0,34 MB por apertura y 0 % de fallos. Tablas en [TESTING](TESTING.md#tamaño-del-build-y-lighthouse).
- **[C] Comprobado.** El texto y los gráficos de 9 pantallas son iguales antes y después con los mismos datos. Typecheck, lint (0 errores, 11 avisos previos), 162 tests, build, tamaño y 33 E2E pasan.
- **Descartado con números.** Índices nuevos (todas las consultas ya usan uno, menos de 5 ms) y memorizar componentes (3 ms por letra).
- **Riesgo.** Un cambio del Manual hecho en otro dispositivo puede tardar hasta 10 s en verse. Con el puntaje de disciplina leyendo solo cuatro respuestas, una pregunta nueva que puntúe se agrega también en `disciplineInputRules.ts`.
- **[C] Revisión con contexto limpio.** Corregido: el Manual Operativo podía abrir con el plan reutilizado y su auto-guardado pisar lo guardado en otra pestaña (ahora siempre lee la base). Anotado: `raiseVirtusPeak` puede mostrar un pico menor hasta la próxima carga si otra pestaña lo subió a la vez (el guardado queda bien); cada `bump()` reconecta Realtime (ya pasaba; falta `useCallback` en `RefreshContext`).
- **[P] No ejecutado.** Medición en Vercel y Staging (este entorno no llega) y prueba en el Preview.
- **[P] Siguiente.** Contar misiones y días operados en la base (#93, necesita migración) y caché larga para `/assets/` en `vercel.json`.

## Borrador y errores del Journal (29 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-9y49vm` desde `desarrollo`, PR contra `desarrollo`, issue #83)

- **[C] Decisión.** Ricardo aprobó (29/12) arreglar los puntos 1, 2 y 5 de la auditoría completa del 21/12 y crear issues para el resto.
- **[C] Cambios.** `src/lib/journalDraft.ts` (nuevo, sale de `JournalEntry.tsx`): el borrador se guarda por usuario y día. `JournalEntry.tsx`: el formulario y el auto-guardado esperan a que ese usuario y ese día estén cargados de verdad; si la carga falla se muestra el error con «Reintentar»; el error de sellar sale junto al botón de la fase abierta.
- **[C] Otro fallo corregido.** Al pasar de un día a otro sin recargar, el borrador del primero se copiaba en el segundo.
- **[C] Comprobado.** Los 5 E2E de `journal-borrador.spec.ts` y los 6 tests de `journalDraft.test.ts` fallaron primero y pasan con el cambio. Typecheck, lint (0 errores, 11 avisos previos), 151 tests, build, tamaño y 33 E2E pasan.
- **Decisión de diseño.** Cerrar sesión no borra el borrador, para que nadie pierda trabajo; queda en el navegador, aunque la app ya no lo muestra a otro usuario.
- **Riesgo.** Los borradores guardados antes de este cambio no dicen de quién son: se recuperan solo si el día ya tiene la Fase 1 sellada; si no, se descartan. Publicar en `main` fuera del horario de sesión.
- **[P] No ejecutado.** Prueba en el Preview con una cuenta de Staging.

## Límite de comprobaciones, capturas marcadas y esfuerzo (29 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-urmyqi` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo aprobó (29/12) llevar a CLAUDE.md tres recomendaciones del artículo de Anthropic [«Getting the most out of Opus 5.6»](https://claude.dev/blog/getting-the-most-out-of-opus-5-6/).
- **[C] Cambios.** Solo documentación. CLAUDE.md §13: cuánto comprobar, con excepción para lo riesgoso. §9: cambios visuales del dueño con una captura marcada. §14: esfuerzo medio para empezar, bajo para lo que se revisa de un vistazo y alto para lo riesgoso (esto último ya estaba).
- **[P] No ejecutado.** Typecheck, lint y tests: el PR no toca la app, y el CI no corre en PRs que solo cambian documentación (`paths-ignore`).
- **[P] Pendiente.** El hook `Stop` vuelve a correr typecheck, lint y tests aunque Claude acabe de correrlos, porque solo recuerda sus propias corridas. No se cambió el hook.
- **Riesgo.** Si con menos comprobaciones se escapan errores, revisar la lista de excepciones de §13.

## Vite 6.4.6 y PRs de Dependabot (29 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-rj6fsc` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo aprobó mergear los PRs #66 (acciones de GitHub) y #81 (seis menores), cerrar #68 (`@types/node` 26, usamos Node 24) y #69 (`react-dom` 19 con `react` 18: `npm ci` falla) y subir Vite.
- **[C] Por qué Vite.** Vite 5.4.21 tiene un fallo crítico ([GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)): si el servidor de desarrollo está abierto a la red, permite ejecutar código en la computadora. `npm run dev` lo abre con `--host 0.0.0.0`. No hay parche para la 5; se eligió la 6.4.6, la primera corregida, por ser el salto más corto.
- **[C] Cambios.** `vite` `^5.4.10` → `^6.4.6` en `package.json` y el lock. Sin cambios en `vite.config.ts` ni en el código.
- **[C] Comprobado.** Typecheck, lint (0 errores, 11 avisos previos), 145 tests, build, tope de tamaño (JS inicial 125,7 kB de 130) y los 28 E2E pasan; el servidor de desarrollo arranca y sirve la app. `npm audit` pasa de 3 avisos (1 crítico) a 1 moderado (`semver`).
- **[P] Pendiente.** Después de traer este cambio, cada uno corre `npm ci` y reinicia `npm run dev`: hasta entonces su computadora sigue con la versión vulnerable. `economic-calendar` sigue con `supabase-js` 2.112.3 y la app usa 2.120.1 (su comentario dice que van iguales). Pasar a React 19 es una tarea propia.

## RLS automático en todos los entornos (20 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-r5e2bk` desde `desarrollo`, PR contra `desarrollo`, issue #77)

- **[C] Decisión.** Ricardo eligió (20/12, en el hilo) la opción recomendada ([ADR 0010](adr/0010-rls-automatico-en-todos-los-entornos.md)): llevar `rls_auto_enable` + `ensure_rls` a producción y al CI con una migración, en vez de quitarlos de Staging.
- **[C] Cambios.** Migración `20261220190000_rls_automatico.sql`: crea (o reemplaza, en Staging) la función y el trigger de evento; quita EXECUTE a `public`, `anon` y `authenticated`. `exportar-esquema.sql` exporta los triggers de evento cuya función está en `public` (`eventos`) y `compararEsquema.mjs` los compara. Foto del esquema con la función y el evento (armada con el exportador sobre la base de las migraciones, no desde Staging). `supabase/tests/migracionesRls.mjs` (job «Migraciones desde cero»): falla si una tabla creada en `public` no tiene `enable row level security` en alguna migración.
- **[C] Comprobado.** Tests nuevos fallaron primero y pasan (8 de la comparación, 9 de `migracionesRls`); `migracionesRls.mjs` pasa con las 5 migraciones reales. Quitando a propósito el `ENABLE ROW LEVEL SECURITY` de `agoras` del esquema base, `migracionesRls.mjs` falla y la nombra. Con la CLI 3.6.0 (`supabase db start`, imagen de Supabase) las 5 migraciones aplican como `postgres`; la base coincide con la foto; una tabla nueva de `public` queda con RLS; `ensure_rls` queda con dueño `postgres`. La migración corre dos veces sin error (Postgres 16). Tests de RLS (8 archivos) pasan con la foto nueva.
- **[C] Revisión con contexto limpio.** Corregido: el chequeo leía el `'CREATE TABLE AS'` del trigger de evento como una tabla llamada `as` (ahora ignora textos y cuerpos `$$`); la comparación de eventos no miraba las etiquetas; el comentario de la migración daba la decisión por tomada. Anotado en el ADR: falla cerrado (si no puede activar RLS, la creación de la tabla falla) y no hay excepciones en el chequeo. Sin detectar (falla abierto, no afecta a las migraciones actuales): `select … into public.x`.
- **[C] Staging.** Ricardo comprobó que el dueño de la función y del trigger en Staging era `postgres`, aplicó la migración con `push-staging.sh` (20/12) y refrescó la foto desde Staging. La foto mostró que en Staging la función no tenía EXECUTE para `service_role` (`create or replace` conserva los permisos de la versión de Supabase): la migración ahora se lo quita también, así los tres entornos quedan iguales (Staging ya estaba así). CI en verde (3ac27de).
- **[C] Producción.** Ricardo aplicó la migración con `supabase db push --remote=sesnlesjsosxfxuzcfng` (21/12; la CLI entró con su usuario temporal porque la carpeta está enlazada a Staging). `ensure_rls` queda con dueño `postgres` y activo (`O`).
- **Riesgo.** Una tabla nueva de `public` sin políticas queda cerrada para la API en vez de abierta; si una tabla necesita estar sin RLS, desactivarlo a propósito en su migración.

## Hallazgos de TLA-ts en el sellado del journal (20 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-l5guco` desde `desarrollo`, PR contra `desarrollo`, issue #75)

- **[C] Decisión.** Ricardo pidió verificar el TypeScript con TLA-ts (0.0.22) y aprobó corregir lo que encontrara. Pasado directo sobre `src/lib/` casi no aporta (funciones puras, 0 estados); el valor estuvo en modelos aparte (`.tla.ts`, en la carpeta del proyecto `tla-ts/`, no en el repo) de la lógica con `await`s.
- **[C] Violaciones encontradas.** (1) `sealed_at` se guardaba en el primer paso del sello final: si fallaba Virtus/misiones/quiz o el usuario recargaba, el día quedaba sellado sin puntos y sin botón para reintentar. (2) Lo escrito en Fase 1 durante su sello se borraba. (3) La Directriz editada durante el sello de Fase 1 llegaba a la base en el sello final. (4) Una operación editada durante el sello de Fase 2 se guardaba en el sello final: las operaciones guardadas quedaban distintas del P&L ya aplicado a la cuenta (el saldo no se movía, porque el P&L solo se aplica al sellar la Fase 2). (5) `shareInFlight` entregaba a un pedido posterior a un guardado la lectura de antes.
- **[C] Cambios.** Sello final atómico (decisión de Ricardo: «la solución final»): migración `20261220160123_sello_final_atomico.sql` con `seal_journal_final` (SECURITY INVOKER, así pasa por RLS y los `guard_*`). En una transacción escribe eventos Virtus (vía `replace_virtus_events`), misiones core/operador/setup, misiones deterministas (vía `complete_ai_mission`), la post-sesión y, al final, `sealed_at`; exige la Fase 2 sellada y rechaza un día ya sellado. Trigger `guard_journal_seal_marks`: una vez puestas, `phase1_sealed_at`, `phase2_sealed_at` y `sealed_at` no se quitan ni cambian (compara el instante, no el texto), así el guardado de una pestaña vieja ya no des-sella el día. El navegador guarda el contenido del día (sin `sealed_at`) y llama a la RPC una vez: `logCoreMissionCompletions`, `logOperatorAndPsychMissionCompletions`, `replaceSetupMissionCompletions`, `reconcileDeterministicMissions`, `savePostSessionResponse` y `replaceVirtusEvents` pasan a funciones que solo arman los datos (`coreMissionKeysFor`, `operatorPsychMissionKeysFor`, `setupMissionKeysFor`, `planDeterministicMissions`, `buildPostSessionResponse`). Se quitó la marca de sello pendiente y la foto del primer intento (`seal_started_at`, `seal_snapshot`, `src/lib/finalSeal.ts`), que nunca llegaron a producción. Los fieldsets de las fases y el quiz se bloquean también mientras se sella (`phase1Locked`, `phase2Locked`, `phase3Locked`). `shareInFlight` tiene `forget()` y su `finally` no borra una consulta más nueva; `upsertTradingPlan`, `acknowledgeBriefing` y `saveBriefing` lo llaman.
- **[C] Comprobado.** `supabase/tests/rls/08-sello-final.sql` (26 comprobaciones) falló primero y pasa con la migración en un Postgres local: un evento con puntos inflados, una misión que el journal no justifica o una misión nueva con XP inventada (último paso) hacen fallar el sello entero sin dejar nada escrito; las misiones de setup cuentan una vez por día; no se puede des-sellar con un update; `anon` no ejecuta la función; el reintento deja solo lo suyo; un día sellado no se vuelve a sellar; Beto no sella el journal de Ana. Typecheck, lint (0 errores, 11 avisos previos), 145 tests y build pasan. Los modelos corregidos pasan en TLA-ts (fases 126 estados, shareInFlight 34).
- **[C] Revisión con contexto limpio** del sello atómico: sin hallazgos de seguridad; corregidos el des-sellado por una pestaña vieja (trigger), los huecos del test (fallo en el último paso, setup, anon) y el caso de respuesta perdida tras el commit (ahora limpia el borrador y evalúa medallas). Queda una ventana de milisegundos si dos pestañas guardan el contenido antes de que ninguna selle: gana el último guardado. Sobre la versión anterior, corregido pegar capturas en una fase sellada, sellar con una subida en curso, una pestaña vieja que des-sellaba un día y `saveBriefing` sin `forget()`.
- **[C] Staging.** Migración aplicada en Staging con `push-staging.sh` (20/12, desde el PC de Ricardo, con su confirmación); foto del esquema refrescada desde Staging; tipos sin cambios. E2E del quiz ajustado a `seal_journal_final` con permiso de Ricardo. CI completo en verde (6ae4937).
- **[C] Producción.** Ricardo aplicó la migración con `supabase db push --remote=sesnlesjsosxfxuzcfng` (20/12; la CLI 3.6 falló al crear su usuario temporal, se usó `--password` con la contraseña de la base, que Ricardo reseteó).
- **[P] Pendiente.** Staging tiene una función `rls_auto_enable` con el trigger de evento `ensure_rls` (activa RLS en tablas nuevas) que no está en producción ni en las migraciones; se quitó de la foto a mano (resuelto en el bloque «RLS automático en todos los entornos», issue #77). Días ya sellados en producción sin puntos por el fallo (1): revisar con una consulta de solo lectura. `save_journal_operations` sigue aceptando cambios de operaciones con la Fase 2 sellada (corrige el P&L por diferencia, ver 07-sellado-pnl.sql); la pantalla los bloquea.

## Tests para que los agentes comprueben su trabajo (20 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-15gzxt` desde `desarrollo`, PR contra `desarrollo`, issue #73)

- **[C] Decisión.** Ricardo pidió aplicar el artículo de Anthropic sobre tests en el trabajo con agentes: propiedades con fast-check (aprobó la dependencia), proteger los E2E, E2E de lo que toca dinero y ejemplos entrada → salida en las tareas.
- **[C] Cambios.** `fast-check` (devDependency) y `test/fastCheckSetup.mjs` (semilla fija, `FC_SEED` para explorar); 17 propiedades en `src/lib/*.propiedades.test.ts`. `supabase/tests/rls/07-sellado-pnl.sql`: sellar aplica el P&L a la cuenta una sola vez (idempotencia, corrección por diferencia, cambio de cuenta, cuenta ajena). E2E `cuentas-fondeo.spec.ts` y `journal-fondeo.spec.ts`. Regla `ask` para editar `trading-mind-coach/e2e/` y `.github/CODEOWNERS` para `e2e/`. Campo «Ejemplos» obligatorio en la plantilla de funcionalidad. CLAUDE.md §16: ejemplos concretos, propiedades y «un E2E es el contrato».
- **[C] Hallazgos.** Los selectores de tipo de cuenta y de límite de Conexiones estaban dentro de un `<label>`: el primer botón se anunciaba como «Tipo de cuenta PA». Ahora son un grupo con nombre. El input del nuevo balance no tenía nombre: `aria-label="Nuevo balance"`. El Supabase falso devolvía en un upsert una fila con id nuevo en vez de la existente.
- **[C] Comprobado.** Cada test nuevo falla si se rompe a propósito lo que prueba (detalle en [TESTING](TESTING.md)). Los 2 E2E nuevos pasaron 5 de 5 veces seguidas.
- **[P] Pendiente.** CODEOWNERS solo obliga si el dueño activa «Require review from Code Owners» en la protección de `desarrollo` y `main`. La regla `ask` no frena un cambio hecho con un comando (sed): lo cubren CODEOWNERS y el CI. Revisar si otros formularios tienen botones dentro de un `<label>` como Conexiones.

## CLAUDE.md más corto y skill `pr` (20 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/adelgazar-claude-md` apilada sobre el PR 71, issue #70)

- **[C] Decisión.** Ricardo eligió seguir el artículo de Anthropic «Rethinking Claude Code best practices»: CLAUDE.md lleva solo lo que no se ve en el código (decisiones, reglas del equipo y su motivo); los procedimientos van en skills.
- **[C] Cambios.** CLAUDE.md pasa de 43,5 KB a 27,2 KB sin cambiar la numeración de secciones (otros documentos citan «CLAUDE.md §N»). Se quitó lo que se lee del repo: tabla del stack, árbol de carpetas, tabla de rutas, lista de comandos, lista de tablas, RPC y Edge Functions. El procedimiento de abrir PR, mergear y publicar en `main` pasa a `.claude/skills/pr/SKILL.md`; §10 queda con las reglas (ramas, sincronizar, issues, quién hace qué, archivos calientes).
- **[C] Corrección.** §13 decía que los hilos de Proyectos no cargan `.claude/skills/` ni `.claude/agents/`: ya no es así (en este hilo aparecen `verify`, `revisor` y, al crearla, `pr`). §13 paso 4 usa el agente `revisor` en los dos casos.
- **[P] No ejecutado.** Comprobaciones de la app: el PR solo cambia documentación. `/doctor prompt-audit` (sugerido por el artículo) no está disponible en los hilos; Ricardo puede correrlo en local.

## Reglas que se cumplen solas: deny, hook Stop y ESLint (20 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-irt074` desde `desarrollo`, PR contra `desarrollo`, issue #70)

- **[C] Decisión.** Ricardo eligió adoptar, del artículo de Anthropic «Rethinking Claude Code best practices» (16/12/2026), que lo que no se puede deshacer o es obligatorio lo haga cumplir una regla `deny`, un hook o el CI, no un texto en CLAUDE.md.
- **[C] Cambios.** `.claude/settings.json`: `deny` para `git checkout -- …`/`git checkout .`, `git restore`, `git stash drop/clear` (borran trabajo sin commit) y para el push directo a `main` y `desarrollo` (CLAUDE.md §11); `ask` para editar el hook y `check.sh`. `trading-mind-coach/scripts/check.sh` (typecheck, lint y tests, los mismos pasos del CI). Hook `Stop` en `.claude/hooks/on-stop.sh`: corre `check.sh` cuando Claude cree que terminó y, si falla, sale con código 2 para que Claude siga arreglando; se salta si el código no cambió desde la última pasada y se rinde tras 3 fallos con el mismo código. ESLint: `no-restricted-imports` y `no-restricted-syntax` prohíben SDKs y URLs de IA (CLAUDE.md §1).
- **[C] Comprobado.** El hook pasa (13 s), se salta sin cambios (0,1 s), con un test roto sale con 2 dos veces y a la tercera deja terminar. Un archivo con `import Anthropic from '@anthropic-ai/sdk'` pasaba ESLint antes y da 2 errores con la regla.
- **[P] Límites.** Las reglas `deny` solo miran el texto del comando (un script o un alias las salta). El hook no corre build ni E2E (quedan en el CI). En Windows el hook necesita `bash` (Git Bash). Protección de ramas y CODEOWNERS en GitHub: los configura el dueño del repo (no se pudo comprobar desde aquí, la API da 403).
- **[P] Siguiente.** Segundo PR: adelgazar CLAUDE.md (quitar lo que Claude puede leer en el código y pasar el flujo de ramas a una skill).

## Trabajar con issues de GitHub (18 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-c8tcpa` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo eligió llevar los pendientes en issues de GitHub, con tres etiquetas: `bug`, `funcionalidad` y `mantenimiento` (trabajo técnico sin cambio visible).
- **[C] Cambios.** `.github/ISSUE_TEMPLATE/` con tres plantillas de formulario (cada una pone su etiqueta) y `config.yml` sin issues en blanco. CLAUDE.md §10 «Issues: la lista de pendientes» (un issue por tarea salvo arreglos de 5 minutos, cada uno se asigna el suyo, «Closes #N» en el PR y en un commit, bug → «Corregir …») y §9 (el Claude del dueño crea los issues por él). Resumen de este archivo apunta a los issues.
- **[C] En GitHub.** Etiquetas `funcionalidad` y `mantenimiento` creadas; `bug` con descripción en español. Las etiquetas por defecto (`enhancement`, `documentation`…) quedan, sin uso. Issues de lo pendiente: #56 feature flags y #57 backups (antes de abrir al público), #58 Sentry, #59 uptime, #60 PostHog, #61 SLO (al final), #62 segunda consulta del Manual al abrir y #63 prueba de carga con datos realistas.
- **[C] Anotado.** La rama por defecto es `main`: un issue se cierra cuando el commit con «Closes #N» llega a `main` (issue cerrado = en producción), no al mergear en `desarrollo`.
- **[P] No ejecutado.** Comprobaciones de la app: el PR solo cambia documentación y plantillas.

## Juntar consultas repetidas del Dashboard (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo pospuso los feature flags hasta abrir el proyecto al público y eligió seguir con esta mejora.
- **[C] Cambios.** `src/lib/shareInFlight.ts`: junta los pedidos simultáneos con la misma clave en una sola consulta y la olvida al terminar (no es caché: no devuelve datos viejos). Lo usan `getTradingPlan` y `getTodayBriefingAckStatus`. `carga/apertura.js` deja de simular esas repeticiones.
- **[C] Tests (TDD).** `shareInFlight.test.ts` (5 tests) y `e2e/consultas-dashboard.spec.ts` fallaron primero (3 pedidos de `trading_plan`) y pasan con el cambio. Al abrir el Dashboard: 29 → 27 consultas.
- **[C] Corrección.** El hallazgo del PR #54 («`trading_plan` 4 veces») contaba pedidos de la página anterior; eran 3.
- **[P] Siguiente.** Sacar la segunda consulta de `trading_plan` haría falta pasar el plan de la puerta a las páginas (cambio más grande, sin urgencia con p95 de 281 ms).

## Prueba de carga con k6 (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo eligió la prueba de carga antes que los feature flags.
- **[C] Cambios.** `trading-mind-coach/carga/apertura.js` (k6): las 29 consultas del Dashboard por usuario virtual, escalones de 10, 25 y 50 usuarios, metas de p95 < 1,5 s y < 1 % de fallos, y se niega a correr con el ref de producción. TESTING («Prueba de carga») y PIRAMIDE_TESTING al día (la fila «Carga» pasa de «No se hará» a «Script listo»).
- **[C] Comprobado.** Con k6 1.8.3 contra un servidor falso local: perfil `humo` 100 % 2xx; con la URL de producción falla en `setup`.
- **[C] Corrida en Staging (Ricardo, 17/12/2026).** Perfil `apertura`, hasta 50 usuarios, 6 min: 28.131 consultas, p95 281 ms, p90 261 ms, máx. 1,72 s, 0 % de fallos; las tres metas pasaron. La cuenta de prueba no tenía datos, así que no mide consultas pesadas.
- **[P] Pendiente.** Repetir con una cuenta de prueba con datos realistas (o con 100 usuarios para buscar el límite).
- **[P] Anotado.** El Dashboard pide `trading_plan` 4 veces y `omega_briefings`/`weekly_missions` 2 veces al abrir: mejora de rendimiento para después, medida con esta prueba.

## Registro de decisiones (ADR) (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** `docs/adr/` con README (cuándo y cómo escribir uno, índice), plantilla y 9 ADR de decisiones ya tomadas: 0001 usar ADR, 0002 Coach sin IA, 0003 sin brokers, 0004 «hoy» = hora del dispositivo, 0005 rama `desarrollo`, 0006 Staging y migraciones, 0007 TDD, 0008 sin backups propios por ahora, 0009 Sentry al final. Ricardo completó los motivos que faltaban: la IA se quitó por el costo de la API, los brokers porque su API no conecta con cuentas de prop firm, y los backups esperan a abrir el proyecto al público. CLAUDE.md §3 y §15 apuntan a `docs/adr/`.
- **[P] No ejecutado.** Comprobaciones de la app: el PR solo cambia documentación.
- **[P] Siguiente.** Prueba de carga o feature flags. Antes de abrir Omega al público: copias de seguridad con restauración probada (ADR 0008).

## Accesibilidad, PR 3 de 3: teclado y modales (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Hallazgo que cambió el alcance.** Los «33 `div` con `onClick`» del PR 1 eran casi todos fondos de modal (clic afuera para cerrar) y el `stopPropagation` de sus paneles: no hacía falta convertirlos en botones, porque cada modal ya tiene su botón ✕. Las 9 reglas `outline: none` tienen un estilo de foco que las reemplaza (lo comprueba el test nuevo). Lo que faltaba de verdad era el comportamiento de diálogo: ningún modal tenía `role="dialog"`, el foco no entraba al abrir, Tab se escapaba a la página de atrás y al cerrar el foco no volvía.
- **[C] Cambios.** Hook `src/hooks/useDialog.ts` (foco al abrir, Tab y Shift+Tab atrapados en el panel, Escape cierra, foco de vuelta a quien abrió) con la lógica pura en `src/lib/focusTrap.ts`. Aplicado a los 16 modales de información y recaps, al calendario de briefings, al carrusel de bienvenida, al check-in pre-sesión (Escape cierra solo en el check-in, no en el Briefing obligatorio), al quiz post-sesión y a la intervención de Ataraxia (`alertdialog`, sin Escape: exige el acuse). Los paneles llevan `role="dialog"`, `aria-modal` y su título como nombre. Se quitaron los `useEffect` de Escape repetidos en cada modal.
- **[C] Tests (TDD).** `src/lib/focusTrap.test.ts` y `e2e/teclado.spec.ts` (foco visible al recorrer 4 pantallas con Tab; un modal recibe el foco, lo retiene y lo devuelve con Escape). El test del modal falló primero (no había `role="dialog"`). typecheck, lint (0 errores, 11 avisos previos), 121 tests unitarios, build y los 25 E2E en verde.
- **[P] Siguiente.** Con esto termina la accesibilidad. Revisión manual con lector de pantalla no hecha. Sigue la prueba de carga, feature flags, ADR y SLO.

## Accesibilidad, PR 2 de 3: contraste de los colores de texto (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** Variantes de texto en `:root`: `--trade-bullish-text` #608E83, `--trade-bearish-text` #C46C68, `--accent-sapphire-text` #638BA6, `--accent-bronze-text` #A27E5C y `--accent-terracota-text` #D16630 (mismo tono, más claro; 4,7-5,3:1 sobre los dos fondos). Las 43 reglas `color:` de `styles.css` que usaban esos acentos (incluidas `.bullish`/`.bearish` del P&L), la letra del medidor de Juego A/B/C y los nombres de las zonas del modal de Ataraxia pasan a la variante. Fondos, bordes, gráficos y el export del journal no cambian. CLAUDE.md §8 lo dice.
- **[C] Tests (TDD).** `src/lib/contrast.ts` (fórmula de WCAG) con 6 tests; `e2e/contraste.spec.ts` falló primero (variantes sin definir) y pasa con ellas.
- **[P] Siguiente.** PR 3: teclado (33 `div` con `onClick` y 9 `outline: none`).

## Accesibilidad, PR 1 de 3: axe en los E2E (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo eligió el plan completo en 3 PRs: (1) axe en los E2E y sus arreglos, (2) colores de texto con contraste AA, (3) teclado (divs clicables y foco visible). Aprobó la dependencia de desarrollo `@axe-core/playwright` (CLAUDE.md §12).
- **[C] Cambios.** `e2e/accesibilidad.spec.ts` (13 tests: login y 12 pantallas, falla con fallos `serious`/`critical` de WCAG 2.1 A/AA). Con TDD: el test falló primero en Manual Operativo (4 campos de calidad sin etiqueta) y Estadísticas (`aria-label` del filtro sin el texto visible); los dos arreglados. TESTING.md («Accesibilidad», con el contraste medido de la paleta) y PIRAMIDE_TESTING al día.
- **[P] Siguiente.** PR 2: variantes de texto más claras para `--trade-bearish`, `--trade-bullish`, `--accent-sapphire` y `--accent-bronze` (hoy entre 2,3 y 3,6:1 sobre las tarjetas; AA pide 4,5). Después, PR 3: teclado.

## Runbook de incidentes y Dependabot (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gcq0ar` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** La lista de prácticas pendientes queda escrita en el resumen. Sentry y PostHog pasan al final, y el uptime va con ellos: Ricardo eligió esperar al monitor de Sentry (plan gratis: 1 monitor cada 60 s, avisos por correo, un solo usuario) en vez de UptimeRobot o un cron de Actions. Nuevo `docs/RUNBOOK_INCIDENTES.md` (gravedad, volver atrás en Vercel, qué hacer según el síntoma, hotfix y registro del incidente); OPERACIONES §3 apunta a él. Nuevo `.github/dependabot.yml`: npm de `trading-mind-coach/` semanal y GitHub Actions mensual, a `desarrollo`, menores y parches agrupados, 7 días de espera por versión nueva. OPERACIONES §10, FLUJO_DE_RAMAS y CLAUDE.md §3 al día. No toca la app ni la base.
- **[P] Falta (dueño, administrador del repo).** Activar *Dependabot alerts* y *Dependabot security updates* en Settings → Code security; sin eso solo llegan las actualizaciones de versión. Los PRs de seguridad irán contra `main` (hotfix).
- **Riesgos.** Los primeros PRs de Dependabot pueden ser varios a la vez (tope de 3 de npm y 2 de acciones): mergear uno a la vez.
- **[P] Siguiente.** Accesibilidad.

## Convención para PRs de corrección (17 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-3wh1cp` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** CLAUDE.md §10 (pasos 3 y 5): un PR que corrige un bug se titula «Corregir …» y dice «Introducido en #N» en su cuerpo. Solo documentación.
- **[C] Decisión.** Ricardo revisó `/eval-builder` y `/claude-api build-eval`/`hillclimb` (17/12/2026). Por ahora no se usan: Omega ya no usa IA, y el historial tiene un solo PR de corrección cuando `/eval-builder` pide unos 20. La convención sirve para juntar esos casos.
- **[P] Siguiente.** Con unos 20 PRs «Introducido en #N», probar `/eval-builder` en local (suscripción sin `ANTHROPIC_API_KEY`, Claude Code v2.1.346 o más nuevo, Git Bash en Windows) y llevar sus reglas a REVIEW.md.

## Staging y migraciones de Supabase (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-echdgz` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** `supabase/migrations/` con la base `20261212000000_esquema_base.sql` (`supabase db dump` de producción) y `20261212000001_auth_storage_realtime.sql` (buckets, políticas de `storage.objects`, Realtime y trigger de `auth.users`, que el dump no saca). Scripts `scripts/supabase/montar-staging.ps1` (montaje único) y `push-staging.sh` (único camino de Claude para `db push`, con el ref de Staging fijo). Job de CI «Migraciones desde cero» (CLI 3.6.0) que compara la base de las migraciones con la foto: columnas, restricciones, políticas con sus condiciones, funciones con `SECURITY DEFINER`/`search_path`/permisos, triggers, buckets, permisos de tablas y Realtime (`supabase/tests/compararEsquema.mjs`, 7 tests). `.claude/settings.json` prohíbe entero lo que escribe en una base remota o cambia el enlace. CLAUDE.md §6, REVIEW.md, OPERACIONES §1/§2/§5/§9, FLUJO_DE_RAMAS y TESTING al día.
- **[C] Hecho por Ricardo (12/12/2026).** Proyecto `omega-staging` (`hrvgmdsmymrpdizsnwan`) creado; el script aplicó las dos migraciones en Staging, desplegó `economic-calendar` allí, marcó `20261212000000` y `20261212000001` como aplicadas en producción con `migration repair` y enlazó la carpeta a Staging.
- **[C] Comprobado.** El job «Migraciones desde cero» pasó en el commit 97e7353 (comparación por nombres). La migración `…000001` corre dos veces sin error. Revisión con contexto limpio hecha; sus hallazgos de permisos, orden de pasos y comparación están corregidos en este PR.
- **[C] Hallazgo del CI.** Con la comparación completa, el job encontró que la base de las migraciones (y por lo tanto Staging) le daba EXECUTE a `anon` en 13 funciones que en producción no lo tienen (entre ellas `apply_funding_account_pnl` y `apply_mission_progress`), por los privilegios por defecto de Supabase que el dump no revierte. Lo corrige `20261212204500_permisos_funciones_como_produccion.sql` (en producción no cambia nada).
- **[P] Falta.** Aplicar `20261212204500` en Staging y en producción (`db push`; en producción confirma además que el `repair` quedó bien). `.env.local` de cada colaborador (OPERACIONES §9). Auth de Staging y variables de Vercel (Production → producción; Preview y Development → Staging) hechas por Ricardo el 13/12/2026. Que el job pase con la comparación completa. Probar el Preview con una cuenta de prueba de Staging.
- **Riesgos.** Si `migration repair` no hubiera quedado en producción, el primer `db push` intentaría recrear el esquema: confirmar con `supabase migration list --remote=sesnlesjsosxfxuzcfng` (OPERACIONES §9). Staging se pausa tras una semana sin uso.
- **[P] Siguiente.** Fase 2 opcional: GitHub Action que empuja migraciones a Staging al mergear en `desarrollo`; armar los tests de RLS desde las migraciones en vez de la foto. Después, Sentry.

## Documentar el despliegue de `economic-calendar` (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-0b5u58` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** OPERACIONES §4 trae el comando exacto (`supabase functions deploy economic-calendar --remote=sesnlesjsosxfxuzcfng --yes` desde `trading-mind-coach/`, con `main` al día), quién lo corre y cómo comprobarlo. CLAUDE.md §6 permite que Claude redespliegue Edge Functions.
- **[C] Desplegado.** Claude desplegó `economic-calendar` el 12/12/2026 con el código de `main` (PR 36, `feedCache.ts`), con la CLI 3.6.0 instalada por Scoop y el login de Ricardo; no hizo falta Docker. Comprobado: OPTIONS responde 200 y un POST sin sesión responde 401 «No autenticado.». `.claude/settings.json` ahora permite `supabase functions deploy` (con confirmación) y sigue prohibiendo `db`, `migration`, `secrets`, `functions delete`, `link`, `projects` y `storage`.
- **[P] Siguiente.** Abrir el calendario del Dashboard en producción con una cuenta de prueba.

## Separar api.ts en módulos por tema (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-gct8p4` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** Refactor puro: las ~3.350 líneas de `src/lib/api.ts` pasan a 15 módulos en `src/lib/api/` (virtus, tradingPlan, journal, operations, screenshots, session, missions, medals, dashboard, statistics, social, profile, agoras, funding, omegaCoach), con el código copiado tal cual. `api.ts` queda como reexportador (`export *`), así que ninguna página ni componente cambia sus imports. Únicos cambios de código: `SETUP_MISSION_KEY_PREFIX` y `normalizeQuizState` pasan a exportarse (los usa otro módulo) y `virtusSqlCatalog.test.ts` lee `api.ts` y todos los módulos de `api/`. Un commit por tema; cada commit compila y pasa los tests. CLAUDE.md (§3, §5, §10, §16) y PIRAMIDE_TESTING al día.
- **[C] Decisión.** Ricardo eligió un solo PR con un commit por tema (CLAUDE.md pedía una parte por PR; no había PRs abiertos que tocaran `api.ts`).
- **[P] Siguiente.** Partir el JS principal (otro hilo); sacar lógica pura de los módulos de `api/` a `src/lib/` con tests cuando una tarea los toque.

## Partir el JS principal (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-50u58r` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** La parte con sesión (gate del Manual Operativo, `MainLayout`, rutas) pasó de `App.tsx` a `src/components/AppAutenticada.tsx`, cargada con `lazy()` y precargada con `requestIdleCallback`. `vite.config.ts` separa `vendor-react` y `vendor-supabase` con `manualChunks`. `scripts/checkBundleSize.mjs` mide el JS inicial como la suma de la entrada y los `modulepreload` (tope 130 kB). No toca `api.ts` ni la base.
- **[C] Comprobado.** JS inicial 146,5 → 121,4 kB gzip (-17 %); typecheck, lint (0 errores), 111 tests, build, `npm run size` y los 6 E2E pasan. Lighthouse del Login: LCP 2,6-3,1 s antes y 2,4-2,8 s después ([TESTING](TESTING.md#tamaño-del-build-y-lighthouse)).
- **[P] Siguiente.** El LCP ahora lo marca el logo PNG de 208 kB: achicarlo y precargarlo.

## Regenerar los tipos de la base (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-lutfrl` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** `database.types.ts` regenerado desde producción con el MCP `supabase-omega` (solo lectura). La única diferencia con el archivo anterior son las dos funciones del PR #38: `is_agora_admin` y `owns_journal_entry`; tablas (28) y demás funciones sin cambios.
- **[C] Comprobado.** `npm run typecheck`, `npm run lint` (0 errores), `npm test` (111 pasan) y `npm run build`.
- **[P] Siguiente.** El «qué sigue» de la pirámide (`PIRAMIDE_TESTING.md`).

## Revisar la pirámide de testing y pasar a TDD (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-f0lq51` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** Solo documentación. `PIRAMIDE_TESTING.md` al día con lo mergeado (PRs #33 a #39; el SQL del #38 ya está aplicado), con una sección de cómo se trabaja con TDD y otra de «qué sigue». TDD escrito en CLAUDE.md (§2, §8 y §16), REVIEW.md (regla 8) y TESTING.md.
- **[C] Decisión.** Ricardo eligió TDD estricto (12/12/2026): toda funcionalidad nueva y todo arreglo empiezan por un test que falla.
- **[P] Siguiente.** Regenerar `database.types.ts`; después, el «qué sigue» de la pirámide (la foto del esquema y los PENDIENTE quedaron resueltos en el PR #41).

## Foto del esquema al 12/12 y tests de RLS sin pendientes (12 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/rls-foto-esquema` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** `supabase/esquema/esquema-produccion.json` exportado por Ricardo después de aplicar el SQL del PR #38 (trae `owns_journal_entry`, `is_agora_admin`, el trigger de `friend_requests`, las políticas nuevas y, por primera vez, `permisos_tablas`). `generarEsquema.mjs` ahora copia los permisos de tablas de la foto. Los 11 PENDIENTE de `02` y `04` son comprobaciones normales, y se sumaron dos de Ágoras (la dueña suma miembros; un miembro ve a los demás): 110 en total.
- **[C] Comprobado.** Tests de RLS en local con la foto nueva: todos pasan. Con la foto vieja, los convertidos fallan (prueba de que detectan el hallazgo).
- **[P] Pendiente.** Regenerar `database.types.ts` desde Claude Code local (la app no usa las dos funciones nuevas, así que no bloquea).

## Arreglos de RLS: compartir, Ágoras y amistades (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/rls-arreglos` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Cerrar los 6 hallazgos de los tests de RLS del paso 8 (PR 37): compartir journals y sumar o quitar miembros de Ágoras fallaban por recursión de políticas; rechazar una amistad violaba la restricción; una amistad se podía forzar de dos maneras; una operación se podía colgar del journal de otro.
- **[C] Cambios.** `supabase/sql/2026-12-11-arreglos-rls-compartir-agoras-amistades.sql`: funciones `owns_journal_entry` e `is_agora_admin` (security definer, solo preguntan por quien llama), políticas nuevas en `journal_shares`, `agora_members`, `friend_requests`, `operations` y `funding_account_balance_events`, `'rejected'` admitido en `friend_requests` y trigger que impide cambiar quién envía o recibe una solicitud. Compartir con un Ágora ya no exige amistad con cada miembro, y cada miembro ve a los demás miembros. No cambia código de la app.
- **[C] Comprobado.** En la réplica del paso 8 (aplicado dos veces): los 11 PENDIENTE pasan a ok (108 comprobaciones), y una prueba aparte de Ágoras confirma que un admin no crea admins, quita miembros pero no a la dueña, un miembro no amigo comparte al Ágora y nadie escribe eventos de saldo en un journal ajeno. Revisión con contexto limpio hecha y corregida.
- **[C] Aplicado.** Ricardo corrió el paso 0 y aplicó el SQL en producción el 12/12/2026; las pruebas en la app con una cuenta de prueba salieron bien.
- **[P] Pendiente.** refrescar la foto del esquema, regenerar `database.types.ts` (dos funciones nuevas) y cambiar los PENDIENTE por comprobaciones normales, sumando las de Ágoras.

## Tests de RLS sobre un Postgres desechable, paso 8 de la pirámide (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/piramide-paso-8` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Paso 8 de [PIRAMIDE_TESTING](PIRAMIDE_TESTING.md): probar las políticas RLS reales sin tocar producción.
- **[C] Cambios.** `trading-mind-coach/supabase/tests/`: entorno parecido a Supabase, generador del esquema desde la foto de producción, ayudas de test y 6 archivos de tests (97 comprobaciones y 11 PENDIENTE). Job «Tests de RLS (Postgres)» en CI con `postgres:17`. Detalle en [TESTING](TESTING.md#tests-de-rls-sobre-un-postgres-desechable-paso-8). No cambia la app ni la base.
- **[C] Comprobado.** `correr.sh` pasa en local (Postgres 16). Con una política aflojada a propósito (`using (true)` en `funding_accounts`) o con RLS apagado en `operations`, los tests fallan. Revisión con contexto limpio: `debe_fallar` exige el código de error (había 6 comprobaciones que pasaban por la recursión o por un permiso de la tabla de test), `correr.sh` rechaza servidores no locales y borra la base al terminar, y el generador avisa si la foto trae vistas o no trae permisos de tablas.
- **[P] Hallazgos.** 6 fallos reales en producción, marcados como PENDIENTE (tabla en TESTING): compartir journals y sumar o sacar miembros de un Ágora chocan con una recursión de políticas; rechazar una amistad viola una restricción; una amistad se puede forzar sin consentimiento de dos maneras; una operación se puede colgar del journal de otro. Se arreglan con un `.sql` aparte que aplica Ricardo.
- **[P] No ejecutado.** Los `.sql` de `supabase/sql/` no se prueban en la réplica. No se confirmó en producción que compartir y las Ágoras fallen: se ve en la réplica con las mismas políticas.

## Tests E2E con Playwright, paso 9 de la pirámide (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/piramide-paso-9` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Paso 9 de [PIRAMIDE_TESTING](PIRAMIDE_TESTING.md): los recorridos que no pueden fallar, en un navegador real y sin tocar producción.
- **[C] Cambios.** Dependencia de desarrollo `@playwright/test` 1.66.0 (fija), `playwright.config.ts`, `tsconfig.e2e.json` (el typecheck también revisa los tests), `e2e/` con un Supabase falso y 6 tests (login, sesión del día, quiz post-sesión), `npm run test:e2e` y job «Tests E2E (Playwright)» en CI. No cambia la app. Detalle en [TESTING](TESTING.md#tests-e2e-con-playwright-paso-9).
- **[C] Comprobado.** 6 de 6 pasan, dos corridas seguidas (~11 s). Si se rompe a propósito el guardado de la aceptación del briefing (`acknowledged_at: null` en `api.ts`), `sesion-del-dia` falla. typecheck y lint (0 errores) pasan.
- **[P] Pendiente.** Más recorridos cuando una funcionalidad nueva lo pida (TDD); accesibilidad automática y regresión visual siguen sin fecha.

## Paso 7 de la pirámide: tests de la Edge Function del calendario (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/piramide-paso-7` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** Sin SQL ni dependencias de la app.
  - `economic-calendar/feedCache.ts` (nuevo): descarga del feed, caché (10 min, copia de hasta 6 h, reintento al minuto, una descarga compartida) y `readPublicKey`, sacadas de `index.ts` con la descarga y el reloj como parámetros. Mismo comportamiento.
  - `feedCache.test.ts`: 9 tests con `deno test`, feed falso y reloj manual.
  - CI: job nuevo «Tests de Edge Functions (Deno)» (`denoland/setup-deno@v2`, `deno test` y `deno check` de `index.ts`).
- **[C] Pruebas.** Deno no se puede instalar en el entorno de Claude (red bloqueada a deno.land): los 9 tests se corrieron con Node 22 y un `Deno.test` simulado, todos OK. La corrida real con Deno es la del CI del PR.
- **[P] Pendiente.** Desplegar la función después del merge a `main` (el código cambió de archivo, no de comportamiento).

## Paso 6 de la pirámide: tope de tamaño del build y Lighthouse (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/piramide-paso-6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Cambios.** Sin SQL ni dependencias. `scripts/checkBundleSize.mjs` y `npm run size`: el CI falla si el JS de entrada pasa 155 kB gzip, una página 35 kB o el CSS 20 kB. Paso nuevo en `.github/workflows/ci.yml` después del build.
- **[C] Medido.** JS de entrada 146,5 kB, CSS 18,1 kB y `JournalEntry` 16,5 kB (gzip). Lighthouse de Login (3 corridas, móvil): 91-97, LCP 2,6-3,5 s, CLS 0,008. Con un tope de 100 kB el script falla con código 1 (comprobado).
- **[P] Pendiente.** Lighthouse de Dashboard, Journal y Estadísticas con una cuenta de prueba (pasos en [TESTING](TESTING.md#tamaño-del-build-y-lighthouse)).

## Borrar el journal de prueba del 17/10/2026 (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-q1wnl6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Ricardo cargó en producción un journal de prueba (17/10/2026, 1 operación, +$100, cuenta LRB23) y la app no tiene forma de borrar un journal (no existe ningún `delete` de `journal_entries` en `src/`).
- **[C] Cambios.** `supabase/sql/2026-12-11-borrar-journal-prueba-17-10.sql`: cambio de datos de un solo usuario, no de esquema. Paso 1 de lectura y paso 2 que borra el journal (cascade: operaciones y vínculos con cuentas), sus `virtus_events`, misiones base y briefing del día, y devuelve a la cuenta lo que el journal le sumó (borrando sus eventos `journal_pnl_sync`). Aborta si no hay exactamente 1 journal con 1 operación y P&L 100, o si a una cuenta se le aplicó otra cifra. El correo se escribe solo en el SQL Editor.
- **[C] Pruebas.** Réplica local mínima en Postgres 16: borra solo ese journal (quedan el 27/10 y el 17/10 de otro usuario), saldo −100, segunda corrida sin cambios, aborta con P&L distinto, con doble aplicación y con el correo sin reemplazar.
- **[C] Revisión.** Revisión con contexto limpio: se agregó filtro por usuario en los borrados, comprobación de lo aplicado y de la fila actualizada, `into strict` y los residuos en el comentario.
- **[C] Aplicado (11/12/2026).** Ricardo lo corrió en el SQL Editor y confirmó que el 17/10 ya no aparece en la app.
- **[P] No ejecutado.** Comprobaciones de la app: el PR no toca código.

## Configuración de Auth en producción (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/m8-auth-1797002518` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo M8 de la auditoría: `supabase/config.toml` (solo local) tiene `minimum_password_length = 6` y `enable_confirmations = false`; había que revisar los valores de producción.
- **[C] Cambios.** Sin código ni SQL. Ricardo configuró en el dashboard (Authentication) la confirmación de correo, el largo mínimo de contraseña (8 o más), la protección de contraseñas filtradas si el plan la ofrece y revisó que el registro público siga apagado (11/12).
- **[P] No ejecutado.** Claude no tiene acceso al dashboard: la configuración la hizo y la confirmó Ricardo. Con esto quedan cerrados todos los hallazgos de la auditoría del backend.

## Quitar el aviso al dueño de las reglas (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-htgqqp` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** El dueño le dio a Ricardo control total para mejorar el proyecto. Las reglas ya no piden avisar al dueño ni su visto bueno.
- **[C] Cambios.** `CLAUDE.md` §6.7 (borrar tablas o columnas con datos lo aprueba Ricardo), §9 (Ricardo responsable técnico y nota del 11/12), §10 (publicar en `main`: solo el dueño avisa a Ricardo), §16; `docs/FLUJO_DE_RAMAS.md`, `docs/OPERACIONES.md` §2, §3 y §5, `docs/PIRAMIDE_TESTING.md`. Se mantiene traer `desarrollo` antes de cada tarea y que el SQL lo aplica una persona a mano.
- **[P] No ejecutado.** Comprobaciones de la app: el PR solo cambia documentación.
- **Siguiente paso.** Ricardo revisa y mergea a `desarrollo`.

## Paso 4 de la pirámide: misiones, medallas y plantillas del Coach (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-f0lq51` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Paso 4 de [PIRAMIDE_TESTING](PIRAMIDE_TESTING.md). Decisión de Ricardo (11/12): no agregar funcionalidades hasta cubrir toda la pirámide.
- **[C] Cambios.** Sin SQL.
  - `test/registerTsResolve.mjs` y `test/tsResolveHooks.mjs`: `npm test` resuelve imports sin extensión entre módulos de `src/lib/` (Node no lo hace solo). Sin dependencias nuevas.
  - `src/lib/omegaRecapRules.ts` (nuevo): agrupación por día, rango de fechas, «ayer» del Briefing, plan de acción, Recap Semanal y Cierre Mensual. `omegaRecap.ts` queda solo con las lecturas y recibe `getLatestPriorDisciplineDay`, que estaba en `omegaCoachTemplates.ts`: las plantillas ya no dependen de Supabase.
  - Arreglo de texto: el veredicto mensual con pérdida decía «P&L neto negativo de $-300.00»; ahora «$300.00».
- **[C] Pruebas.** 28 tests nuevos (`medals`, `missionCatalog`, `omegaCoachTemplates`, `omegaRecapRules`), los cuatro módulos al 100 % de líneas. `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (111) y `build` OK.
- **[P] No ejecutado.** No se abrió la app; Recap, Cierre y Briefing dan el mismo texto que antes salvo el arreglo del P&L negativo.
- **[P] Anotado.** `weekBucketKey` (`tradeMetrics.ts`) copia el cálculo de `getWeekBounds` porque antes no se podía importar en tests; ya se puede unificar.

## Paso 3 de la pirámide: reglas de las cuentas de fondeo (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-f0lq51` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Paso 3 de [PIRAMIDE_TESTING](PIRAMIDE_TESTING.md): sacar a `src/lib/` y probar la lógica de las cuentas de fondeo cargadas a mano.
- **[C] Cambios.** Sin SQL.
  - `src/lib/fundingRules.ts` (nuevo): barra MLL→meta, ganancia hacia la meta, conteo por estado, Trading Days por cuenta, variación de 7 días y validación del formulario, del saldo y del payout. La usan `FundingAccountCard`, `Conexiones`, `FundingHistoryModal` y `api.ts` (que ya no repite esas cuentas).
  - Arreglo: `computeDangerPct` con el MLL igual o por encima del saldo inicial devolvía `NaN` («Drawdown NaN%») o 0 % con la cuenta ya quemada. Ahora devuelve 100 si el saldo está en el límite o debajo y 0 si está arriba.
  - Arreglo: un campo numérico vacío se guardaba como 0 (`Number('')` es 0): balance inicial al crear la cuenta y «Actualizar Balance». Ahora se rechaza.
  - Nueva validación al crear una cuenta: MLL < balance inicial < meta, balance inicial > 0 y Daily Loss Limit > 0 si se carga. Las cuentas que ya existen no cambian.
  - Comentarios de `risk.ts` y `api.ts` que nombraban `useOmegaAgent` y `_shared/omega.ts` (ya borrados).
- **[C] Pruebas.** 18 tests nuevos o ampliados (`fundingRules.test.ts`, `risk.test.ts`; los dos de `computeDangerPct` fallaban antes del arreglo). `fundingRules.ts` y `risk.ts` al 100 % de líneas. `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (83) y `build` OK.
- **[P] No ejecutado.** No se abrió la app: el cambio de pantalla es solo el mensaje de error del formulario. Probar en el Preview con una cuenta de prueba.
- **[P] Anotado.** El tipo de drawdown (EOD, TRAILING, DAILY) es solo una etiqueta: el MLL es el número fijo que carga el usuario. Que el MLL suba con el saldo máximo (trailing) es una funcionalidad aparte. Una cuenta vieja con el MLL igual al saldo inicial ahora marca 100 % y dispara el aviso de riesgo.

## Quitar la columna `perfil_psicologico_actual` y cerrar B7 (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Último resto de la IA en la base y cierre de B7.
- **[C] Cambios.** `supabase/sql/2026-12-11-quitar-perfil-psicologico.sql`: borra `profiles.perfil_psicologico_actual`. Si algún perfil tiene un valor distinto del texto por defecto, falla sin borrar nada.
- **[C] Consultado (solo lectura, 11/12/2026).** 5 perfiles, todos con el texto por defecto (nunca guardó datos reales); ninguna función, política ni trigger la usa; la app tampoco.
- **[C] Decisión B7 (Ricardo, 11/12/2026).** "Hoy" sigue siendo la hora local del dispositivo; no se guarda zona en `profiles`. Tras el PR 26 todos los cálculos de fecha usan la hora local.
- **[C] Pruebas.** Réplica local en Postgres 16: con un valor propio falla sin borrar; con el default, borra; segunda corrida sin errores.
- **[C] Revisión.** Revisión con contexto limpio: default idéntico al de la base y nada depende de la columna. Corregido: bloqueo de la tabla antes de contar, `begin`/`commit` explícitos y vuelta atrás exacta en el comentario.
- **[C] Aplicado (11/12/2026).** Ricardo lo aplicó; consulta de solo lectura posterior: la columna ya no existe. `database.types.ts` regenerado (solo quita la columna) y `supabase/esquema/esquema-produccion.json` exportado de nuevo (28 tablas, 25 funciones, 94 políticas).

## Rango Virtus único, límite del bucket de Ágoras y caché del calendario (11 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-kj5alz` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgos N5, M4 (lo que faltaba) y R6 de la auditoría.
  - N5: `get_friend_virtus_stage` sumaba solo `virtus_events` y `get_agora_member_virtus_stage` sumaba además `weekly_missions`; la app suma también `medal_unlocks`. Las dos funciones usaban umbrales viejos (501/1.501/3.501/7.000) y la app 2.500/7.500/17.500/37.500: con 3.000 puntos el usuario se veía ETHOS y un amigo lo veía PRAXIS.
  - M4: `agora-files` sin límite de tamaño; la app aceptaba cualquier `image/*` y el bucket de capturas solo 7 tipos (un .bmp fallaba con un error confuso).
  - R6: el calendario económico bajaba el feed de ForexFactory en cada pedido.
- **[C] Cambios.**
  - `supabase/sql/2026-12-11-rango-virtus-unico.sql`: `virtus_total_points` (suma de las tres tablas, security invoker), `virtus_stage_for_points` (umbrales de `virtus.ts`), `get_my_virtus_total` y las dos funciones de rango reescritas con ellas. `getVirtusTotal()` hace un solo pedido (cierra el pendiente de R1).
  - `supabase/sql/2026-12-11-limite-bucket-agoras.sql`: `file_size_limit` de 25 MB en `agora-files`.
  - `storageRules.ts`: lista de tipos de captura igual a la del bucket; sin tipo o con alias (`image/jpg`) se sube una copia con el tipo correcto.
  - `economic-calendar`: caché en memoria de 10 minutos, límite de 8 s por descarga, copia de respaldo de hasta 6 horas si el feed falla (reintento cada minuto) y una sola descarga para pedidos simultáneos.
- **[C] Pruebas.** SQL en Postgres 16 local con RLS y roles simulados, dos corridas: rango de amigo y de Ágora con la suma de las tres tablas, `null` sin amistad o sin Ágora compartida, `virtus_total_points` con el id de otro devuelve 0, `anon` sin permiso. Edge Function con Deno 2.9 (`deno check` y corrida local con feed simulado: caché, pedidos simultáneos, copia de respaldo, respuesta inválida). 7 tests nuevos (umbrales SQL = `stageBadges`, tipos y tamaños de los buckets = `storageRules`, `parseVirtusTotal`). `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (62) y `build` OK.
- **[C] Aplicado en producción** `2026-12-11-rango-virtus-unico.sql` (Ricardo, 11/12). Tipos regenerados con `supabase-omega` (+3 funciones). `virtusSqlCatalog.test.ts` normaliza CRLF: en Windows con `core.autocrlf` fallaban 3 tests.
- **[C] Aplicado en producción** `2026-12-11-limite-bucket-agoras.sql` (Ricardo, 11/12; `agora-files` con `file_size_limit` 26214400, privado). `economic-calendar` desplegada y Preview probado por Ricardo (11/12). M8 (Auth: confirmación de correo, mínimo 8 caracteres, contraseñas filtradas) se revisa a mano en el dashboard.
- **[C] Revisión.** Revisión con contexto limpio (Opus): sin filtración de puntos ajenos, total igual al anterior, subida con `Blob` correcta. Corregido: límite de 8 s al feed (un cuelgue dejaba sin calendario aunque hubiera copia) y `target_user` nulo devolvía LOGOS.
- **[P] Anotado.** `sumColumn` (`pagination.ts`) queda sin uso en la app; no se borró. Los tests de SQL leen archivos por nombre: si un `.sql` posterior cambia umbrales o buckets, hay que apuntarlos al nuevo. Si el feed falla al cambiar la semana, la copia puede mostrar la semana anterior hasta 6 h.

## Borrar restos de la IA en la base (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo B6: tablas y funciones de la IA sin uso.
- **[C] Cambios.** `supabase/sql/2026-12-10-borrar-restos-ia.sql`: borra `trade_embeddings`, `user_rule_chunks`, `match_trades`, `match_user_rule_chunks`, `match_trade_embeddings` y `get_friend_gamification`. Si alguna tabla tiene filas, falla sin borrar nada. Deja la extensión `vector` y el nombre `ai_missions` (en uso).
- **[C] Consultado (solo lectura, 10/12/2026).** Las dos tablas tienen 0 filas y ninguna vista depende de ellas; por eso no aplica §6.7.
- **[C] Pruebas.** Réplica local en Postgres 16: con una fila falla y no borra nada; vacías, borra todo; segunda corrida sin errores.
- **[C] Aplicado (11/12/2026).** Ricardo lo aplicó con éxito. Consulta de solo lectura posterior: las 2 tablas y las 4 funciones ya no existen. `database.types.ts` regenerado sin ellas (solo bajas); `typecheck`, `lint`, `npm test` (62) y `build` OK.
- **[P] Pendiente.** Otros restos posibles, sin tocar: `profiles.perfil_psicologico_actual`.

## Tipos reales de la base en el cliente (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo B2: `database.types.ts` viejo y cliente sin tipos, con `any` en `api.ts`.
- **[C] Cambios.** Sin SQL.
  - `database.types.ts` generado el 10/12/2026 del esquema real (MCP `supabase-omega`, solo lectura, en la PC de Ricardo) y `createClient<Database>`.
  - `api.ts`: sin `any`. `readCustomFields` reemplaza el bloque copiado en dos lecturas del journal; `mapFundingAccountRow` tipado; `saveJournalOperations` omite `p_funding_account_ids` en vez de mandar null (la función tiene `default null`).
  - `createdAt` de `PendingFriendRequest` y `FeedbackItem` pasa a `string | null` (la columna admite null; ninguna pantalla lo usa).
  - Docs: CLAUDE.md §5, REVIEW.md y OPERACIONES §8 (cómo regenerar los tipos).
- **[C] Pruebas.** `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (62) y `build` OK.

## Limpieza de configuración, errores, fechas y filtros (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgos B3, B4, B5, B7 y B8 de la auditoría.
- **[C] Cambios.** Sin SQL.
  - B3: se borran `vite.config.js` y `vite.config.d.ts` (generados por `tsc -b` y cargados por Vite antes que el `.ts`); `tsconfig.node.json` pasa a `noEmit` y `.gitignore` los ignora.
  - B4: `supabaseClient.ts` lanza un error claro si falta `VITE_SUPABASE_URL` o `VITE_SUPABASE_ANON_KEY`.
  - B5: `awardMedalUnlockIfNew` ya no oculta el error 42P01 (tabla inexistente).
  - B7: `getWeekBounds` pasa a `calendar.ts` y la usa también `economicCalendar.ts`; `weekBucketKey` deja de usar `toISOString()` (en zonas lejos de UTC agrupaba en el domingo anterior).
  - B8: los dos `.or()` de `friend_requests` se arman con `src/lib/postgrestFilters.ts`, que exige UUID.
- **[C] Pruebas.** 6 tests nuevos (`postgrestFilters.test.ts`, `getWeekBounds`, y `tradeMetrics.timezone.test.ts`, que falla sin el arreglo). `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (62) y `build` OK.
- **[P] Pendiente.** B7 completo (guardar la zona horaria del trader en `profiles`) necesita SQL y una decisión de diseño. B2 (tipos de la base) y B6 (restos de IA) van en PRs aparte.

## Archivos más seguros en Storage (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo M4: rutas con el nombre original, sin validar tipo ni tamaño, enlaces firmados de 7 días y archivos huérfanos en Ágoras.
- **[C] Cambios.** Sin SQL. Reglas en `src/lib/storageRules.ts`:
  - Rutas con `crypto.randomUUID()` + extensión; el nombre original queda solo en `agora_files.file_name`. Las carpetas que exigen las políticas no cambian.
  - Capturas: solo imágenes (sin SVG), hasta 10 MB; sin tipo del navegador decide la extensión. Si un archivo de la tanda falla, se suben los demás.
  - Ágoras: bloquea páginas y ejecutables (html, svg, xml, js, hta, exe…), hasta 25 MB.
  - Enlaces firmados de 7 días a 2 horas. La descarga del journal vuelve a firmar antes de exportar y "Abrir" en Ágoras firma al hacer clic.
  - `uploadAgoraFile` borra el archivo si falla el registro; `removeAgoraFile` borra primero el registro y después el archivo.
- **[C] Pruebas.** 5 tests nuevos (`storageRules.test.ts`). `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (56) y `build` OK.
- **[C] Revisión.** Revisión con contexto limpio (Opus): rutas compatibles con todas las políticas de Storage. Corregido: descarga y "Abrir" con enlaces vencidos, `remove()` que no avisa si RLS no deja borrar, más extensiones bloqueadas, imágenes sin tipo, tanda que se cortaba en el primer error, `contentType` sin efecto.
- **[P] Pendiente.** La validación es del navegador: el límite real es `allowed_mime_types` y `file_size_limit` en los buckets (SQL aparte).

## Menos consultas desde la app (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgos R2–R4: la app repetía consultas grandes o en serie.
- **[C] Cambios.** Sin SQL.
  - R2: `AgoraDetail` pide solo los mensajes nuevos (desde el último menos 60 s de margen, deduplicados), solo los perfiles de autores desconocidos, y no consulta con la pestaña oculta.
  - R3: `useDesktopNotifications` hace las 4 consultas en paralelo (`allSettled`) y no consulta si el navegador no dio permiso de notificaciones.
  - R4: `getAgoraFiles` firma todos los archivos en un pedido; `checkForNewMedalUnlocks` lee las medallas ya otorgadas y solo escribe las nuevas (cada una por separado, para que `guard_medal_unlocks` rechace solo la que tenga problema).
  - Reglas puras en `src/lib/socialRules.ts`.
- **[C] Pruebas.** 7 tests nuevos (`socialRules.test.ts`). `typecheck`, `lint` (0 errores, 11 avisos previos), `npm test` (51) y `build` OK.
- **[C] Revisión.** Revisión con contexto limpio (Opus): medallas con resultado idéntico. Corregido: margen de 60 s (un mensaje confirmado tarde podía perderse), orden por hora real y no por texto, y la respuesta se junta con la lista vigente y se descarta al salir de la pestaña.
- **[P] Anotado.** Al dar permiso de notificaciones, el primer chequeo solo toma la foto inicial: lo que cambie en esos 90 s no se avisa. Si a alguien lo sacan del Ágora, sigue viendo los mensajes ya cargados hasta salir de la pestaña.
- **[P] Siguiente paso.** Probar en el Preview: mensajes de un Ágora (enviar y recibir desde otra cuenta), archivos de un Ágora y sellar un día que desbloquee una medalla.

## Permisos de funciones sin uso y sin sesión (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo N4: funciones viejas o rotas (`get_friend_gamification`, `match_trades`, `match_user_rule_chunks`) y tres funciones en uso (`get_friend_virtus_stage`, `get_agora_member_virtus_stage`, `search_agoras`) se podían ejecutar sin sesión (rol `anon`). Sin sesión, `search_agoras` devolvía todas las Ágoras.
- **[C] Cambios.** `supabase/sql/2026-12-10-permisos-funciones.sql`: las tres sin uso solo quedan para `service_role`; las tres en uso quedan solo para `authenticated`. No se borra nada. Busca las funciones por nombre en `pg_proc` y al final comprueba los permisos; si algo queda mal, falla y no cambia nada.
- **[C] Pruebas.** Postgres 16 local con funciones simuladas, dos corridas: `anon` sin acceso, `authenticated` con las de uso, `service_role` con todas.
- **[C] Revisión.** Revisión con contexto limpio (Opus): firmas y usos verificados (ninguna pantalla sin sesión las llama). Corregido: comentario de `get_friend_gamification` (consulta `trades`, que no existe), búsqueda por nombre en vez de por firma y comprobación final.
- **[C] Aplicado en producción** (Ricardo, 10/12, PR 23).
- **[P] Pendiente.** Borrar esas funciones y los restos de la IA (B6) necesita aprobación del dueño.

## Políticas de Storage: auth.uid() una vez por consulta (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Tercera parte de R5: las políticas de `storage.objects` (capturas del journal y archivos de Ágoras) seguían con `auth.uid()` a secas, y esa tabla guarda los archivos de todos los usuarios.
- **[C] Cambios.** `supabase/sql/2026-12-10-storage-auth-uid-una-vez.sql`: misma lógica que el de `public`, filtrada a `storage.objects`. Corregido el comentario del archivo de `public` que decía que Storage no se podía alterar.
- **[C] Pruebas.** Postgres 16 local con un esquema `storage` simulado y las 10 políticas de la foto: 10 reescritas, luego 0; un usuario sigue viendo solo sus archivos.
- **[C] Revisión.** Revisión con contexto limpio (Opus): sin hallazgos de riesgo; agregadas la consulta previa y la nota de límite en la cabecera.
- **[C] Aplicado en producción** (confirmado por Ricardo el 10/12, PR 22).
- **[P] Anotado.** Hay 3 pares de políticas repetidas en `journal-screenshots` (misma condición). No hacen daño; borrarlas sería otra decisión.

## Políticas RLS: auth.uid() una vez por consulta (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Segunda parte de R5: las políticas RLS llamaban a `auth.uid()` a secas, y Postgres lo recalcula en cada fila.
- **[C] Cambios.** `supabase/sql/2026-12-10-rls-auth-uid-una-vez.sql`: lee las políticas vivas de `public` (`pg_policies`) y las reescribe con `alter policy`, envolviendo `auth.uid()`/`auth.role()` en `(select ...)`. Conserva nombre, roles, comando y si es restrictiva. No toca Storage. `set local lock_timeout = '2s'`.
- **[C] Pruebas.** Postgres 16 local (producción es 17): primera corrida 21 políticas, segunda 0; ninguna sin envolver ni doble; los escenarios de RLS de fondeo rechazan lo mismo que antes.
- **[C] Revisión.** Revisión con contexto limpio (Opus): simuló el reemplazo sobre las 98 expresiones de la foto del esquema, sin cambios de semántica. Corregido: `set local`, timeout de 2 s, consulta previa que no cuenta las ya envueltas, comprobación de dueño de tablas y copia de respaldo en la cabecera.
- **[C] Aplicado en producción** (confirmado por Ricardo el 10/12).
- **[P] Pendiente.** Políticas de `storage.objects`: van en `2026-12-10-storage-auth-uid-una-vez.sql` (bloque de arriba).

## Índices para las consultas frecuentes (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo R5 de la auditoría: solo existían las claves primarias y los `unique`, así que cada consulta por usuario, journal o ágora recorría la tabla completa.
- **[C] Cambios.** `supabase/sql/2026-12-10-indices-rendimiento.sql`: 30 índices con `if not exists` (operaciones, Virtus, sesión, fondeo, social y Ágoras, más las llaves foráneas con `on delete cascade`). Solo agrega índices; con `lock_timeout` de 5 s. Requiere `2026-12-09-sellado-atomico.sql` aplicado.
- **[C] Pruebas.** Aplicado dos veces en una réplica del esquema de producción en Postgres 16 local: 30 índices, sin errores. Sin el SQL de sellado falla y no queda nada a medias en el SQL Editor (una sola transacción).
- **[C] Revisión.** Revisión con contexto limpio (Opus): sin duplicados ni columnas inexistentes; agregados 3 índices de llaves foráneas que faltaban, el `lock_timeout` y la nota del requisito; quitado un `analyze` innecesario.
- **[C] Aplicado en producción** (30 índices confirmados por Ricardo el 10/12). **[P]** Regenerar `supabase/esquema/esquema-produccion.json`.
- **[P] Pendiente.** Las políticas RLS usan `auth.uid()` sin `(select ...)`; cambiarlo es otra tarea (83 políticas).

## Totales sin el corte de 1.000 filas (10 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo R1 de la auditoría: Supabase devuelve como máximo 1.000 filas por pedido y corta sin avisar. `getVirtusTotal`, `getStatsPreview`, `getAllOperations`, `getDisciplineInputsByDate` y `getMacroNewsFlagsByDate` bajaban todo de una vez: con más filas, el total de Virtus (y el rango) de un usuario activo dejaba de subir y las estadísticas quedaban incompletas.
- **[C] Cambios.** `src/lib/pagination.ts` (`fetchAllPages`, `sumColumn`, `SUPABASE_MAX_ROWS = 1000`) pide por páginas con orden estable; las cinco funciones lo usan. `getStatsPreview` filtra el rango en la base (`statsRangeStart` en `calendar.ts`) en vez de bajar todas las operaciones. Sin SQL.
- **[C] Pruebas.** 8 tests nuevos (`pagination.test.ts`, `calendar.test.ts`). `typecheck`, `lint` (0 errores), `npm test` (44) y `build` OK.
- **[C] Revisión.** Revisión con contexto limpio (Opus): corregido que "Hoy" de la vista previa contara journals con fecha futura (ahora `eq` para 'day'); paginada también `getMacroNewsFlagsByDate`. Anotado: si llega una fila nueva mientras se piden las páginas, una puede repetirse o saltarse hasta recargar (solo con más de 1.000 filas).
- **[P] Supuesto.** El tamaño de página tiene que ser igual a "Max rows" de Supabase (Settings → API, 1.000 por defecto). Si fuera menor, la paginación pararía antes.
- **[P] Pendiente.** Sumar el total de Virtus con una RPC en Postgres (un solo pedido) cuando haga falta; hoy son 3 pedidos más 1 por cada 1.000 filas.
- **Siguiente paso.** Probar en el Preview que Dashboard, Perfil, Estadísticas y Omega Coach muestren los mismos números que antes.

## Higiene del repo y cabeceras de seguridad (9 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgos M1, M2, M6 y M7 de la auditoría.
- **[C] Cambios.** Sacados de Git los `supabase/.temp/` (project-ref y URL del pooler) y agregados a `.gitignore`; `cleanup_test_session.sql` sin el correo real (con el marcador no borra nada); `economic-calendar` con `supabase-js` en versión fija (`npm:@supabase/supabase-js@2.112.3`), solo POST/GET y mensaje de error genérico; `vercel.json` con CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- **[C] Pruebas (nube).** Build servida con las cabeceras de `vercel.json` y abierta en Chromium: el login carga, las fuentes Cinzel e Inter cargan y no hay violaciones de CSP (ni al intentar iniciar sesión). `typecheck`, `lint`, `npm test` y `build` OK.
- **[P] Decidido no hacer.** CORS de la Edge Function sigue en `'*'` (exige el token del usuario; limitarlo obliga a listar cada Preview). `npm audit`: quedan 2 avisos de Vite/esbuild que solo afectan al servidor de desarrollo; el arreglo es subir Vite de 5 a 8 (cambio mayor, otro PR con aprobación).
- **[P] No ejecutado.** Redesplegar `economic-calendar` (lo hace Ricardo). M8: revisar en Supabase → Authentication que la contraseña mínima sea 8 y que "Leaked password protection" esté activa.
- **[C] Revisión.** Subagente revisor (Opus): sin hallazgos altos ni medios. Agregado `assets.vercel.com` a `font-src` (barra de comentarios de los Previews). La CSP supone que `VITE_SUPABASE_URL` es `*.supabase.co`.
- **[P] Al traer este cambio.** `git pull` borra la carpeta local `supabase/.temp/`; si el CLI la modificó y el pull se queja, `git checkout -- supabase/.temp trading-mind-coach/supabase/.temp` antes. Para desplegar funciones, usar `--project-ref` o volver a correr `supabase link`.
- **Siguiente paso.** Probar el Preview: iniciar sesión, journal con capturas, calendario y Realtime de Ataraxia sin errores de CSP en la consola.

## Permisos de las tablas de cuentas de fondeo (9 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Huecos de RLS anotados en el PR 17: `operation_funding_accounts`, `journal_funding_accounts` y `funding_payouts` aceptaban ids de cuentas de fondeo (o journals) de otro usuario.
- **[C] Cambios.** `supabase/sql/2026-12-09-permisos-cuentas-fondeo.sql`: políticas restrictivas de insert/update que exigen que la cuenta y el journal sean del usuario; `apply_funding_account_pnl` deja de poder llamarse como `anon`. Sin cambios en la app.
- **[C] Pruebas (nube).** El `.sql` corrido dos veces en Postgres 16 local; vincular, asociar o pagar sobre una cuenta ajena falla por RLS; lo propio, las lecturas, los borrados y `save_journal_operations` siguen funcionando; los 13 escenarios del sellado dan lo mismo.
- **[P] Fuera de alcance.** `funding_account_balance_events` sigue aceptando inserts del propio usuario (solo afecta su historial; el saldo ya lo edita él).
- **[C] Revisión.** Subagente revisor (Opus): sin hallazgos altos ni medios; agregadas restrictivas de update en `journal_funding_accounts` y `funding_payouts` por si algún día se habilita el update, y una consulta más al diagnóstico.
- **[P] No ejecutado.** Nada contra producción. El encabezado del `.sql` trae cuatro consultas de solo lectura para ver si ya hay filas que no cumplirían.
- **Siguiente paso.** Ricardo corre el diagnóstico (debe dar 0) y aplica el `.sql`, antes o después del merge.

## Sellado atómico de operaciones y P&L idempotente (9 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgos A2 y M5 de la auditoría: sellar la Fase 2 eran varias llamadas sueltas (borrar operaciones, insertarlas, vincular cuentas, sumar P&L cuenta por cuenta); un corte de red podía dejar el día sin operaciones o sumar dos veces el P&L. Cada sello final insertaba otra fila en `post_session_responses`.
- **[C] Cambios.** `supabase/sql/2026-12-09-sellado-atomico.sql`: RPC `save_journal_operations` (una transacción; P&L por diferencia contra los eventos `journal_pnl_sync` ya aplicados; marca `phase2_sealed_at` dentro de la misma transacción) y columna `post_session_responses.journal_entry_id` con índice único por (`user_id`, `journal_entry_id`) y políticas restrictivas para que nadie apunte a un journal ajeno. App: `saveJournalOperations` en `api.ts` reemplaza a `replaceOperations`, `replaceJournalFundingAccounts` y `applyOperationsPnlToAccounts`; el quiz se guarda con upsert por journal; armado de filas en `operationRules.ts` con tests.
- **[C] Cambio de comportamiento.** La Fase 2 no se puede sellar si alguna operación no tiene símbolo o dirección (antes se descartaba en silencio pero su P&L sí movía el saldo). Una cuenta de fondeo ajena o ya borrada que quedó en el borrador se ignora. Máximo 50 operaciones por día.
- **[C] Pruebas (nube).** El `.sql` corrido dos veces en Postgres 16 local; 13 escenarios, corridos dos veces sobre la misma base (sellar, re-sellar sin duplicar, corregir montos y cuentas, cuenta ajena o borrada, fallo a mitad con vuelta atrás total, orden de las filas, anon sin permiso, upsert del quiz, otro usuario sin poder ocupar el journal ajeno).
- **[C] Revisión.** Subagente revisor (Opus): corregidos el índice del quiz (un amigo podía trabar el sello final de otro), cuentas borradas en el borrador, operaciones incompletas selladas en silencio y capturas `null`. Quedan anotados huecos de RLS previos en `operation_funding_accounts`, `journal_funding_accounts` y `funding_account_balance_events` (otro PR). `typecheck`, `lint` (0 errores), `npm test` (36) y `build` OK.
- **[P] No ejecutado.** Nada contra producción. Orden: aplicar el `.sql` → probar el Preview → merge.
- **[P] Fuera de alcance.** El sello final sigue siendo varias llamadas (Virtus, misiones, quiz), pero cada una ya se puede reintentar sin duplicar.
- **Siguiente paso.** Ricardo aplica el `.sql` y prueba sellar la Fase 2 con una cuenta de fondeo de prueba.

## Simplificar las reglas del agente (9 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-98dqx9` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Ajustar CLAUDE.md, agentes, skill `verify` y guía visual a la guía de Anthropic sobre harnesses de agentes (sin roles fijos ni delegación obligatoria, reglas con su motivo, verificar una vez al final, sin énfasis en mayúsculas, sin reglas obsoletas).
- **[C] Cambios.** Borrados los agentes `explorador` e `implementador` (duplicaban los agentes generales); `revisor` se queda para la revisión con contexto limpio de cambios de riesgo (CLAUDE.md §13 paso 4, ahora con su motivo). CLAUDE.md §14 dice cuándo conviene delegar en vez de fijar roles. Quitados restos de Tradovate y `broker_connections`. `CLAUDE_INSTRUCTIONS.md` reescrita sin el rol de "Director de Arte", sin la IA y sin los puntos viejos de Virtus. `verify` apunta a §13 con un criterio de cierre.
- **[C] Sin cambios.** Reglas de SQL y producción, seguridad, flujo de ramas, permisos de `.claude/settings.json`, REVIEW.md. No toca la app ni la base de datos.
- **Siguiente paso.** Ricardo revisa el PR y lo mergea a `desarrollo`; conviene avisar al dueño del cambio en la guía visual.

## Validar en la base los puntos Virtus (9 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/virtus-validacion-1796756005` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Hallazgo A1 de la auditoría: el navegador escribía directo en `virtus_events`, `weekly_missions`, `medal_unlocks`, `core_mission_completions` y `ai_missions`, así que cualquiera podía darse puntos. Ricardo eligió validar en la base (la app sigue calculando).
- **[C] Cambios.** `supabase/sql/2026-12-08-validar-puntos-virtus.sql` (RPC `replace_virtus_events` y `complete_ai_mission`; triggers en semanales, medallas y misiones del día) y `…-cerrar.sql` (`virtus_events` solo lectura; `ai_missions` solo del catálogo y sin tocar la recompensa). `api.ts` usa las RPC; el sellado calcula con las operaciones que de verdad se guardan (`isPersistableOperation`). Tests: `operationRules.test.ts` y `virtusSqlCatalog.test.ts` (catálogos de TypeScript iguales al SQL).
- **[C] Cambio de comportamiento.** Volver a sellar un día ya no borra la XP de las misiones cobradas ese día. Las misiones pagan la XP del catálogo.
- **[C] Pruebas (nube).** Los dos `.sql` corridos dos veces en Postgres 16 local; el código viejo sigue funcionando con solo el primero; 16 grupos de escenarios (sellado exacto, omitir penalizaciones, inflar, repetir, journal ajeno, misiones copiadas o inventadas, reactivar vencidas, medallas, semanales, setups sin `id`, `anon`) con el resultado esperado. `typecheck`, `lint` (0 errores), `npm test` 30/30, `build`.
- **[C] Revisión.** Subagente revisor (Opus): corregidos el sellado con operaciones a medio llenar, setups sin `id`, borrar penalizaciones mandando una lista parcial, misiones fabricadas, reactivar misiones vencidas y llamadas en paralelo (`for update`).
- **[P] Límites conocidos.** El usuario sigue escribiendo libremente sus journals (incluidas fechas pasadas), el quiz y "rompí el plan"; los multiplicadores los elige la app; borrar un journal deja sus eventos sin journal pero contando. Limitar fechas o borrar en cascada cambia datos históricos: lo decide el dueño.
- **[P] No ejecutado.** Nada contra producción. Orden: primer `.sql` → probar Preview → merge → publicar en `main` → segundo `.sql`.
- **Siguiente paso.** Ricardo aplica el primer `.sql` y prueba sellar en el Preview.

## Rotación de la llave filtrada (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/verify-jwt-calendario-1796755471` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Hecho por Ricardo en producción (contado por él).** `economic-calendar` desplegada con la clave publishable (PR #12) y el calendario carga al abrir sesión; `VITE_SUPABASE_ANON_KEY` en Vercel es `sb_publishable_`; Edge Functions `evaluador-reglas`, `generar-embeddings` y `omega-coach` borradas; llaves heredadas (`anon` y `service_role`) desactivadas; login, operaciones y calendario probados después.
- **[C] Cambio.** `supabase/config.toml`: `verify_jwt = false` para `economic-calendar` (valida al usuario en su código; el chequeo de la plataforma no entiende las JWT signing keys). OPERACIONES §7 paso 5 con los pasos de la rotación del JWT secret.
- **[C] JWT secret heredado revocado (contado por Ricardo).** El proyecto ya estaba migrado a JWT signing keys (llave actual ECC). Ricardo desactivó Verify JWT en `economic-calendar`, revocó el secreto heredado (pasó a *Revoked*) y probó login, calendario y operaciones. Con eso la llave `service_role` filtrada ya no sirve ni como `apikey` ni como `Authorization`.
- **[P] Pendiente.** Revisar el `.env.local` de cada uno (`sb_publishable_`).
- **Siguiente paso.** Arreglos A1/A2/A5 de la auditoría (puntos Virtus desde el servidor).

## Clave publishable en `economic-calendar` (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/calendario-llave-publishable-1796748639` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Contexto.** PRs #10 y #11 publicados en `main`. Ricardo aplicó en producción `2026-12-08-seguridad-esquema.sql` y, después de publicar, `2026-12-08-limitar-lectura-profiles.sql` (ambos «Success»). Falta rotar la llave filtrada (OPERACIONES §7).
- **[C] Cambio.** `economic-calendar` crea su cliente con la clave publishable de `SUPABASE_PUBLISHABLE_KEYS` (con respaldo en `SUPABASE_ANON_KEY`), para que el calendario siga funcionando al desactivar las claves heredadas. OPERACIONES §7 paso 2 dice cómo desplegarla.
- **[P] No ejecutado.** La función no se desplegó ni se probó en Deno (no hay Deno en el entorno). Claude no despliega Edge Functions: la despliega una persona antes del paso 4 de OPERACIONES §7.
- **Siguiente paso.** Desplegar `economic-calendar`, comprobar el calendario y rotar la llave.

## Seguridad del esquema (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/seguridad-esquema-1796746829` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Objetivo.** Corregir lo urgente que mostró el esquema real exportado (PR #9): la llave `service_role` escrita en tres triggers, el bucket de capturas público, la búsqueda de amigos que obligaba a exponer todos los correos y la política `delete` que faltaba en `core_mission_completions`.
- **[C] Cambios.** `supabase/sql/2026-12-08-seguridad-esquema.sql` (quita los triggers `Filtro_Omega_Reglas`, `Memoria_Omega`, `Omega_Coach_Evaluador`; `journal-screenshots` privado, 10 MB, solo imágenes sin SVG; quien recibe un journal compartido puede firmar sus capturas; `delete` propio en `core_mission_completions`; RPC `find_profile_by_email`). `supabase/sql/2026-12-08-limitar-lectura-profiles.sql` (cada uno solo lee perfiles con los que tiene relación: solicitud de amistad pendiente o aceptada, mismo Ágora vía `is_agora_member`, o solicitud a un Ágora propia). `searchProfileByEmail` usa la RPC con correo exacto. OPERACIONES §7: rotar la llave.
- **[C] Pruebas (nube, Node 22).** Los dos `.sql` corridos dos veces seguidas contra un Postgres 16 local con tablas de ejemplo: sin errores. `typecheck` y `build` correctos; `lint` 0 errores (11 avisos previos); `npm test` 23/23.
- **[C] Revisión.** Subagente revisor (Opus): corregidos la rama de Ágoras de la política de `profiles` (no veía a otros miembros), los tipos de imagen (HEIC/HEIF/AVIF), las solicitudes rechazadas, transacción en los dos `.sql` y el aviso sobre `economic-calendar` en OPERACIONES §7.
- **[P] No ejecutado.** Nada contra producción. Falta: aplicar el primer `.sql`, mergear, publicar en `main`, aplicar el segundo `.sql` y rotar la llave (OPERACIONES §7).
- **[P] Riesgo.** El segundo `.sql` antes de publicar el código en `main` rompe la búsqueda de amigos por correo. Rotar la llave con el navegador todavía en la `anon` heredada deja la app sin conexión.
- **Siguiente paso.** Ricardo aplica el primer `.sql` y prueba el Preview.

## Versionar el esquema de producción (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-6lz1p6` desde `desarrollo` (`6f6d273`), PR contra `desarrollo`)

- **[C] Objetivo.** Paso 1 de la auditoría del backend: que el esquema real (RLS, RPC, índices, buckets) se pueda revisar en el repo. Hasta hoy solo existía en producción (hallazgo C2).
- **[C] Cambios.** `supabase/diagnostico/exportar-esquema.sql` (consulta de solo lectura sobre el catálogo que devuelve todo el esquema en un JSON y tapa los JWT y encabezados `*secret` de funciones y triggers), `supabase/esquema/esquema-produccion.json` (foto del 8/12/2026, 16:14 UTC, Postgres 17.11), `supabase/esquema/README.md` y OPERACIONES §6.
- **[C] Cómo se exportó.** Claude por Remote Control en la PC de Ricardo, con su autorización, una sola vez con `supabase-omega` (solo lectura). 30 tablas (todas con RLS), 83 políticas, 13 funciones, 4 triggers, 43 índices, 2 buckets.
- **[C] Hallazgo nuevo grave.** Tres triggers de `operations` (`Filtro_Omega_Reglas`, `Memoria_Omega`, `Omega_Coach_Evaluador`) llaman por HTTP a Edge Functions de la IA ya quitada y tienen escrita la llave `service_role` (y un `x-webhook-secret`). En el JSON del repo aparecen tapadas. Se corrigen en un PR aparte.
- **[P] No ejecutado.** `permisos_tablas` salió vacío en esta foto (la versión anterior de la consulta leía `information_schema`); la consulta ya está corregida para leer `pg_class.relacl` y se completa en la próxima exportación. Solo SQL de lectura y documentación: no se corrió el build.
- **Siguiente paso.** PR de seguridad: quitar los tres triggers, rotar la llave `service_role`, pasar `journal-screenshots` a privado y limitar `profiles`.

## Aplicado: quitar `broker_connections` (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/broker-aplicado-1796745784` desde `desarrollo`, PR contra `desarrollo`)

- **[C] SQL aplicado.** Ricardo corrió en el SQL Editor el diagnóstico y después el borrado de `supabase/sql/2026-12-08-quitar-broker-connections.sql`: «Success». Antes del borrado, el diagnóstico mostró que la tabla existía y estaba **vacía** (0 filas: nunca se guardaron credenciales), que solo `has_broker_connection(text)` la mencionaba y que no había vistas, llaves foráneas ni políticas RLS que dependieran de ella. Como no tenía datos, no hizo falta la aprobación del dueño (CLAUDE.md §6.7).
- **[C] Cambios.** CLAUDE.md §5, OPERACIONES §4 y el pendiente del bloque anterior, marcados como hechos.
- **[P] No ejecutado.** `database.types.ts` sigue listando la tabla y la función (archivo ya marcado como desactualizado; se regenera aparte). Solo documentación: no se corrió el build.
- **Siguiente paso.** Ninguno para brokers.

## Quitar la conexión con brokers (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/quitar-brokers-1796744400` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión de Ricardo.** No se usará conexión con brokers (Tradovate por API ni importación por CSV/tabla pegada): las operaciones se cargan a mano y Conexiones queda solo para crear a mano la réplica de cada cuenta de fondeo. Motivo técnico: Tradovate no da acceso por API a cuentas de prop firm ni de evaluación.
- **[C] Estado previo.** La importación ya no tenía pantalla desde `5dbd3c4` (26/8/2026); el código seguía en el repo sin uso.
- **[C] Cambios.** Borrados `src/lib/csvSync.ts`, `src/lib/tradovateApi.ts`, `src/components/TradovateConnectModal.tsx`, `insertSyncedOperations`, `SyncedTradeInput` y `ensureJournalEntryForDate` (solo los usaba la importación) de `api.ts`, las Edge Functions `tradovate-connect`, `tradovate-sync` y `_shared/tradovate.ts`, 18 reglas CSS sin uso y la dependencia `papaparse` (+ `@types/papaparse`). Se conservan la lectura de `broker_source` e `is_auto_synced` y la etiqueta «Sincronizado» del journal, para las operaciones viejas importadas. CLAUDE.md, OPERACIONES y PIRAMIDE_TESTING actualizados.
- **[C] Pruebas (nube, Node 22.23.5).** `typecheck` y `build` correctos; `lint` 0 errores; `npm test` 23/23.
- **[C] Hecho después (ver bloque de arriba).** Las Edge Functions desplegadas las borró Ricardo (8/12) y el SQL ya está aplicado. Texto original: faltaba aplicar `supabase/sql/2026-12-08-quitar-broker-connections.sql` (borra `broker_connections` y `has_broker_connection`), con aprobación escrita del dueño. No se pudo consultar producción desde el hilo de Proyectos (la conexión a Supabase está bloqueada ahí): las filas de la tabla **no se contaron**. La app no depende de ese SQL, así que el PR se puede mergear antes o después.
- **Siguiente paso.** Ricardo prueba Conexiones y el journal en el Preview y mergea.

## Plan de pirámide de testing, código limpio y auditoría de dependencias (8 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/piramide-clean-code-1796742844` desde la rama del PR #4, PR contra `desarrollo`)

- **[C] Objetivo.** Llevar a Omega el enfoque de robustez de Mi bella dama: pirámide de testing con plan por pasos, rendimiento medible y reglas de código limpio y patrones.
- **[C] Cambios.** `docs/PIRAMIDE_TESTING.md` (estado por capa y plan de 9 pasos); CLAUDE.md sección 16 «Código limpio y patrones de diseño»; regla 9 en REVIEW.md; `npm audit --omit=dev --audit-level=high` en CI; cobertura medida una vez y auditoría de dependencias en TESTING.md; `react-router` 7.18.2 → 7.18.7 y `source-map-js` por `npm audit fix` (solo `package-lock.json`).
- **[C] Pruebas (nube, Node 22.23.5).** `npm audit --omit=dev --audit-level=high` 0 avisos; `npm test` 23/23; `lint` 0 errores; `typecheck` y `build` correctos.
- **[P] No ejecutado.** Lighthouse y medición de consultas (pasos del plan); el CI en GitHub se ve en el PR.
- **[P] Riesgo.** Depende del PR #4 (usa su CI): mergear el #4 primero. Subida de parche de `react-router`: probar en el Preview la navegación entre pantallas.
- **Siguiente paso.** Paso 3 del plan: tests y estrategia por broker del lector de CSV.

## CI, lint, permisos compartidos, primeros tests y operaciones (7 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/ci-lint-tests-1796673490` desde `desarrollo` (`ce6a19b`), PR contra `desarrollo`)

- **[C] Objetivo.** Traer de Mi bella dama los puntos 1 a 5 que Ricardo aprobó: CI, typecheck + ESLint + Prettier, permisos compartidos de Claude, primeros tests y documento de operaciones. La copia de seguridad de Supabase (punto 6) quedó descartada.
- **[C] Cambios.** `.github/workflows/ci.yml` (Node 24: `npm ci`, typecheck, lint, test, build); `eslint.config.js`, `.prettierrc`, `.prettierignore` y scripts `typecheck`, `lint`, `test`, `format` en `package.json` (dependencias de desarrollo nuevas: eslint 10, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-react-refresh, globals, prettier; `engines.node >= 22.18`); `.claude/settings.json` (permisos compartidos: bloquea force-push, reset --hard, leer `.env*`, CLI de Supabase y Vercel, SQL por MCP; pregunta antes de push, merge, `npm install` y `npm run dev`); `trading-mind-coach/.claude/settings.local.json` sale de Git y queda en `.gitignore`; 4 archivos de tests en `src/lib/`; `docs/TESTING.md`, `docs/OPERACIONES.md`; CLAUDE.md, REVIEW.md y la skill `verify` actualizados.
- **[C] Pruebas (nube, Node 22.23.5 / npm 10.9.9).** `npm test` 23/23; `npm run lint` 0 errores, 11 avisos (código previo); `npm run typecheck` sin errores; `npm run build` correcto.
- **[P] No ejecutado.** El CI en GitHub: se verá en el PR. Prettier no se aplicó al código existente (51 archivos con otro formato) para no generar conflictos.
- **[P] Riesgo.** Al traer este cambio, Git borra la copia local de `trading-mind-coach/.claude/settings.local.json` del dueño: Claude volverá a pedirle permisos que ya había dado. Antes de hacer pull puede copiarlo a otro lado y devolverlo después (ya no se sube).
- **Siguiente paso.** CI en verde, Ricardo revisa y mergea a `desarrollo`.

## Separar Supabase y Vercel por proyecto en Claude Code (7 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-u61is6` desde `desarrollo` (`ce6a19b`), PR contra `desarrollo`)

- **[C] Objetivo.** Que Claude Code local consulte el Supabase de Omega sin mezclarlo con el de otros proyectos de la misma computadora ni cambiar configuración al pasar de uno a otro.
- **[C] Cambios.** `.mcp.json` nuevo con el servidor `supabase-omega` (`project_ref` de Omega, `read_only=true`, `features` limitadas, OAuth, sin secretos); `docs/CONEXIONES_MCP.md` con los pasos; `CLAUDE.md` sección 5 (subsección nueva), regla 1 de la sección 6 (permite consultas de solo lectura) y estructura. Pedido de Ricardo en el mismo hilo: `CLAUDE.md` sección 10, subsección «Merge hecho por Claude» (Claude puede mergear a `desarrollo` cuando se le pide, con comprobaciones previas).
- **[C] Fuentes revisadas.** Documentación de Supabase MCP (parámetros `project_ref`, `read_only`, `features`), de Claude Code (OAuth guardado por URL del servidor, toggle por proyecto de los conectores de claude.ai) y de Vercel MCP (URL única, sin modo solo lectura: por eso Vercel queda por CLI con token propio).
- **[P] No ejecutado.** `npm run build`: el cambio no toca la app. No se probó el inicio de sesión OAuth de `supabase-omega` (lo hace cada persona en su computadora).
- **Riesgos.** Si alguien inicia sesión con una cuenta de Supabase distinta, el servidor no verá el proyecto: `claude mcp logout supabase-omega` y volver a entrar.
- **[C] Verificado en la PC de Ricardo.** `supabase-omega` conectado y `list_tables` devolvió las 31 tablas de Omega, todas con RLS.
- **Siguiente paso.** Ricardo clona el repo (su carpeta local era un ZIP), aprueba `supabase-omega`, inicia sesión con la cuenta de Omega y desactiva los conectores de claude.ai en esa carpeta.

## Adoptar el flujo de trabajo de equipo (7 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-yu18w9` desde `main` (`85b8a6a`), PR contra `main`)

- **[C] Objetivo.** Trabajar Omega con la misma estructura que Ricardo usa en otro proyecto: rama `desarrollo` de integración, una rama por trabajo, PR en borrador, revisión con `REVIEW.md`, subagentes, skill `verify` y este archivo de estado.
- **[C] Cambios (solo documentación y configuración de Claude).** `CLAUDE.md` (secciones 10 y 11 reescritas para `desarrollo` → `main`; nuevas 13 verificación, 14 subagentes y modelos, 15 estado), `REVIEW.md`, `.claude/agents/` (explorador, implementador, revisor), `.claude/skills/verify/SKILL.md`, `docs/FLUJO_DE_RAMAS.md` y este archivo.
- **[C] Excepción.** Este PR va contra `main` y no contra `desarrollo` porque es el que crea la regla; `desarrollo` existía sin commits propios y 3 commits por detrás de `main`.
- **[P] No ejecutado.** `npm run build`: el cambio no toca la app.
- **[P] Pendiente.** Después del merge, poner `desarrollo` al día con `main` (no tiene commits propios, así que es un avance sin conflictos) y avisar al dueño del nuevo flujo.
- **Siguiente paso.** Ricardo revisa el PR, avisa al dueño y lo mergea.
