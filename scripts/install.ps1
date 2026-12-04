<#
.SYNOPSIS
  Instala Media Factory en este equipo (Windows). No modifica ningún n8n existente.
.DESCRIPTION
  1) Comprueba requisitos (Node 22+, Docker, FFmpeg, Python, Ollama).
  2) npm install, crea .env con secretos generados (si no existe), levanta PostgreSQL+Redis (solo 127.0.0.1) y migra.
  3) Instala Edge TTS y ejecuta el diagnóstico.
  No instala programas por su cuenta salvo que uses -InstallMissing (usa winget y te pregunta antes).
.PARAMETER DataRoot   Carpeta de datos (vídeos, audio...). Por defecto .\data
.PARAMETER Model      Modelo de Ollama a usar (se descarga con 'ollama pull' si falta).
.PARAMETER InstallMissing  Ofrece instalar con winget lo que falte (Node LTS, FFmpeg, Python).
.PARAMETER NoNative   No descarga el motor de render nativo (se usará HyperFrames).
.PARAMETER DryRun     Muestra qué haría sin hacer nada.
.EXAMPLE
  .\scripts\install.ps1 -DataRoot D:\MediaEngine\data -Model qwen2.5:14b
#>
[CmdletBinding()]
param([string]$DataRoot = '', [string]$Model = '', [switch]$InstallMissing, [switch]$NoNative, [switch]$DryRun)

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

# Motor de render nativo (Rust): descarga el binario publicado por CI y comprueba su SHA-256. No es obligatorio: sin él se usa HyperFrames.
function Install-NativeRenderer {
  $repo = 'xpl0siv/community-manager-spread'
  $name = 'cms-render-win-x64.exe'
  $dir = Join-Path $root 'native\bin'
  $dest = Join-Path $dir 'cms-render.exe'
  if ($DryRun) { Say "  [dry-run] descargar $name de github.com/$repo (release native-latest), comprobar SHA-256 y guardar en native\bin" 'Yellow'; return }
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $base = "https://github.com/$repo/releases/download/native-latest"
    $tmp = Join-Path ([IO.Path]::GetTempPath()) $name
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$name" -OutFile $tmp
    $shaLine = (Invoke-WebRequest -UseBasicParsing -Uri "$base/$name.sha256").Content
    # GitHub lo sirve como application/octet-stream: PowerShell devuelve bytes, no texto
    if ($shaLine -is [byte[]]) { $shaLine = [Text.Encoding]::UTF8.GetString($shaLine) }
    $want = ($shaLine -split '\s+')[0].Trim().ToLower()
    $got = (Get-FileHash -Algorithm SHA256 -LiteralPath $tmp).Hash.ToLower()
    if ($want -ne $got) { Remove-Item -LiteralPath $tmp -Force; throw "SHA-256 no coincide (esperado $want, obtenido $got)" }
    Move-Item -LiteralPath $tmp -Destination $dest -Force
    Say "  Motor nativo instalado: $dest" 'Green'
  } catch {
    Say "  No se pudo instalar el motor nativo ($($_.Exception.Message)). Se usará HyperFrames; puedes compilarlo con 'cargo build --release' en native\cms-render." 'Yellow'
  }
}

Step '1/5 Requisitos'
$missing = @()
$nodeOk = $false
if (Has 'node') { $v = (& node -p "process.versions.node.split('.')[0]"); $nodeOk = ([int]$v -ge 22); Say "  Node: $(& node -v)" }
if (-not $nodeOk) { $missing += @{ Name = 'Node.js 22+'; Winget = 'OpenJS.NodeJS.LTS' } }
if (-not (Has 'docker')) { $missing += @{ Name = 'Docker Desktop'; Winget = 'Docker.DockerDesktop' } }
if (-not ((Has 'ffmpeg') -and (Has 'ffprobe'))) { $missing += @{ Name = 'FFmpeg (ffmpeg y ffprobe en el PATH)'; Winget = 'Gyan.FFmpeg' } }
if (-not ((Has 'python') -or (Has 'py'))) { $missing += @{ Name = 'Python 3'; Winget = 'Python.Python.3.12' } }
if (-not (Has 'ollama')) { $missing += @{ Name = 'Ollama'; Winget = 'Ollama.Ollama' } }
if ($missing.Count -gt 0) {
  foreach ($m in $missing) { Say "  Falta: $($m.Name)" 'Yellow' }
  if ($InstallMissing -and (Has 'winget')) {
    foreach ($m in $missing) {
      $ans = if ($DryRun) { 's' } else { Read-Host "  ¿Instalar $($m.Name) con winget? (s/N)" }
      if ($ans -match '^[sSyY]') { Do-It "winget install $($m.Winget)" { & winget install --id $m.Winget -e --accept-source-agreements --accept-package-agreements } }
    }
    Say '  Cierra y abre PowerShell para que el PATH se actualice y vuelve a ejecutar este script.' 'Yellow'
    if (-not $DryRun) { exit 2 }
  } elseif (-not $DryRun) {
    Say '  Instálalo y vuelve a ejecutar (o usa -InstallMissing). Con winget: winget install --id <Id> -e' 'Red'
    foreach ($m in $missing) { Say "    winget install --id $($m.Winget) -e" }
    exit 1
  }
} else { Say '  Todo presente.' 'Green' }

Step '2/5 Dependencias y configuración'
Do-It 'npm install' { & npm install }
if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) {
  $args2 = @('init'); if ($DataRoot) { $args2 += @('--data-root', $DataRoot) }
  Do-It "cms $($args2 -join ' ') (crea .env con secretos generados)" { Cms $args2 }
} else { Say '  .env ya existe: no se modifica.' 'Green' }
if ($Model -and -not $DryRun) {
  $envFile = Join-Path $root '.env'
  $txt = Get-Content -LiteralPath $envFile -Raw
  $txt = [regex]::Replace($txt, '(?m)^OLLAMA_MODEL=.*$', { param($m) "OLLAMA_MODEL=$Model" })
  [IO.File]::WriteAllText($envFile, $txt, (New-Object Text.UTF8Encoding($false)))
  Say "  OLLAMA_MODEL=$Model" 'Green'
} elseif ($Model) { Say "  [dry-run] OLLAMA_MODEL=$Model en .env" 'Yellow' }

Step '3/5 PostgreSQL y Redis (Docker, solo 127.0.0.1)'
Do-It 'docker compose up -d' { & docker compose up -d }
if (-not $DryRun) {
  $ok = $false
  for ($i = 0; $i -lt 30 -and -not $ok; $i++) { & docker compose exec -T postgres pg_isready -U media *> $null; if ($LASTEXITCODE -eq 0) { $ok = $true } else { Start-Sleep -Seconds 2 } }
  if (-not $ok) { throw 'PostgreSQL no responde tras 60 s. Revisa: docker compose logs postgres' }
}
Do-It 'cms migrate' { Cms @('migrate') }

Step '4/5 Voz (Edge TTS), modelo y motor de render'
if (-not $NoNative) { Install-NativeRenderer }
Do-It 'cms setup:tts --yes' { Cms @('setup:tts', '--yes') }
if ($Model -and (Has 'ollama')) { Do-It "ollama pull $Model" { & ollama pull $Model } }

Step '5/5 Diagnóstico'
if ($DryRun) { Say '  [dry-run] cms doctor' 'Yellow' } else { Cms @('doctor') }
Say ''
Say 'Listo. Siguiente: .\scripts\dev.ps1 (API + workers + demo) o ver README.md.' 'Green'
