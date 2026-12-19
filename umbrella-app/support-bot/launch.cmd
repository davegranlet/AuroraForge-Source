@echo off
rem AuroraForge support bot launcher.
rem Restarts the bot if it exits, and keeps logs in reports/ (gitignored).
setlocal
cd /d "%~dp0"
if not exist "reports" mkdir "reports"

:loop
rem Rotate a log that grew past 5 MB so it cannot fill the disk.
for %%A in ("reports\bot.log") do if %%~zA GTR 5242880 move /y "reports\bot.log" "reports\bot.log.1" >nul 2>&1
node src\bot.js --aurora-support-bot >> "reports\bot.log" 2>> "reports\bot.err.log"
set "EXITCODE=%ERRORLEVEL%"
>> "reports\bot.err.log" echo [%DATE% %TIME%] bot exited with code %EXITCODE%, restarting in 15s
timeout /t 15 /nobreak >nul
goto loop
