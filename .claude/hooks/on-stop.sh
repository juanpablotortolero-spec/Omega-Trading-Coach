#!/usr/bin/env bash
# Hook Stop de Claude Code: corre trading-mind-coach/scripts/check.sh cuando
# Claude cree que terminó su turno.
#
# Por qué: CLAUDE.md §13 pide typecheck, lint y tests antes de dar algo por
# terminado, pero una instrucción escrita se puede olvidar (por ejemplo,
# después de que Claude compacta el contexto). Un hook lo hace obligatorio.
#
# Códigos de salida que entiende Claude Code:
#   0 = Claude puede terminar.
#   2 = falló una comprobación: Claude lee lo que sale por stderr y sigue
#       arreglando. (Un 1 no sirve: Claude Code lo toma como error del hook y
#       termina igual.)
#
# Para no frenar cada respuesta:
# - Solo corre si cambió algo en trading-mind-coach/ desde la última vez que
#   pasó (se compara el commit actual más los cambios sin commit).
# - Después de 3 fallos seguidos con el mismo código deja terminar a Claude,
#   para no dejar la sesión atrapada en un bucle, y no vuelve a correr hasta
#   que el código cambie. Claude ya vio el error en los 3 intentos y debe
#   contarlo en su respuesta.
set -uo pipefail

MAX_INTENTOS=3
APP_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}/trading-mind-coach"

# Sin la app o sin dependencias instaladas no hay nada que comprobar todavía.
if [[ ! -f "$APP_DIR/scripts/check.sh" || ! -d "$APP_DIR/node_modules" ]]; then
  exit 0
fi
cd "$APP_DIR" || exit 0

# Huella del código: commit actual + cambios sin commit (incluidos archivos
# nuevos) dentro de trading-mind-coach/.
huella=$(
  {
    git rev-parse HEAD 2>/dev/null
    git diff HEAD -- . 2>/dev/null
    git ls-files --others --exclude-standard -- . 2>/dev/null | while read -r f; do
      echo "$f"; cat "$f" 2>/dev/null
    done
  } | cksum | cut -d' ' -f1
)

# Estado fuera del repo para no ensuciar git status: uno por carpeta de proyecto.
estado_dir="${TMPDIR:-/tmp}/omega-check-$(echo "$APP_DIR" | cksum | cut -d' ' -f1)"
mkdir -p "$estado_dir"
ultima_ok="$estado_dir/ultima-huella-ok"
intentos="$estado_dir/intentos"
rendida="$estado_dir/huella-rendida"

# Ya pasó con este código, o ya falló 3 veces con este mismo código: no repetir.
for f in "$ultima_ok" "$rendida"; do
  if [[ -f "$f" && "$(cat "$f")" == "$huella" ]]; then
    exit 0
  fi
done

if salida=$(bash scripts/check.sh 2>&1); then
  echo "$huella" >"$ultima_ok"
  rm -f "$intentos"
  echo 'check.sh pasó (typecheck, lint y tests).'
  exit 0
fi

n=$(($(cat "$intentos" 2>/dev/null || echo 0) + 1))
echo "$n" >"$intentos"
if ((n >= MAX_INTENTOS)); then
  rm -f "$intentos"
  echo "$huella" >"$rendida"
  echo "check.sh sigue fallando después de $MAX_INTENTOS intentos; no se vuelve a correr hasta que cambie el código."
  exit 0
fi

{
  echo "check.sh falló (intento $n de $MAX_INTENTOS). Corrige esto antes de terminar:"
  echo "$salida" | tail -n 60
} >&2
exit 2
