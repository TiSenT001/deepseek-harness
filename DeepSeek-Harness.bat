@echo off
setlocal enabledelayedexpansion
rem ============================================================
rem  DeepSeek Harness - Desktop Launcher
rem  Double-click to open dsh in a standalone window (Edge app mode).
rem ============================================================

set "DSH_DIR=G:\Software\deepseek-harness"
set "URL=http://127.0.0.1:3080"
set "NPM_BIN=%APPDATA%\npm"
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

rem Ensure pnpm and node are reachable (new terminal may not have refreshed PATH)
set "PATH=%NPM_BIN%;G:\Software\Node;%PATH%"

rem Keep the server's TEMP/TMP outside the workspace (Windows ACL sandbox
rem requirement), matching DeepSeek-Harness.pyw and scripts\restart-dsh.ps1.
set "TEMP=G:\Cache\dsh-temp"
set "TMP=G:\Cache\dsh-temp"
if not exist "%TEMP%" mkdir "%TEMP%"

rem --- 1. If the server is already running, skip straight to opening ---
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1
if "%errorlevel%"=="0" goto open

rem --- 2. Start dsh web in a minimized background window ---
start "DeepSeek Harness Server" /min cmd /c "cd /d %DSH_DIR% && pnpm dsh web"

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
