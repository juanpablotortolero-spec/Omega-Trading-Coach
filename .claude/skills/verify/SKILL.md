---
name: verify
description: Cómo verificar Omega Trading Coach (build, revisión de código, revisor) antes de pasar un PR a listo. Úsalo al terminar un cambio o cuando se pida «verifica».
---

# Verificar Omega Trading Coach

**Fuente de verdad:** la sección 13 de [CLAUDE.md](../../../CLAUDE.md). Esta skill es solo el orden de ejecución; si algo difiere, manda CLAUDE.md y hay que avisar.

Informa siempre en español y separa: **ejecutado y resultado real**, **no ejecutado y por qué**. Nunca simules un resultado.

## 1. Preparar
Desde `trading-mind-coach/`: `node -v` (22.18 o más nuevo) y, si falta `node_modules`, `npm ci`.

## 2. Comprobaciones (las mismas del CI)
`npm run typecheck`, `npm run lint` (0 errores; hay 11 avisos previos), `npm test` y `npm run build`. Si algo falla, lee el error, corrige y vuelve a correr solo lo que falló; no lo reintentes sin cambiar nada.
Si cambiaste lógica en `src/lib/`, agrega o ajusta su `*.test.ts` ([docs/TESTING.md](../../../docs/TESTING.md)).

## 3. Revisión
`/code-review` sobre el diff del PR, con las reglas de [REVIEW.md](../../../REVIEW.md). Hallazgos corregidos o anotados en la sección «Revisión» del cuerpo del PR.
Subagente `revisor` (Opus) **obligatorio** si el cambio toca SQL, RLS, Storage, Edge Functions, auth, Virtus/medallas o P&L.

## 4. Ver la app (solo si el cambio es visual)
`npm run dev` usa la base de **producción**: solo con una cuenta de prueba y sin crear datos reales. Si no se puede, dejar la prueba para el Preview de Vercel y decirlo.

## Nunca
Ejecutar SQL, usar el MCP de Supabase para escribir, desplegar Edge Functions, publicar en Vercel, push a `desarrollo` o `main`.
