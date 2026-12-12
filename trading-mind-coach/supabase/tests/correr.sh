#!/usr/bin/env bash
# Corre los tests de RLS sobre un Postgres desechable (paso 8 de
# docs/PIRAMIDE_TESTING.md). Nunca contra producción: se niega si la base no
# se llama omega_test.
#
# Uso (desde trading-mind-coach/): PGHOST=... PGUSER=postgres bash supabase/tests/correr.sh
# Necesita psql y node. Variables PG* estándar de libpq; la base es PGDATABASE (por defecto omega_test).
set -euo pipefail

export PGDATABASE="${PGDATABASE:-omega_test}"
if [[ "$PGDATABASE" != "omega_test" ]]; then
  echo "Por seguridad, la base de los tests tiene que llamarse omega_test (es: $PGDATABASE)." >&2
  exit 1
fi

# Solo un servidor local o el del CI: variables PG* olvidadas en la terminal
# (por ejemplo de un Supabase) no deben recibir el drop/create de abajo.
host="${PGHOST:-}"
if [[ "$host" == *supabase.co* || "$host" == *supabase.com* ]]; then
  echo "Por seguridad, los tests nunca corren contra Supabase (PGHOST=$host)." >&2
  exit 1
fi
if [[ -n "$host" && "$host" != /* && "$host" != localhost && "$host" != 127.0.0.1 && "$host" != ::1 && "${OMEGA_TESTS_OTRO_HOST:-}" != 1 ]]; then
  echo "PGHOST=$host no es local. Si es un Postgres desechable, repite con OMEGA_TESTS_OTRO_HOST=1." >&2
  exit 1
fi
if [[ -n "${PGSERVICE:-}" ]]; then
  echo "Quita PGSERVICE: puede apuntar a otro servidor." >&2
  exit 1
fi

dir="$(cd "$(dirname "$0")" && pwd)"
psql_run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

echo "Creando la base desechable $PGDATABASE…"
psql_run -d postgres -c "drop database if exists omega_test" -c "create database omega_test"

echo "Cargando el entorno de Supabase y el esquema de la foto de producción…"
psql_run -f "$dir/00-entorno-supabase.sql"
node "$dir/generarEsquema.mjs" | psql_run
psql_run -f "$dir/01-ayudas.sql"

# Para probar un .sql de supabase/sql/ antes de aplicarlo en producción:
# OMEGA_TESTS_EXTRA="ruta1.sql ruta2.sql" (rutas desde donde se corre el script).
for extra in ${OMEGA_TESTS_EXTRA:-}; do
  echo "Aplicando $extra…"
  psql_run -f "$extra"
done

# La base se borra al terminar (pasen o no los tests), salvo OMEGA_TESTS_MANTENER=1.
limpiar() { [[ "${OMEGA_TESTS_MANTENER:-}" == 1 ]] || psql_run -d postgres -c "drop database if exists omega_test" || true; }
trap limpiar EXIT

failed=0
pending=0
for test_file in "$dir"/rls/*.sql; do
  name="$(basename "$test_file")"
  if output="$(psql_run -f "$test_file" 2>&1)"; then
    count="$(grep -c 'ok - ' <<<"$output" || true)"
    echo "✓ $name ($count comprobaciones)"
    if grep -q 'PENDIENTE - ' <<<"$output"; then
      pending=1
      grep -o 'PENDIENTE - .*' <<<"$output" | sed 's/^/    /'
    fi
  else
    failed=1
    echo "✖ $name"
    grep -E 'ok - |ERROR|FALLÓ' <<<"$output" | sed 's/^/    /'
  fi
done

if [[ $failed -ne 0 ]]; then
  echo "Hay tests de RLS que fallan." >&2
  exit 1
fi
echo "Todos los tests de RLS pasan."
if [[ $pending -ne 0 ]]; then
  echo "Hay hallazgos PENDIENTES (no hacen fallar el CI): ver docs/TESTING.md."
fi
