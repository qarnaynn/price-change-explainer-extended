@echo off
cd /d "%~dp0"
set SETTINGS=%ProgramData%\SupplierPrice\settings.env
if not exist "%SETTINGS%" (
  echo Settings file not found: %SETTINGS%
  pause
  exit /b 1
)
start "" "http://localhost:3000"
"%~dp0node.exe" --env-file="%SETTINGS%" .output\server\index.mjs
pause
