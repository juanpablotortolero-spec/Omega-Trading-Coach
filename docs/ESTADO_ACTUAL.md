# Omega Trading Coach — estado y continuidad

**Único estado vivo del proyecto** (ver [CLAUDE.md](../CLAUDE.md), sección 15). Primero el resumen vigente y después los bloques recientes, el más nuevo arriba.

**Mantenimiento:** al cerrar una tarea, agregar su bloque arriba, en el mismo PR, y corregir el resumen si cambió. Con más de unos ocho bloques, mover los más viejos, sin cambiarlos, a `historial/ESTADO_ACTUAL_HISTORIAL.md`.

**Clave:** **[C]** comprobado en la fecha del bloque · **[H]** histórico o contado, sin comprobar · **[P]** pendiente o no ejecutado.

## Resumen vigente (7 de diciembre de 2026)

- **Ramas.** `main` es Production (Vercel). `desarrollo` es la rama de integración: cada trabajo va en su propia rama desde `desarrollo` y vuelve por PR; `desarrollo` pasa a `main` por PR ([flujo](FLUJO_DE_RAMAS.md)).
- **Base de datos.** Un solo proyecto de Supabase (producción). Los cambios de esquema se escriben en `trading-mind-coach/supabase/sql/` y se aplican a mano. **[P]** No hay registro aquí de qué scripts de `supabase/sql/` ya están aplicados: anotarlo en cada bloque desde ahora.
- **Verificación.** Solo `npm run build`; no hay tests, ESLint ni CI.
- **Pendientes conocidos.** **[H]** `src/lib/database.types.ts` desactualizado (tablas de la IA ya borradas). **[H]** `trading-mind-coach/.claude/settings.local.json` está en Git aunque CLAUDE.md dice que no se sube.

## Adoptar el flujo de trabajo de equipo (7 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-yu18w9` desde `main` (`85b8a6a`), PR contra `main`)

- **[C] Objetivo.** Trabajar Omega con la misma estructura que Ricardo usa en otro proyecto: rama `desarrollo` de integración, una rama por trabajo, PR en borrador, revisión con `REVIEW.md`, subagentes, skill `verify` y este archivo de estado.
- **[C] Cambios (solo documentación y configuración de Claude).** `CLAUDE.md` (secciones 10 y 11 reescritas para `desarrollo` → `main`; nuevas 13 verificación, 14 subagentes y modelos, 15 estado), `REVIEW.md`, `.claude/agents/` (explorador, implementador, revisor), `.claude/skills/verify/SKILL.md`, `docs/FLUJO_DE_RAMAS.md` y este archivo.
- **[C] Excepción.** Este PR va contra `main` y no contra `desarrollo` porque es el que crea la regla; `desarrollo` existía sin commits propios y 3 commits por detrás de `main`.
- **[P] No ejecutado.** `npm run build`: el cambio no toca la app.
- **[P] Pendiente.** Después del merge, poner `desarrollo` al día con `main` (no tiene commits propios, así que es un avance sin conflictos) y avisar al dueño del nuevo flujo.
- **Siguiente paso.** Ricardo revisa el PR, avisa al dueño y lo mergea.
