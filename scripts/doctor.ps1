# Diagnóstico completo (solo lectura). La lógica vive en la CLI para que sea idéntica en todos los sistemas.
Set-Location (Split-Path -Parent $PSScriptRoot)
npm run --silent cms -- doctor
exit $LASTEXITCODE
