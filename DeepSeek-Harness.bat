@echo off
setlocal enabledelayedexpansion
rem ============================================================
rem  DeepSeek Harness - Desktop Launcher
rem  Double-click to open dsh in the default browser.
rem ============================================================

for %%I in ("%~dp0.") do set "DSH_DIR=%%~fI"
set "URL=http://127.0.0.1:3080"
set "NPM_BIN=%APPDATA%\npm"
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not defined DSH_HOME set "DSH_HOME=%DSH_DIR%\.dsh-home"

rem Ensure pnpm and node are reachable (new terminal may not have refreshed PATH)
set "PATH=%NPM_BIN%;%PATH%"

rem Keep the server's TEMP/TMP outside the workspace (Windows ACL sandbox
rem requirement), matching DeepSeek-Harness.pyw and scripts\restart-dsh.ps1.
if not defined DSH_TEMP set "DSH_TEMP=%~d0\Cache\dsh-temp"
set "TEMP=%DSH_TEMP%"
set "TMP=%DSH_TEMP%"
if not exist "%TEMP%" mkdir "%TEMP%"

rem --- 1. If the server is already running, skip straight to opening ---
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1
if "%errorlevel%"=="0" goto open

rem --- 2. Start dsh web in a minimized background window ---
start "DeepSeek Harness Server" /min /D "%DSH_DIR%" cmd /c "pnpm dsh web"

rem --- 3. Wait for the server to be ready (up to ~40s) ---
set /a tries=0
:wait
timeout /t 1 /nobreak >nul
set /a tries+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1
if "!errorlevel!"=="0" goto open
if !tries! lss 40 goto wait
echo [ERROR] dsh web did not start within 40 seconds.
pause
exit /b 1

rem --- 4. Open in the default browser (normal tab, not --app standalone) ---
:open
start "" %URL%
endlocal
exit /b 0
