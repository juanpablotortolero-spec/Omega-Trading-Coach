# 0008. Sin copias de seguridad propias por ahora

- **Estado:** Aceptado
- **Fecha:** 12/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** lista de prácticas de `ESTADO_ACTUAL.md`; [RUNBOOK_INCIDENTES](../RUNBOOK_INCIDENTES.md)

## Contexto

Al acordar las prácticas profesionales pendientes, una era tener copias de seguridad con una restauración probada. El plan gratis de Supabase no guarda copias que se puedan restaurar. Omega todavía no está abierto al público.

## Decisión

Las copias de seguridad con restauración probada quedan fuera de la lista hasta abrir el proyecto al público (motivo confirmado por Ricardo el 17/12/2026).

## Alternativas descartadas

- No quedaron registradas.

## Consecuencias

- Si se borran o dañan datos, no hay de dónde restaurarlos: el runbook manda detener lo que los daña (rollback o desactivar la función) y reparar con una migración revisada.
- Por eso pesa más la regla de CLAUDE.md §6: Claude no escribe en Producción y nada se borra sin aprobación escrita.
- **Revisar esta decisión antes de abrir Omega al público:** las copias con restauración probada pasan a ser requisito de ese lanzamiento.
