@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1" -Action Controller
set "casterExit=%errorlevel%"
if not "%casterExit%"=="0" pause
exit /b %casterExit%
