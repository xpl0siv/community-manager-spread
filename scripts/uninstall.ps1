<#
.SYNOPSIS
  Desinstala Media Factory de forma segura. Por defecto SOLO para y elimina los contenedores.
.DESCRIPTION
  Conserva los volúmenes de PostgreSQL/Redis, tus datos (vídeos, audio) y el .env.
  Cada borrado adicional es opt-in y exige escribir BORRAR. Nunca toca n8n, Ollama, Docker ni Node.
.PARAMETER RemoveVolumes  Borra también las bases de datos (volúmenes Docker media_pg y media_redis).
.PARAMETER RemoveData     Borra la carpeta de datos (DATA_ROOT): vídeos, audio, renders.
.PARAMETER RemoveEnv      Borra .env (se perderían las claves de cifrado: las credenciales guardadas serían irrecuperables).
.PARAMETER DryRun         Muestra qué haría sin hacer nada.
#>
[CmdletBinding()]
param([switch]$RemoveVolumes, [switch]$RemoveData, [switch]$RemoveEnv, [switch]$DryRun)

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

$envFile = Join-Path $root '.env'
$line = if (Test-Path -LiteralPath $envFile) { Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DATA_ROOT=' } | Select-Object -First 1 }
$data = if ($line) { ($line -replace '^DATA_ROOT=', '').Trim() } else { $null }

Step 'Esto es lo que se hará'
Say '  - docker compose down (contenedores de media-engine; los volúmenes se conservan)'
if ($RemoveVolumes) { Say '  - BORRAR volúmenes media_pg y media_redis (todas las bases de datos)' 'Yellow' }
if ($RemoveData) { Say "  - BORRAR carpeta de datos: $data" 'Yellow' }
if ($RemoveEnv) { Say '  - BORRAR .env (claves de cifrado incluidas)' 'Yellow' }
Say '  No se toca: n8n, Ollama, Docker Desktop, Node, el código del repositorio.'

if (($RemoveVolumes -or $RemoveData -or $RemoveEnv) -and -not $DryRun) {
  $c = Read-Host 'Escribe BORRAR (en mayúsculas) para confirmar el borrado de datos'
  if ($c -cne 'BORRAR') { Say 'Cancelado: no se ha borrado nada.' 'Red'; exit 1 }
}

if ($RemoveData) {
  # Salvaguardas: ruta absoluta, no raíz de unidad ni carpeta personal, y debe contener la estructura de Media Factory.
  if (-not $data -or -not [IO.Path]::IsPathRooted($data)) { throw 'DATA_ROOT no es una ruta absoluta; no se borra.' }
  $full = [IO.Path]::GetFullPath($data).TrimEnd('\', '/')
  if ($full.Length -le 3 -or $full -eq [Environment]::GetFolderPath('UserProfile') -or $full -eq $root -or $root.StartsWith($full + [IO.Path]::DirectorySeparatorChar) -or $root.StartsWith($full + '/')) { throw "Ruta demasiado amplia, no se borra: $full" }
  if (-not ((Test-Path -LiteralPath (Join-Path $full 'renders')) -or (Test-Path -LiteralPath (Join-Path $full 'incoming')))) { throw "No parece una carpeta de datos de Media Factory (falta renders\ o incoming\): $full" }
}
if (Has 'docker') {
  if ($RemoveVolumes) { Do-It 'docker compose down --volumes' { & docker compose down --volumes } }
  else { Do-It 'docker compose down' { & docker compose down } }
} else { Say '  Docker no está instalado: nada que parar.' }

if ($RemoveData) {
  Say "  Aviso: se borrarán también las copias de seguridad de update.ps1 en $full\backups" 'Yellow'
  Do-It "borrar $full" { Remove-Item -LiteralPath $full -Recurse -Force; $global:LASTEXITCODE = 0 }
}
if ($RemoveEnv -and (Test-Path -LiteralPath $envFile)) { Do-It 'borrar .env' { Remove-Item -LiteralPath $envFile -Force; $global:LASTEXITCODE = 0 } }
Say ''
Say 'Hecho. Para quitar también el código, borra la carpeta del repositorio.' 'Green'
