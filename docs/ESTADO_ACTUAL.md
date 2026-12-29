# Omega Trading Coach — estado y continuidad

**Único estado vivo del proyecto** (ver [CLAUDE.md](../CLAUDE.md), sección 15). Primero el resumen vigente y después los bloques recientes, el más nuevo arriba.

**Mantenimiento:** al cerrar una tarea, agregar su bloque arriba, en el mismo PR, y corregir el resumen si cambió. Con más de unos ocho bloques, mover los más viejos, sin cambiarlos, a `historial/ESTADO_ACTUAL_HISTORIAL.md`.

**Clave:** **[C]** comprobado en la fecha del bloque · **[H]** histórico o contado, sin comprobar · **[P]** pendiente o no ejecutado.

## Resumen vigente (7 de diciembre de 2026)

- **Ramas.** `main` es Production (Vercel). `desarrollo` es la rama de integración: cada trabajo va en su propia rama desde `desarrollo` y vuelve por PR; `desarrollo` pasa a `main` por PR ([flujo](FLUJO_DE_RAMAS.md)).
- **Base de datos.** Pasando a dos proyectos de Supabase (Staging y Producción) con migraciones de la CLI en `trading-mind-coach/supabase/migrations/` ([OPERACIONES §1 y §9](OPERACIONES.md)). Staging (`hrvgmdsmymrpdizsnwan`) tiene el esquema de producción desde el 12/12/2026; los Previews lo usan cuando estén las variables de Vercel. Hasta el 11/12/2026 los cambios se escribían en `supabase/sql/` y se aplicaban a mano. **[P]** No hay registro aquí de qué scripts de `supabase/sql/` ya están aplicados: anotarlo en cada bloque desde ahora.
- **Verificación.** `typecheck`, `lint` (ESLint 10, 0 errores y 11 avisos previos), `npm test` (151 tests de `src/lib/` con `node --test`, 17 de propiedades) y `build`, también en CI de GitHub Actions en cada PR a `desarrollo` y `main` ([TESTING](TESTING.md)). Operaciones de producción en [OPERACIONES](OPERACIONES.md).
- **Pendientes conocidos.** Ninguno de operaciones: el despliegue de Edge Functions ya está en [OPERACIONES §4](OPERACIONES.md).
- **Pendientes.** Desde el 18/12/2026 la lista de lo que falta vive en los [issues de GitHub](https://github.com/juanpablotortolero-spec/Omega-Trading-Coach/issues) (etiquetas `bug`, `funcionalidad` y `mantenimiento`; reglas en CLAUDE.md §10, «Issues: la lista de pendientes»). Este archivo sigue siendo el estado: qué se hizo, qué se comprobó y qué se decidió.
- **Prácticas profesionales pendientes, en orden** (acordadas con Ricardo el 12/12/2026; los backups con restauración probada quedan fuera por ahora). Hecho: Staging y migraciones (PR #47), runbook de incidentes y Dependabot (PR #49), accesibilidad (PRs #50, #51 y #52), ADR ([`adr/`](adr/README.md)). Sigue:
  1. Prueba de carga medida (50 usuarios, p95 281 ms, 0 % fallos; falta repetirla con datos realistas); los SLO, después de Sentry (los mide Sentry). Feature flags: pospuestos hasta abrir Omega al público (decisión de Ricardo, 17/12/2026), cuando haya usuarios a quienes probarles algo; la opción preferida entonces es una tabla `feature_flags` en Supabase.
  2. Sentry y PostHog, con el monitoreo de disponibilidad (uptime) de Sentry. Al final de la lista por decisión de Ricardo (17/12/2026): eligió no montar UptimeRobot ni un cron de GitHub Actions y esperar a Sentry.



## Límite de comprobaciones, capturas marcadas y esfuerzo (29 de diciembre de 2026, Ricardo con Claude Code, hilo de Proyectos, rama `claude/project-thread-urmyqi` desde `desarrollo`, PR contra `desarrollo`)

- **[C] Decisión.** Ricardo aprobó (29/12) llevar a CLAUDE.md tres recomendaciones del artículo de Anthropic [«Getting the most out of Opus 5.6»](https://claude.dev/blog/getting-the-most-out-of-opus-5-6/).
- **[C] Cambios.** Solo documentación. CLAUDE.md §13: cuánto comprobar, con excepción para lo riesgoso. §9: cambios visuales del dueño con una captura marcada. §14: esfuerzo medio para empezar, bajo para lo que se revisa de un vistazo y alto para lo riesgoso (esto último ya estaba).
- **[P] No ejecutado.** Typecheck, lint y tests: el PR no toca la app, y el CI no corre en PRs que solo cambian documentación (`paths-ignore`).
- **[P] Pendiente.** El hook `Stop` vuelve a correr typecheck, lint y tests aunque Claude acabe de correrlos, porque solo recuerda sus propias corridas. No se cambió el hook.
- **Riesgo.** Si con menos comprobaciones se escapan errores, revisar la lista de excepciones de §13.
