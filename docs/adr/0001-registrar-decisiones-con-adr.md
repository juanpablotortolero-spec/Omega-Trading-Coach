# 0001. Registrar las decisiones con ADR

- **Estado:** Aceptado
- **Fecha:** 17/12/2026
- **Decidió:** Ricardo (parte de las prácticas profesionales acordadas el 12/12/2026)
- **Dónde se aplica:** `docs/adr/`

## Contexto

Las decisiones de Omega estaban repartidas entre CLAUDE.md, los bloques de `ESTADO_ACTUAL.md`, los cuerpos de los PRs y las conversaciones. Dos personas trabajan en paralelo, cada una con su Claude, y cada sesión empieza sin el contexto de las anteriores: sin el motivo escrito, una decisión se puede deshacer sin querer o volver a discutir.

## Decisión

Cada decisión importante se escribe como ADR en `docs/adr/`, con la plantilla y el índice del README. Las decisiones ya tomadas antes de esta fecha se registran en 0002-0009 con lo que quedó escrito de ellas.

## Alternativas descartadas

- **Seguir solo con `ESTADO_ACTUAL.md`:** registra qué se hizo en cada PR, no por qué se eligió una opción, y los bloques viejos se mueven al historial.
- **Wiki o Notion:** queda fuera del repo, así que las sesiones de Claude no la leen al traer `desarrollo`.

## Consecuencias

Un paso más en los PRs que cambian una decisión. CLAUDE.md §15 dice cuándo escribir uno.
