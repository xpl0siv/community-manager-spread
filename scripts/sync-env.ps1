<#
.SYNOPSIS
  Añade a tu .env y a tu docker.env las variables NUEVAS de .env.example / docker.env.example, sin tocar las que ya tienes.

.DESCRIPTION
  - Solo AÑADE al final las variables que faltan (con el comentario que llevan encima); nunca cambia ni borra una línea existente.
  - Hace una copia (.bak) antes de escribir. Con -WhatIf solo muestra lo que añadiría.
  - Los valores añadidos son los del ejemplo (por defecto seguros). Las claves secretas que ya tienes no se tocan.
  - Compatible con Windows PowerShell 5.1.

.EXAMPLE
  .\scripts\sync-env.ps1 -WhatIf     # ver qué añadiría
  .\scripts\sync-env.ps1             # añadir a .env y docker.env (los que existan)
  .\scripts\sync-env.ps1 -Only docker
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param([ValidateSet('all', 'env', 'docker')][string]$Only = 'all')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Sync-One([string]$real, [string]$example) {
  $realPath = Join-Path $root $real
  $examplePath = Join-Path $root $example
  if (-not (Test-Path -LiteralPath $examplePath)) { Write-Host "$example no existe: se omite." -ForegroundColor Yellow; return }
  if (-not (Test-Path -LiteralPath $realPath)) { Write-Host "$real no existe: se omite (créalo antes; ver docs/n8n.md)." -ForegroundColor Yellow; return }

  $have = @{}
  foreach ($l in (Get-Content -LiteralPath $realPath -Encoding UTF8)) {
    if ($l -match '^\s*#?\s*([A-Za-z_][A-Za-z0-9_]*)\s*=') { $have[$Matches[1]] = $true }
  }
  $add = New-Object System.Collections.Generic.List[string]
  $names = @()
  $comments = New-Object System.Collections.Generic.List[string]
  foreach ($l in (Get-Content -LiteralPath $examplePath -Encoding UTF8)) {
    if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=') {
      $k = $Matches[1]
      if (-not $have.ContainsKey($k)) {
        foreach ($c in $comments) { $add.Add($c) }
        $add.Add($l)
        $names += $k
        $have[$k] = $true
      }
      $comments.Clear()
    }
    elseif ($l -match '^\s*#') { $comments.Add($l) }
    else { $comments.Clear() }
  }

  if ($names.Count -eq 0) { Write-Host "${real}: ya tiene todas las variables de $example." -ForegroundColor Green; return }
  Write-Host "${real}: faltan $($names.Count) variables: $($names -join ', ')" -ForegroundColor Cyan
  if ($PSCmdlet.ShouldProcess($real, "añadir $($names.Count) variables (copia en $real.bak)")) {
    Copy-Item -LiteralPath $realPath -Destination "$realPath.bak" -Force
    $block = @('', "# --- añadido por scripts/sync-env.ps1 desde $example ($(Get-Date -Format 'yyyy-MM-dd')) ---") + $add
    Add-Content -LiteralPath $realPath -Value $block -Encoding UTF8
    Write-Host "  Añadidas. Copia anterior: $real.bak. Revisa el final de $real." -ForegroundColor Green
  }
}

if ($Only -in 'all', 'env') { Sync-One '.env' '.env.example' }
if ($Only -in 'all', 'docker') { Sync-One 'docker.env' 'docker.env.example' }
