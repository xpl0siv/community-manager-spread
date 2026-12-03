<#
.SYNOPSIS
  Flujo de demostración: inserta una noticia, espera su análisis, pide aprobación y espera el vídeo.
.PARAMETER Yes
  Aprueba sin preguntar.
.PARAMETER NoOpen
  No abre el vídeo al terminar.
.PARAMETER AnalysisTimeoutSeconds
  Tiempo máximo esperando el análisis de Ollama (la primera llamada carga el modelo).
.PARAMETER RenderTimeoutSeconds
  Tiempo máximo esperando el vídeo.
#>
[CmdletBinding()]
param(
  [switch]$Yes,
  [switch]$NoOpen,
  [int]$AnalysisTimeoutSeconds = 300,
  [int]$RenderTimeoutSeconds = 600
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = [Console]::OutputEncoding } catch { }
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

function Get-EnvValue([string]$Name, [string]$Default = '') {
  $line = Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_ -match "^$Name=" } | Select-Object -First 1
  if ($line) { $v = ($line -replace "^$Name=", '').Trim(); if ($v) { return $v } }
  return $Default
}
# Se invoca Node directamente (sin npm ni '--'): Windows PowerShell 5.1 pierde los argumentos tras '--' al usar @args.
$tsxCli = Join-Path $root 'node_modules/tsx/dist/cli.mjs'
$cmsMain = Join-Path $root 'apps/cli/src/main.ts'
if (-not (Test-Path -LiteralPath $tsxCli)) { throw 'Faltan las dependencias. Ejecuta: npm install' }
function Cms { param([string[]]$CmsArgs) & node $tsxCli $cmsMain $CmsArgs }

# 1) Insertar la noticia de ejemplo
Write-Host '== 1/4 Insertando noticia de ejemplo' -ForegroundColor Cyan
$out = (Cms @('demo:article') | Out-String)
if ($LASTEXITCODE -ne 0) { Write-Host $out; throw 'No se pudo insertar la noticia.' }
$m = [regex]::Match($out, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')
if (-not $m.Success) { Write-Host $out; throw 'No se pudo leer el id de la noticia.' }
$id = $m.Value
Write-Host "Id: $id"

# 2) Esperar el análisis (review:list)
Write-Host "== 2/4 Esperando el análisis de Ollama (máx. $AnalysisTimeoutSeconds s)" -ForegroundColor Cyan
$item = $null
$deadline = (Get-Date).AddSeconds($AnalysisTimeoutSeconds)
while (-not $item -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  $json = (Cms @('review:list') | Out-String).Trim()
  if ($LASTEXITCODE -eq 0 -and $json) {
    $items = @($json | ConvertFrom-Json)
    $item = $items | Where-Object { $_.id -eq $id } | Select-Object -First 1
  }
  Write-Host '.' -NoNewline
}
Write-Host ''
if (-not $item) {
  Write-Host 'No apareció para revisión. Mira la terminal de los workers: puede que Ollama haya fallado o que el análisis siga en curso.' -ForegroundColor Red
  Write-Host "Cuando termine, aprueba con: npm run cms -- review:approve $id"
  exit 1
}

$a = $item.analysis
Write-Host "Título : $($a.title)"
Write-Host "Guion  : $($a.script)"
if ($item.needs_human_review) {
  Write-Host 'La IA marcó esta noticia para revisión humana:' -ForegroundColor Yellow
  $a.reviewReasons | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
}

# 3) Aprobación humana
Write-Host '== 3/4 Aprobación' -ForegroundColor Cyan
$ok = $Yes.IsPresent
if (-not $ok) { $ok = ((Read-Host '¿Aprobar y generar el vídeo? [s/N]').Trim().ToLower() -in @('s', 'si', 'sí', 'y', 'yes')) }
if (-not $ok) {
  Write-Host "No aprobada. Puedes hacerlo luego: npm run cms -- review:approve $id  (o review:reject $id)"
  exit 0
}
Cms @('review:approve', $id)
if ($LASTEXITCODE -ne 0) { throw 'No se pudo registrar la aprobación.' }

# 4) Esperar el vídeo
$dataRoot = Get-EnvValue 'DATA_ROOT' (Join-Path $root 'data')
$video = Join-Path (Join-Path $dataRoot 'renders') "$id.mp4"
Write-Host "== 4/4 Generando voz y vídeo (máx. $RenderTimeoutSeconds s)" -ForegroundColor Cyan
$deadline = (Get-Date).AddSeconds($RenderTimeoutSeconds)
while (-not (Test-Path -LiteralPath $video) -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  Write-Host '.' -NoNewline
}
Write-Host ''
if (-not (Test-Path -LiteralPath $video)) {
  Write-Host 'El vídeo no apareció a tiempo. Revisa la terminal de los workers (voz, render o FFmpeg).' -ForegroundColor Red
  exit 1
}
Write-Host "Vídeo listo: $video" -ForegroundColor Green
if (-not $NoOpen) { Invoke-Item -LiteralPath $video }
