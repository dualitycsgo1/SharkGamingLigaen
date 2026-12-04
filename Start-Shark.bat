@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Installer Node.js 22 eller nyere fra https://nodejs.org
  pause
  exit /b 1
)
call npm start
pause
