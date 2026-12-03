<#
.SYNOPSIS
  Actualiza Media Factory a la última versión de su rama, con copia de seguridad previa.
.DESCRIPTION
  Se niega a actualizar si hay cambios locales sin guardar. Hace copia de .env y un volcado de PostgreSQL en
  <DataRoot>\backups, aplica `git pull --ff-only`, reinstala dependencias, migra y ejecuta el diagnóstico.
  Para los workers/API antes de ejecutarlo y arráncalos después.
.PARAMETER NoBackup  Omite la copia de seguridad (no recomendado).
.PARAMETER DryRun    Muestra qué haría sin hacer nada.
#>
[CmdletBinding()]
param([switch]$NoBackup, [switch]$DryRun)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = [Console]::OutputEncoding } catch { }
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
function Say([string]$m, [string]$c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Step([string]$m) { Write-Host ''; Write-Host "== $m" -ForegroundColor Cyan }
# En -DryRun solo se muestra lo que se haría; nada se ejecuta ni se modifica.
function Do-It([string]$Desc, [scriptblock]$Action) {
  if ($DryRun) { Say "  [dry-run] $Desc" 'Yellow'; return }
  Say "  $Desc"
  $global:LASTEXITCODE = 0
  & $Action
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Falló: $Desc (código $LASTEXITCODE)" }
}
function Has([string]$cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Cms([string[]]$a) { & npm run --silent cms -- @a }

if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) { throw 'No hay .env: ejecuta primero scripts\install.ps1' }
Step '1/5 Estado del repositorio'
$dirty = (& git status --porcelain --untracked-files=no) | Where-Object { $_ }
if ($dirty) { Say '  Hay cambios locales sin guardar; no se actualiza para no perderlos:' 'Red'; $dirty | ForEach-Object { Say "    $_" }; exit 1 }
$before = (& git rev-parse --short HEAD)
Say "  Versión actual: $before en $(& git rev-parse --abbrev-ref HEAD)"

if (-not $NoBackup) {
  Step '2/5 Copia de seguridad'
  $line = Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_ -match '^DATA_ROOT=' } | Select-Object -First 1
  $data = if ($line) { ($line -replace '^DATA_ROOT=', '').Trim() } else { Join-Path $root 'data' }
  $dir = Join-Path $data ("backups\" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Do-It "crear $dir" { New-Item -ItemType Directory -Force -Path $dir | Out-Null; $global:LASTEXITCODE = 0 }
  Do-It 'copiar .env (contiene secretos: guarda la copia en un sitio privado)' { Copy-Item -LiteralPath (Join-Path $root '.env') -Destination (Join-Path $dir 'env.backup'); $global:LASTEXITCODE = 0 }
  Do-It 'volcado de PostgreSQL (pg_dump)' {
    $sql = Join-Path $dir 'media.sql'
    & docker compose exec -T postgres pg_dump -U media media | Out-File -FilePath $sql -Encoding utf8
  }
} else { Step '2/5 Copia de seguridad omitida (-NoBackup)' }

Step '3/5 Actualizar código'
Do-It 'git pull --ff-only' { & git pull --ff-only }
Do-It 'npm install' { & npm install }
Step '4/5 Migraciones'
Do-It 'cms migrate' { Cms @('migrate') }
Step '5/5 Diagnóstico'
if ($DryRun) { Say '  [dry-run] cms doctor' 'Yellow' } else { Cms @('doctor'); Say "Actualizado: $before -> $(& git rev-parse --short HEAD). Reinicia API y workers." 'Green' }
