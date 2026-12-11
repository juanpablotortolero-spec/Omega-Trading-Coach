-- 2026-12-11 — Quitar la columna profiles.perfil_psicologico_actual
-- (auditoría, resto de la IA; sigue a B6).
--
-- Qué hace: borra la columna, que la IA usaba para guardar un "perfil
-- psicológico" del trader. La app no la lee ni la escribe desde que se quitó
-- la IA (sept. 2026), y ninguna función, política RLS ni trigger la usa.
--
-- Datos: consultado en solo lectura el 11/12/2026, los 5 perfiles tienen el
-- texto por defecto ("Iniciando registro de patrones psicológicos...") y
-- ninguno tiene otro valor: la columna nunca guardó datos reales. Por eso no
-- aplica CLAUDE.md §6.7. Para asegurarlo, el script falla sin borrar nada si
-- algún perfil tiene un valor distinto del default.
--
-- Antes (solo lectura), debe dar 0:
--   select count(*) from public.profiles
--   where perfil_psicologico_actual is distinct from
--     'Iniciando registro de patrones psicológicos. Sin datos históricos suficientes todavía.';
--
-- Volver atrás, exacto (todas las filas tenían el default):
--   alter table public.profiles add column perfil_psicologico_actual text
--     default 'Iniciando registro de patrones psicológicos. Sin datos históricos suficientes todavía.';
--
-- Seguro de repetir: si la columna ya no existe, no hace nada.
-- Después: regenerar database.types.ts (docs/OPERACIONES.md §8).

begin;

set local lock_timeout = '5s';

do $$
declare
  v_distintos bigint;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'perfil_psicologico_actual'
  ) then
    -- Bloquea la tabla antes de contar: así nadie escribe un valor entre la
    -- comprobación y el borrado (y lock_timeout cubre todo el bloque).
    lock table public.profiles in access exclusive mode;
    execute $q$
      select count(*) from public.profiles
      where perfil_psicologico_actual is distinct from
        'Iniciando registro de patrones psicológicos. Sin datos históricos suficientes todavía.'
    $q$ into v_distintos;
    if v_distintos > 0 then
      raise exception '% perfiles tienen un valor propio en perfil_psicologico_actual: no se borra', v_distintos;
    end if;
    alter table public.profiles drop column perfil_psicologico_actual;
  end if;
end;
$$;

commit;
