# Monta el Supabase de Staging a partir de producción, una sola vez.
#
# Qué hace, en orden (se detiene en el primer error):
#   1. Saca el esquema de producción con `supabase db dump` (SOLO LEE; necesita Docker)
#      y lo guarda como la migración base.
#   2. Aplica todas las migraciones en Staging (`db push`).
#   3. Despliega la Edge Function economic-calendar en Staging.
#   4. Marca en producción las dos migraciones iniciales como "ya aplicadas"
#      (`migration repair`): escribe solo en la tabla de control
#      supabase_migrations.schema_migrations, no toca tablas ni datos. Así el
#      próximo `db push` a producción no intenta crear lo que ya existe.
#   5. Deja la carpeta enlazada a Staging, para que un `db push` olvidado nunca
#      caiga en producción.
#
# Por qué un script y no pasos sueltos: son comandos con refs de proyecto
# distintos; uno equivocado escribe en la base que no es. Aquí cada ref está
# escrito una vez y el script comprueba que Staging no sea producción.
#
# Uso, desde trading-mind-coach/ en PowerShell (con Docker Desktop abierto):
#   git fetch origin
#   git checkout claude/project-thread-echdgz
#   .\scripts\supabase\montar-staging.ps1 -StagingRef <ref-del-proyecto-staging>
#
# Si un paso falla, corrige y vuelve a correrlo: los pasos ya hechos se
# reconocen (el dump no se repite si el archivo existe; push y repair no
# repiten lo ya aplicado).

param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z]{20}$')]
  [string]$StagingRef
)

$ErrorActionPreference = 'Stop'

# Ref de producción (Personal Assistant Trader). Duplicado en docs/OPERACIONES.md.
$ProdRef = 'sesnlesjsosxfxuzcfng'
$BaseMigration = 'supabase/migrations/20261212000000_esquema_base.sql'
$InitialVersions = @('20261212000000', '20261212000001')

function Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Correr {
  # Corre un comando externo y corta el script si devuelve error.
  & $args[0] $args[1..($args.Length - 1)]
  if ($LASTEXITCODE -ne 0) { throw "Falló: $($args -join ' ')" }
}

if ($StagingRef -eq $ProdRef) { throw 'El ref de Staging es el de producción. Revisa el ref del proyecto nuevo.' }
if (-not (Test-Path 'supabase/config.toml')) { throw 'Corre el script desde la carpeta trading-mind-coach/.' }

Paso 'Comprobando Docker y la CLI de Supabase'
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker no responde: abre Docker Desktop y espera a que diga "running".' }
Correr supabase --version
# --remote=<ref> evita tener que cambiar el enlace de la carpeta entre proyectos.
$pushHelp = (supabase db push --help) -join "`n"
if ($pushHelp -notmatch '--remote') { throw 'Tu CLI de Supabase es vieja (no tiene --remote). Actualízala (scoop update supabase o npm i -g supabase) y vuelve a correr.' }

Paso '1/5  Esquema de producción -> migración base (solo lectura)'
if (Test-Path $BaseMigration) {
  Write-Host "Ya existe $BaseMigration; no se vuelve a sacar."
} else {
  try {
    Correr supabase db dump "--remote=$ProdRef" -f $BaseMigration
  } catch {
    # Un volcado a medias no debe quedar: la próxima corrida lo tomaría por bueno.
    Remove-Item -Force -ErrorAction SilentlyContinue $BaseMigration
    throw
  }
  $header = "-- Migración base: esquema de producción (public) sacado con ``supabase db dump```n-- el $(Get-Date -Format 'yyyy-MM-dd'). En producción se marcó como aplicada con ``migration repair``;`n-- en una base nueva (Staging, CI) crea todo desde cero. No editar: los cambios`n-- van en migraciones nuevas.`n`n"
  $content = Get-Content -Raw $BaseMigration
  Set-Content -Path $BaseMigration -Value ($header + $content) -NoNewline -Encoding utf8
}

Paso '2/5  Aplicando las migraciones en Staging'
Correr supabase db push "--remote=$StagingRef"

Paso '3/5  Desplegando la Edge Function economic-calendar en Staging'
Correr supabase functions deploy economic-calendar "--remote=$StagingRef"

Paso '4/5  Marcando las migraciones iniciales como aplicadas en producción (solo la tabla de control)'
Correr supabase migration repair @InitialVersions --status applied "--remote=$ProdRef"

Paso '5/5  Enlazando esta carpeta a Staging'
Correr supabase link $StagingRef

Write-Host "`nListo. Staging tiene el esquema de producción y la carpeta queda enlazada a Staging." -ForegroundColor Green
Write-Host 'Avísale a Claude en el hilo: lee la migración base desde tu carpeta y la sube al PR.'
