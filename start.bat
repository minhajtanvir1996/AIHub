@echo off
setlocal
title AI Hub
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   AI Hub needs Node.js, and it is not on this computer yet.
  echo   The download page opens now. Install the LTS version, then run start.bat again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo.
  echo   This computer has an old Node.js. AI Hub needs version 22.13 or newer.
  echo   The download page opens now. Install the LTS version, then run start.bat again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)

if not exist "node_modules\playwright-core\package.json" (
  echo.
  echo   First start: getting two small packages. This needs the internet once.
  echo.
  call npm ci --omit=dev --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo   That did not work. Check the internet connection and run start.bat again.
    echo.
    pause
    exit /b 1
  )
)

node --disable-warning=ExperimentalWarning server\index.js --open
echo.
echo   AI Hub has stopped.
pause
