@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1" -Action Setup
set "casterExit=%errorlevel%"
echo.
pause
exit /b %casterExit%
