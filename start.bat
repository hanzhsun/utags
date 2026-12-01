@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://127.0.0.1:%PORT%/"
set "WEBAPP=%~dp0packages\webapp"
set "PNPM="

echo ========================================
echo   Starting UTags cover frontend...
echo ========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node.js 20+ first.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm not found. Please install Node.js first.
    pause
    exit /b 1
)

if not exist "%WEBAPP%\package.json" (
    echo [ERROR] Missing packages\webapp. Is this the utags repo root?
    pause
    exit /b 1
)

call :resolve_pnpm
if errorlevel 1 (
    echo [ERROR] Could not install or find pnpm.
    pause
    exit /b 1
)

if not exist "%WEBAPP%\node_modules" (
    echo Installing webapp dependencies...
    call "%PNPM%" install --filter utags-app...
    if errorlevel 1 (
        echo [ERROR] Dependency install failed.
        pause
        exit /b 1
    )
    echo.
)

echo Checking %URL% ...
call :wait_for_server 1
if not errorlevel 1 (
    echo Dev server already running. Opening browser...
    start "" "%URL%"
    exit /b 0
)

echo Starting Vite on port %PORT%...
start "UTags cover frontend" cmd /k "cd /d ""%WEBAPP%"" && call ""%PNPM%"" dev --host 127.0.0.1 --port %PORT%"

echo Waiting for the webpage to start...
call :wait_for_server 90
if errorlevel 1 (
    echo.
    echo [WARNING] Webpage did not respond at port %PORT%.
    echo Check the "UTags cover frontend" window for errors.
    pause
    exit /b 1
)

echo Opening browser...
start "" "%URL%"
exit /b 0

:resolve_pnpm
where pnpm >nul 2>nul
if not errorlevel 1 (
    for /f "delims=" %%I in ('where pnpm') do (
        set "PNPM=%%I"
        exit /b 0
    )
)

set "LOCAL_PNPM=%TEMP%\pnpm-local\node_modules\.bin\pnpm.cmd"
if exist "%LOCAL_PNPM%" (
    set "PNPM=%LOCAL_PNPM%"
    exit /b 0
)

echo pnpm not found. Installing a local copy...
call npm install pnpm@10.6.2 --prefix "%TEMP%\pnpm-local"
if errorlevel 1 exit /b 1
if not exist "%LOCAL_PNPM%" exit /b 1
set "PNPM=%LOCAL_PNPM%"
exit /b 0

:wait_for_server
set "WAIT_TRIES=%~1"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$url='%URL%'; $tries=[int]'%WAIT_TRIES%'; for($i=0;$i -lt $tries;$i++){ try { $req=[System.Net.HttpWebRequest]::Create($url); $req.Method='GET'; $req.Timeout=3000; $req.ReadWriteTimeout=3000; $resp=$req.GetResponse(); $code=[int]$resp.StatusCode; $resp.Close(); if($code -ge 200 -and $code -lt 500){ exit 0 } } catch {}; Start-Sleep -Milliseconds 800 }; exit 1"
exit /b %ERRORLEVEL%
