# Diagnóstico de solo lectura. No modifica nada.
$ErrorActionPreference = 'Continue'
function Check($name, [scriptblock]$test) {
  try { $r = & $test; if ($r) { Write-Host "[OK]   $name - $r" } else { Write-Host "[FAIL] $name" } }
  catch { Write-Host "[FAIL] $name - $($_.Exception.Message)" }
}
Check 'Windows'    { if ($IsWindows -or $env:OS -eq 'Windows_NT') { [Environment]::OSVersion.VersionString } }
Check 'Node >= 22' { $v = (node -v) -replace 'v',''; if ([int]($v.Split('.')[0]) -ge 22) { $v } }
Check 'Docker'     { docker version --format '{{.Server.Version}}' 2>$null }
Check 'FFmpeg'     { (ffmpeg -version 2>$null | Select-Object -First 1) }
Check 'FFprobe'    { (ffprobe -version 2>$null | Select-Object -First 1) }
Check 'Ollama'     { (Invoke-RestMethod http://127.0.0.1:11434/api/tags -TimeoutSec 3).models.Count.ToString() + ' modelos' }
Check 'HyperFrames' { npx.cmd hyperframes doctor 2>&1 | Select-Object -First 1 }
Check 'Edge TTS'   { (edge-tts --version 2>$null) }
Check 'Media Factory API' { (Invoke-RestMethod http://127.0.0.1:3100/health -TimeoutSec 3).status }
