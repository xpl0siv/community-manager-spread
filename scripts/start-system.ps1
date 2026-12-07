<#
.SYNOPSIS
  Arranca todo el sistema con un solo doble clic, sin copiar claves a mano.

.DESCRIPTION
  1. Si Strata (el modelo en 127.0.0.1:18500) no está corriendo, lo lanza y espera a que acepte conexiones.
  2. Lee la clave de API actual del propio Strata (~\.strata\data\native-instances\*.json) y deja docker.env
     con esa clave: ya no hay que copiarla a mano cuando Strata la regenera.
  3. Levanta el stack de Docker (api, workers, postgres, redis, n8n, ollama). Con -Build además reconstruye la imagen.

.EXAMPLE
  .\scripts\start-system.ps1            # arranque rápido (imagen ya construida)
  .\scripts\start-system.ps1 -Build     # tras cambiar código: reconstruye y arranca
#>
[CmdletBinding()]
param([switch]$Build)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'docker.env'
$port = 18500

function Test-Port([int]$p) {
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $ok = $c.ConnectAsync('127.0.0.1', $p).Wait(700)
    $c.Close()
    return $ok
  } catch { return $false }
}

# 1) Strata (el modelo)
if (-not (Test-Port $port)) {
  $candidates = @()
  if ($env:STRATA_EXE) { $candidates += $env:STRATA_EXE }
  $exe = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if (-not $exe) {
    # último recurso: atajo del menú inicio
    $lnk = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs","$env:USERPROFILE\Desktop" -Recurse -Filter '*trata*.lnk' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($lnk) { $exe = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk.FullName).TargetPath }
  }
  if (-not $exe) { throw 'Strata no está corriendo y no encuentro strata-desktop.exe (define la variable de entorno STRATA_EXE con la ruta de strata-desktop.exe).' }
  Write-Host "Arrancando Strata ($exe)…" -ForegroundColor Cyan
  Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)
  $waited = 0
  while (-not (Test-Port $port) -and $waited -lt 180) { Start-Sleep -Seconds 2; $waited += 2 }
  if (-not (Test-Port $port)) { throw "Strata no acepta conexiones en el puerto $port tras ${waited}s." }
  Write-Host "Strata listo en 127.0.0.1:$port." -ForegroundColor Green
} else {
  Write-Host "Strata ya está corriendo en 127.0.0.1:$port." -ForegroundColor Green
}

# 2) Sincronizar la clave de Strata en docker.env (sin copiarla a mano)
$inst = Get-ChildItem "$env:USERPROFILE\.strata\data\native-instances" -Filter '*.json' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($inst) {
  $key = (Get-Content -LiteralPath $inst.FullName -Raw | ConvertFrom-Json).api_key
  if ($key) {
    $content = Get-Content -LiteralPath $envFile -Raw
    # sin BOM (Set-Content -Encoding UTF8 de PowerShell 5.1 lo añade y pegaría «\ufeff» al nombre de la primera variable) y sin
    # interpretar «$» de la clave como patrón de reemplazo
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    if ($content -match '(?m)^LLM_API_KEY=.*$') {
      $new = [regex]::Replace($content, '(?m)^LLM_API_KEY=.*$', { param($m) "LLM_API_KEY=$key" })
      if ($new -ne $content) {
        [System.IO.File]::WriteAllText($envFile, $new, $utf8)
        Write-Host 'docker.env: LLM_API_KEY actualizada con la clave actual de Strata.' -ForegroundColor Green
      } else {
        Write-Host 'docker.env: la clave ya estaba al día.' -ForegroundColor Green
      }
    } else {
      $sep = if ($content.EndsWith("`n")) { '' } else { "`r`n" }
      [System.IO.File]::WriteAllText($envFile, $content + $sep + "LLM_API_KEY=$key`r`n", $utf8)
      Write-Host 'docker.env: añadida LLM_API_KEY.' -ForegroundColor Green
    }
  }
} else {
  Write-Host 'Aviso: no encuentro la configuración de Strata; uso la clave que ya hubiera en docker.env.' -ForegroundColor Yellow
}

# 3) Docker
$env:COMPOSE_FILE = 'docker-compose.full.yml,docker-compose.gpu.yml'
Set-Location $root
if ($Build) {
  Write-Host 'Reconstruyendo la imagen y arrancando el stack…' -ForegroundColor Cyan
  docker compose --env-file docker.env up -d --build
} else {
  Write-Host 'Arrancando el stack…' -ForegroundColor Cyan
  docker compose --env-file docker.env up -d
}
if ($LASTEXITCODE -ne 0) { throw "docker compose falló (código $LASTEXITCODE)." }
Write-Host ''
Write-Host 'Listo. Panel: http://127.0.0.1:3100/admin  (API en :3100, modelo Strata en :18500)' -ForegroundColor Green