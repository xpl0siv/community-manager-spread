@echo off
chcp 65001 >nul
rem Arranca Strata (si falta), sincroniza la clave y levanta el stack de Docker. No pide claves.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-system.ps1"
echo.
pause