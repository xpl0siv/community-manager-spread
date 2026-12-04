<#
.SYNOPSIS
  Arranca Media Factory en UNA sola terminal: API + workers con logs legibles y un asistente de demostración.
.DESCRIPTION
  1) Comprueba .env y aplica migraciones (necesita PostgreSQL: docker compose up -d).
  2) Lanza `npm run cms -- dev`: API y workers como procesos hijos, sus logs formateados en esta misma ventana y
     el asistente (noticia de ejemplo → guion → aprobar → vídeo → abrir). Teclas: d demo, a panel, l pendientes, q salir.
  Ctrl+C o `q` paran todo.
.PARAMETER NoDemo   No ejecuta la demo al arrancar (solo API y workers).
.PARAMETER Verbose  Muestra también cada petición HTTP.
.EXAMPLE
  .\scripts\dev.ps1
#>
[CmdletBinding()]
param([switch]$NoDemo, [switch]$VerboseLogs)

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
if ($NoDemo) { $flags += '--no-demo' }
if ($VerboseLogs) { $flags += '--verbose' }
& node $tsxCli $main @flags
exit $LASTEXITCODE
