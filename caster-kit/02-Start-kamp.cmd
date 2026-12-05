@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1" -Action Start
set "casterExit=%errorlevel%"
echo.
pause
exit /b %casterExit%
