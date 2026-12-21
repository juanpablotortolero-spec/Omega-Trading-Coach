#!/usr/bin/env bash
# Comprobaciones rápidas de la app: tipos, lint y tests de src/lib/.
#
# Por qué un script: lo corre el hook Stop de Claude Code
# (.claude/hooks/on-stop.sh) cada vez que Claude cree que terminó, para que
# estas comprobaciones no dependan de que Claude se acuerde (CLAUDE.md §13).
# Son los mismos pasos que el job «Typecheck, lint, tests y build» del CI
# (.github/workflows/ci.yml); si cambias uno, cambia el otro. El build, el
# tope de tamaño y los E2E quedan solo en el CI porque tardan más.
#
# Uso, desde trading-mind-coach/: bash scripts/check.sh
set -euo pipefail

if [[ ! -f package.json || ! -d src/lib ]]; then
  echo 'Córrelo desde la carpeta trading-mind-coach/.' >&2
  exit 1
fi

npm run -s typecheck
npm run -s lint
npm test --silent
