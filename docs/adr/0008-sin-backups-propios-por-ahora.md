# 0008. Sin copias de seguridad propias por ahora

- **Estado:** Aceptado
- **Fecha:** 12/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** lista de prácticas de `ESTADO_ACTUAL.md`; [RUNBOOK_INCIDENTES](../RUNBOOK_INCIDENTES.md)

## Contexto

Al acordar las prácticas profesionales pendientes, una era tener copias de seguridad con una restauración probada. El plan gratis de Supabase no guarda copias que se puedan restaurar. El motivo detallado de dejarlas fuera no quedó escrito en el repo.

## Decisión

Las copias de seguridad con restauración probada quedan fuera de la lista por ahora.

## Alternativas descartadas

- No quedaron registradas.

## Consecuencias

- Si se borran o dañan datos, no hay de dónde restaurarlos: el runbook manda detener lo que los daña (rollback o desactivar la función) y reparar con una migración revisada.
- Por eso pesa más la regla de CLAUDE.md §6: Claude no escribe en Producción y nada se borra sin aprobación escrita.
- Revisar esta decisión antes de que Omega tenga usuarios que paguen o datos que no se puedan volver a cargar.
