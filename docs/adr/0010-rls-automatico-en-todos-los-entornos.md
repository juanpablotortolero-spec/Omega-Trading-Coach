# 0010. RLS automático (`ensure_rls`) en producción, Staging y el CI

- **Estado:** Propuesto (Ricardo elige en el hilo antes de mergear)
- **Fecha:** 20/12/2026
- **Decidió:** Ricardo
- **Dónde se aplica:** `trading-mind-coach/supabase/migrations/20261220190000_rls_automatico.sql`, `supabase/tests/migracionesRls.mjs`, job «Migraciones desde cero» del CI

## Contexto

Al aplicar el PR #76 se vio que Staging (`omega-staging`) traía de Supabase la función `rls_auto_enable` y el trigger de evento `ensure_rls`, que activan RLS solo en cada tabla nueva de `public`. Producción no los tenía y las migraciones tampoco. Una migración que olvidara `enable row level security` se veía bien en Staging y dejaba la tabla abierta a la API en producción. Además, cada vez que se refrescaba la foto del esquema desde Staging había que quitar la función a mano.

## Decisión

Una migración crea `rls_auto_enable` y `ensure_rls` en todos los entornos (en Staging reemplaza la versión de Supabase por la del repo). La foto del esquema y la comparación del CI incluyen los triggers de evento propios, así que si falta en un entorno, se nota.

La red no reemplaza la regla: toda migración que crea una tabla en `public` sigue activando RLS y creando sus políticas de forma explícita, y el CI lo exige con `migracionesRls.mjs`.

## Alternativas descartadas

- **Quitarlo de Staging:** iguala los entornos con menos cambios, pero deja producción sin red si alguien crea una tabla a mano (SQL Editor) sin RLS.
- **Dejarlo como estaba:** los entornos se portan distinto, que es lo que Staging tiene que evitar.

## Consecuencias

- Una tabla nueva de `public` sin RLS queda cerrada (RLS sin políticas: nadie la lee ni escribe por la API) en vez de abierta. Si alguna vez una tabla de `public` tiene que quedar sin RLS, hay que desactivarlo a propósito en su migración (`disable row level security`) y agregar una excepción explícita a `migracionesRls.mjs`, que hoy no tiene ninguna y deja el CI en rojo.
- Falla cerrado: si el trigger no puede activar RLS en una tabla nueva (por ejemplo, porque `postgres` no es su dueño), la creación de esa tabla falla.
- El trigger corre como `postgres` (SECURITY DEFINER, como el de Supabase): solo hace `alter table … enable row level security`.
