# 0002. Omega Coach con reglas y plantillas, sin IA

- **Estado:** Aceptado
- **Fecha:** septiembre de 2026 (restos borrados de la base el 11/12/2026)
- **Decidió:** el dueño
- **Dónde se aplica:** `src/lib/omegaCoachTemplates.ts`, `src/lib/disciplineScore.ts`, CLAUDE.md §1

## Contexto

Omega Coach (briefings, misiones y recaps semanal y mensual) se generaba con llamadas a la API de Anthropic, con tablas y funciones de búsqueda por similitud (`trade_embeddings`, `user_rule_chunks`, `match_*`). El costo de la API era demasiado alto para mantener la funcionalidad (motivo confirmado por Ricardo el 17/12/2026).

## Decisión

Todo el contenido del Coach se genera con reglas y plantillas fijas. No se vuelven a agregar llamadas a la API de Anthropic ni a otra IA sin que el dueño lo pida.

## Alternativas descartadas

- No quedaron registradas.

## Consecuencias

- Revisar si el costo de los modelos baja lo suficiente o si Omega cobra a sus usuarios: volver a usar IA es decisión del dueño.

- Se elimina la factura de la API, que era el motivo. Sin dependencia de un servicio externo para el Coach; el mismo dato da siempre el mismo texto, y se prueba con `node --test`.
- Los textos son menos variados.
- Restos que siguen: la tabla `ai_missions` conserva el nombre (la usan las misiones por reglas) y queda la extensión `vector`. Las tablas y funciones de la IA se borraron con `supabase/sql/2026-12-10-borrar-restos-ia.sql` y la columna `perfil_psicologico_actual` el 11/12/2026.
- Por lo mismo, `/eval-builder` y las evaluaciones de prompts no aplican hoy (17/12/2026).
