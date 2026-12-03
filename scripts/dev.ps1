<#
.SYNOPSIS
  Arranca Media Factory en 3 terminales: API, workers y el flujo de demostración.
.DESCRIPTION
  1) Comprueba .env y aplica migraciones (necesita PostgreSQL: docker compose up -d).
  2) Abre una terminal con la API y otra con los workers.
  3) Espera a que la API responda y abre una tercera terminal con scripts\demo.ps1.
  Para parar todo, cierra las terminales (Ctrl+C en cada una).
.PARAMETER NoDemo
  No abre la tercera terminal (solo API y workers).
.EXAMPLE
  .\scripts\dev.ps1
#>
[CmdletBinding()]
param([switch]$NoDemo)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = [Console]::OutputEncoding } catch { }
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

function Get-EnvValue([string]$Name, [string]$Default = '') {
  $line = Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_ -match "^$Name=" } | Select-Object -First 1
  if ($line) { $v = ($line -replace "^$Name=", '').Trim(); if ($v) { return $v } }
  return $Default
}

# Preferimos PowerShell 7 si está instalado; Windows PowerShell 5.1 siempre existe en Windows.
$pwsh = Get-Command pwsh -ErrorAction SilentlyContinue
if ($pwsh) { $shell = $pwsh.Source } else { $shell = (Get-Command powershell -ErrorAction Stop).Source }

function Start-Terminal([string]$Title, [string]$Command) {
  $inner = "`$Host.UI.RawUI.WindowTitle = '$Title'; Set-Location -LiteralPath '$root'; $Command"
  # -EncodedCommand evita problemas de comillas y de rutas con espacios.
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
  Start-Process -FilePath $shell -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded) | Out-Null
}

if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) {
  Write-Host 'No existe .env. Ejecuta primero: npm run cms -- init' -ForegroundColor Red
  exit 1
}

Write-Host '1/3 Aplicando migraciones (comprueba que PostgreSQL responde)...'
$tsxCli = Join-Path $root 'node_modules/tsx/dist/cli.mjs'
if (-not (Test-Path -LiteralPath $tsxCli)) { Write-Host 'Faltan las dependencias. Ejecuta: npm install' -ForegroundColor Red; exit 1 }
& node $tsxCli (Join-Path $root 'apps/cli/src/main.ts') @('migrate')
if ($LASTEXITCODE -ne 0) {
  Write-Host 'No se pudo conectar con la base de datos. ¿Está Docker Desktop en marcha? Prueba: docker compose up -d' -ForegroundColor Red
  exit 1
}

$port = Get-EnvValue 'API_PORT' '3100'
$health = "http://127.0.0.1:$port/health"
$apiUp = $false
try { Invoke-RestMethod -Uri $health -TimeoutSec 2 | Out-Null; $apiUp = $true } catch { }

if ($apiUp) {
  Write-Host "La API ya está en marcha en el puerto ${port}: no se abre otra." -ForegroundColor Yellow
} else {
  Write-Host '2/3 Abriendo terminal de la API...'
  Start-Terminal 'Media Factory - API' 'npm run start:api'
}
Write-Host 'Abriendo terminal de los workers...'
Start-Terminal 'Media Factory - Workers' 'npm run start:workers'

Write-Host "Esperando a la API en $health ..."
$deadline = (Get-Date).AddSeconds(90)
while (-not $apiUp -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 1
  try { Invoke-RestMethod -Uri $health -TimeoutSec 2 | Out-Null; $apiUp = $true } catch { }
}
if (-not $apiUp) {
  Write-Host 'La API no respondió en 90 s. Mira la terminal "Media Factory - API" para ver el error.' -ForegroundColor Red
  exit 1
}
Write-Host 'API lista.' -ForegroundColor Green

if ($NoDemo) { Write-Host 'Hecho (sin demo).'; exit 0 }
Write-Host '3/3 Abriendo terminal de la demo...'
Start-Terminal 'Media Factory - Demo' "& '$(Join-Path $PSScriptRoot 'demo.ps1')'"
Write-Host 'Listo. Sigue los pasos en la terminal "Media Factory - Demo".' -ForegroundColor Green
