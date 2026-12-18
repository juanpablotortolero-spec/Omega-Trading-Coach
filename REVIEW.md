# REVIEW.md — reglas solo para revisar cambios

Las leen la revisión de código (`/code-review`) y el subagente `revisor` antes de pasar un PR a "listo". Las reglas generales del proyecto están en [CLAUDE.md](CLAUDE.md) y no se repiten aquí.

**Cómo crece este archivo.** Una regla nueva entra solo si el mismo problema apareció en **dos o más** PRs o revisiones; al añadirla se anotan sus casos (número de PR). Las reglas de abajo son el punto de partida (diciembre de 2026): salen de los riesgos que ya fija CLAUDE.md, todavía sin casos registrados.

## Qué mirar siempre (por orden de gravedad)

1. **Cada usuario ve y escribe solo lo suyo.** Toda tabla nueva con datos de usuario tiene RLS activado y políticas con `user_id = auth.uid()` para `select`, `insert`, `update` y `delete` según lo que use el cliente. Una consulta nueva en `api.ts` no confía en filtros del navegador para separar usuarios. En Social y Ágoras, comprobar que un no miembro no lee mensajes ni archivos (`is_agora_member`).
2. **Migración segura.** Archivo nuevo en `trading-mind-coach/supabase/migrations/` (creado con `supabase migration new`), comentario inicial en español, se puede correr dos veces (`if not exists` / `if exists`), compatible con el código de `main`, no borra tablas ni columnas con datos y no edita una migración ya aplicada. Una función nueva lleva su `revoke ... from public, anon` si no es para todos: los privilegios por defecto de Supabase dan `execute` a `anon`. El PR dice "Toca la base de datos: sí" y en qué paso se aplica.
3. **Secretos.** Ninguna llave en el código; la `service_role` solo dentro de Edge Functions; nada de `.env*` en el diff.
4. **Datos históricos.** Cambios en puntos Virtus, rangos, medallas, misiones o cálculo de P&L (`virtus.ts`, `medals.ts`, `missionCatalog.ts`, `disciplineScore.ts`, `tradeMetrics.ts`, `apply_funding_account_pnl`) cambian lo que el usuario ya ganó: el PR lo explica y fue aprobado antes de programarlo.
5. **Tipos y foto al día.** Si el PR trae una migración que cambia tablas, columnas o funciones, `database.types.ts` y la foto `esquema-produccion.json` se regeneran después de aplicarla ([OPERACIONES §8](docs/OPERACIONES.md)). Sin `any` ni casts para esquivar los tipos del cliente salvo con un comentario del porqué.
6. **Sin IA de vuelta.** Nada de llamadas a la API de Anthropic ni a otra IA sin pedido expreso del dueño.
7. **Errores visibles.** Los errores de Supabase y de Edge Functions se muestran al usuario en español (`readFunctionErrorMessage`) y no se tragan en silencio.
8. **Lógica sin test o test escrito después.** Lógica nueva o corregida sin su test (`src/lib/*.test.ts`, `supabase/tests/rls/`, Deno o `e2e/` según la capa), o un test que no ejecuta el código real. Con TDD (CLAUDE.md §16) el test tiene que fallar sin el cambio: si hay duda, comprobarlo quitando el cambio y corriendo el test.
9. **Código limpio** (CLAUDE.md sección 16): lógica de cálculo dentro de un componente o de `api.ts` que debería estar en `src/lib/`, números mágicos, `catch` vacío sin explicación.
10. **Interfaz.** Textos en español; colores con las variables de `:root`; sin `<select>` genérico; estados de carga y vacíos.

## Qué no marcar

- Código heredado que el cambio no toca: anotarlo como pendiente, no como hallazgo del PR.
- Scripts `.sql` sueltos de `supabase/` ya aplicados (históricos): no se editan.
- Los 11 avisos previos de `npm run lint` (7/12/2026); el criterio es 0 errores. Se corrigen solo en archivos que el PR toca.
- Archivos viejos sin formato de Prettier: no se reformatean en un PR de otra cosa.

## Cómo informar

Cada hallazgo: `ruta:línea`, escenario concreto de fallo y gravedad (alta, media, baja). Sin hallazgos, decirlo. Español, sin relleno.
