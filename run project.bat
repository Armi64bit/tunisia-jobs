@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
set "ENV_FILE=%ROOT%.env"
set "PYTHON=%ROOT%.venv-run\Scripts\python.exe"
set "SERVER_IP="
set "CURRENT_IP="
set "PORT_CONFLICT="

if not exist "%ENV_FILE%" (
    echo Missing .env. Follow the first-time setup in README.md.
    goto :fail
)
if not exist "%PYTHON%" (
    echo Missing .venv-run. Install the Python environment using the README steps.
    goto :fail
)
if not exist "%ROOT%frontend\node_modules\next\package.json" (
    echo Frontend dependencies are missing. Run npm install in frontend.
    goto :fail
)
if not exist "%ROOT%mobile\node_modules\expo\package.json" (
    echo Mobile dependencies are missing. Run npm install in mobile.
    goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
    echo Node.js and npm are required. Install Node.js, then reopen this file.
    goto :fail
)
where npx >nul 2>nul
if errorlevel 1 (
    echo npx is unavailable. Reinstall Node.js with npm included.
    goto :fail
)

for /f "usebackq tokens=1,* delims==" %%A in (`findstr /b /c:"BACKEND_HOST=" "%ENV_FILE%"`) do set "SERVER_IP=%%B"
if not defined SERVER_IP (
    echo BACKEND_HOST is missing from .env.
    goto :fail
)

set "TAILSCALE_EXE=%ProgramFiles%\Tailscale\tailscale.exe"
if not exist "%TAILSCALE_EXE%" (
    for /f "delims=" %%T in ('where tailscale 2^>nul') do if not defined TAILSCALE_FOUND set "TAILSCALE_FOUND=%%T"
    if defined TAILSCALE_FOUND set "TAILSCALE_EXE=%TAILSCALE_FOUND%"
)
if not exist "%TAILSCALE_EXE%" (
    echo Tailscale is not installed. Install it and sign in to your tailnet.
    goto :fail
)
for /f "delims=" %%I in ('"%TAILSCALE_EXE%" ip -4 2^>nul') do if not defined CURRENT_IP set "CURRENT_IP=%%I"
if not defined CURRENT_IP (
    echo Tailscale is not connected. Sign in, then run this file again.
    goto :fail
)
if not "%CURRENT_IP%"=="%SERVER_IP%" (
    echo Tailscale address changed.
    echo Update BACKEND_HOST in .env and both service URLs, then try again.
    goto :fail
)

findstr /c:"BACKEND_CORS_ORIGINS=http://%SERVER_IP%:3000" "%ENV_FILE%" >nul
if errorlevel 1 (
    echo BACKEND_CORS_ORIGINS in .env must include http://%SERVER_IP%:3000.
    goto :fail
)
findstr /c:"NEXT_PUBLIC_API_BASE_URL=http://%SERVER_IP%:8001" "%ROOT%frontend\.env.local" >nul 2>nul
if errorlevel 1 (
    echo Set NEXT_PUBLIC_API_BASE_URL=http://%SERVER_IP%:8001 in frontend\.env.local.
    goto :fail
)

"%PYTHON%" -c "import fastapi, uvicorn, sqlalchemy, pandas" >nul 2>nul
if errorlevel 1 (
    echo Python dependencies are incomplete. Run pip install -r requirements.txt in .venv-run.
    goto :fail
)

if /i "%~1"=="--check" (
    echo Setup checks passed. Tailscale address: %SERVER_IP%
    exit /b 0
)

for %%P in (8001 3000 8081) do (
    netstat -ano | findstr /R /C:":%%P .*LISTENING" >nul
    if not errorlevel 1 (
        echo Port %%P is already in use. Close the existing service before restarting.
        set "PORT_CONFLICT=1"
    )
)
if defined PORT_CONFLICT goto :fail

start "Tunisia Jobs API" /D "%ROOT%" cmd /k "set PYTHONDONTWRITEBYTECODE=1 && ""%PYTHON%"" backend\main.py"
start "Tunisia Jobs Dashboard" /D "%ROOT%frontend" cmd /k "npm run dev -- --hostname %SERVER_IP%"
start "Tunisia Jobs Mobile" /D "%ROOT%mobile" cmd /k "npx expo start --lan"

echo.
echo Project services started in separate windows.
echo Dashboard: http://%SERVER_IP%:3000
echo API health: http://%SERVER_IP%:8001/health
echo Expo Go: exp://%SERVER_IP%:8081
echo Keep Tailscale connected on the PC and phone.
timeout /t 8 /nobreak >nul
exit /b 0

:fail
echo.
pause
exit /b 1
