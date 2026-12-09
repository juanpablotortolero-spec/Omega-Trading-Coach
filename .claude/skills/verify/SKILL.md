---
name: verify
description: Cómo verificar Omega Trading Coach (comprobaciones, revisión de código y revisión con contexto limpio) antes de pasar un PR a listo. Úsalo al terminar un cambio o cuando se pida «verifica».
---

# Verificar Omega Trading Coach

Sigue la sección 13 de [CLAUDE.md](../../../CLAUDE.md): es la fuente de verdad y no se repite aquí. Se verifica una vez, sobre el cambio terminado.

Criterio de cierre: `npm run typecheck`, `npm run lint` (0 errores; los avisos previos no cuentan), `npm test` y `npm run build` pasan desde `trading-mind-coach/`; la revisión del diff con [REVIEW.md](../../../REVIEW.md) está hecha y sus hallazgos corregidos o anotados en el PR; y, si el cambio toca SQL, RLS, Storage, Edge Functions, auth, Virtus/medallas o P&L, la revisión con contexto limpio (agente `revisor`) también.

Si algo falla, lee el error, corrige y vuelve a correr solo lo que falló.

Informa en español separando **ejecutado y resultado real** de **no ejecutado y por qué**. No simules un resultado: el PR es lo que el otro lee antes de mergear.
