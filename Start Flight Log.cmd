@echo off
title Flight Log
cd /d "%~dp0"
where node >nul 2>nul || (
  echo Flight Log needs Node.js to serve the page. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
echo Opening http://localhost:5190 ...
start "" "http://localhost:5190/"
node tools\serve.mjs 5190
pause
