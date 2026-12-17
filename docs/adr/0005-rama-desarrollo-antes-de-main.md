# 0005. Rama `desarrollo` entre las ramas de trabajo y `main`

- **Estado:** Aceptado
- **Fecha:** 7/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** [FLUJO_DE_RAMAS](../FLUJO_DE_RAMAS.md), CLAUDE.md §10 y §11

## Contexto

`main` es Production: Vercel la publica en cuanto avanza. El dueño y Ricardo trabajan en paralelo, cada uno con su Claude, y sus cambios se cruzan.

## Decisión

Cada trabajo va en su propia rama desde `desarrollo` y vuelve por PR (squash). `desarrollo` pasa a `main` por PR con merge commit cuando hay un conjunto listo.

## Alternativas descartadas

- **PRs directo a `main`:** cada merge llegaría a los usuarios sin probar los cambios de los dos juntos.

## Consecuencias

- Un Preview con URL fija de `desarrollo` para probar todo junto.
- Un paso más para publicar, y hay que traer `desarrollo` antes de cada tarea.
- Los arreglos urgentes van por `hotfix/` desde `main`.
