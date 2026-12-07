# Omega Trading Coach — estado y continuidad

**Único estado vivo del proyecto** (ver [CLAUDE.md](../CLAUDE.md), sección 15). Primero el resumen vigente y después los bloques recientes, el más nuevo arriba.

**Mantenimiento:** al cerrar una tarea, agregar su bloque arriba, en el mismo PR, y corregir el resumen si cambió. Con más de unos ocho bloques, mover los más viejos, sin cambiarlos, a `historial/ESTADO_ACTUAL_HISTORIAL.md`.

**Clave:** **[C]** comprobado en la fecha del bloque · **[H]** histórico o contado, sin comprobar · **[P]** pendiente o no ejecutado.

## Resumen vigente (7 de diciembre de 2026)

- **Ramas.** `main` es Production (Vercel). `desarrollo` es la rama de integración: cada trabajo va en su propia rama desde `desarrollo` y vuelve por PR; `desarrollo` pasa a `main` por PR ([flujo](FLUJO_DE_RAMAS.md)).
- **Base de datos.** Un solo proyecto de Supabase (producción). Los cambios de esquema se escriben en `trading-mind-coach/supabase/sql/` y se aplican a mano. **[P]** No hay registro aquí de qué scripts de `supabase/sql/` ya están aplicados: anotarlo en cada bloque desde ahora.
- **Verificación.** Solo `npm run build`; no hay tests, ESLint ni CI.
- **Pendientes conocidos.** **[H]** `src/lib/database.types.ts` desactualizado (tablas de la IA ya borradas). **[H]** `trading-mind-coach/.claude/settings.local.json` está en Git aunque CLAUDE.md dice que no se sube.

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
