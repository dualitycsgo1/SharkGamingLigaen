@echo off
setlocal
title Shark Liga - lokal LoL-statistik
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js mangler. Installer Node.js 22.9 eller nyere fra https://nodejs.org/
 echo Start derefter denne fil igen. Ingen npm install er noedvendig.
 pause
 exit /b 1
)
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22||(major===22&&minor>=9)?0:1)"
if errorlevel 1 (
 echo Node.js er for gammel. Installer Node.js 22.9 eller nyere fra https://nodejs.org/
 pause
 exit /b 1
)
node scripts\stats-server.mjs %*
set "statsExit=%errorlevel%"
if not "%statsExit%"=="0" pause
exit /b %statsExit%
