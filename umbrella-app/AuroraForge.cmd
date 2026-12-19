@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing AuroraForge dependencies...
  call npm install
  if errorlevel 1 goto :failed
)

echo Starting AuroraForge NT100...
if /I "%~1"=="owner" set AURORA_OWNER_BUILD=1
call npm start
if errorlevel 1 goto :failed
goto :eof

:failed
echo.
echo AuroraForge did not start. Run "npm install" in this folder, then try again.
pause
