<#
.SYNOPSIS
  Arranca Media Factory en UNA sola terminal: API + workers con logs legibles y un asistente de demostración.
.DESCRIPTION
  1) Comprueba .env y aplica migraciones (necesita PostgreSQL: docker compose up -d).
  2) Lanza `npm run cms -- dev`: API y workers como procesos hijos, sus logs formateados en esta misma ventana y
     un asistente (noticia real o demo → guion → aprobar → vídeo → abrir). Letras: n noticia real, d demo, a panel, l pendientes, q salir.
  Ctrl+C o `q` paran todo.
.PARAMETER Demo     Ejecuta la demo (noticia de ejemplo) nada más arrancar. Sin él, un menú te deja elegir: n = noticia real (URL o tema), d = demo.
.PARAMETER Verbose  Muestra también cada petición HTTP.
.EXAMPLE
  .\scripts\dev.ps1
#>
[CmdletBinding()]
param([switch]$Demo, [switch]$VerboseLogs)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = [Console]::OutputEncoding } catch { }
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) {
  Write-Host 'No existe .env. Ejecuta primero: npm run cms -- init' -ForegroundColor Red
  exit 1
}
$tsxCli = Join-Path $root 'node_modules/tsx/dist/cli.mjs'
if (-not (Test-Path -LiteralPath $tsxCli)) { Write-Host 'Faltan las dependencias. Ejecuta: npm install' -ForegroundColor Red; exit 1 }
$main = Join-Path $root 'apps/cli/src/main.ts'

Write-Host 'Aplicando migraciones...'
& node $tsxCli $main migrate
if ($LASTEXITCODE -ne 0) {
  Write-Host 'No se pudo conectar con la base de datos. ¿Está Docker Desktop en marcha? Prueba: docker compose up -d' -ForegroundColor Red
  exit 1
}

$flags = @('dev')
if ($Demo) { $flags += '--demo' }
if ($VerboseLogs) { $flags += '--verbose' }
& node $tsxCli $main @flags
exit $LASTEXITCODE
