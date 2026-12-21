@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "__COMPAT_LAYER=HIGHDPIAWARE"
if exist "debug.gm" (
    "%SystemRoot%\System32\findstr.exe" /L /X /C:"# RCCars E2E Steam" "debug.gm" >nul
    if not errorlevel 1 (
        start "" ".\RCCars.exe" -dev -debug=5
        exit /b
    )
)
start "" ".\RCCars.exe"
