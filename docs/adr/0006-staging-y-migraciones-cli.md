# 0006. Staging y migraciones de la CLI de Supabase

- **Estado:** Aceptado
- **Fecha:** 12/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** PR 47; `supabase/migrations/`; CLAUDE.md §6; [OPERACIONES §1 y §9](../OPERACIONES.md)

## Contexto

Había un solo proyecto de Supabase (producción). Los cambios de esquema eran `.sql` en `supabase/sql/` que Ricardo aplicaba a mano, sin registro fiable de cuáles estaban aplicados. Los Previews de Vercel y `npm run dev` escribían en los datos reales.

## Decisión

Dos proyectos: Producción y Staging. Los cambios de esquema son migraciones de la CLI, que se aplican primero en Staging y después en Producción. Claude aplica en Staging solo con `scripts/supabase/push-staging.sh` y nunca escribe en Producción. El CI arma la base desde cero y la compara con la foto de producción.

## Alternativas descartadas

- **Seguir con SQL a mano en un solo proyecto:** cada prueba de un Preview tocaba datos de usuarios.

## Consecuencias

- Se prueba contra Staging sin riesgo, y el CI detecta diferencias de esquema (encontró permisos de `anon` de más en 13 funciones).
- Staging se comparte entre los PRs abiertos de los dos.
- `supabase/sql/` queda congelado como historial.
