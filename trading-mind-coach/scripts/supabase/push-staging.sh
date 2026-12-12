#!/usr/bin/env bash
# Aplica las migraciones pendientes en Staging, y solo en Staging.
#
# Por qué un script: `.claude/settings.json` le prohíbe a Claude todo
# `supabase db push` (un push sin --remote va al proyecto enlazado, que puede
# ser producción) y le permite, con confirmación, solo este script, que tiene
# el ref de Staging escrito adentro y no acepta argumentos.
#
# Uso, desde trading-mind-coach/: bash scripts/supabase/push-staging.sh
set -euo pipefail

# Ref de Staging (omega-staging). Duplicado en docs/OPERACIONES.md §9.
STAGING_REF='hrvgmdsmymrpdizsnwan'

if [[ $# -gt 0 ]]; then
  echo "Este script no acepta argumentos: siempre aplica en Staging ($STAGING_REF)." >&2
  exit 1
fi
if [[ ! -f supabase/config.toml ]]; then
  echo 'Córrelo desde la carpeta trading-mind-coach/.' >&2
  exit 1
fi

supabase migration list "--remote=$STAGING_REF"
supabase db push "--remote=$STAGING_REF"
