@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>&1
if %errorlevel%==0 (
    python "%~dp0scripts\servidor.py"
) else (
    py "%~dp0scripts\servidor.py"
)
if %errorlevel% neq 0 (
    echo.
    echo No se pudo iniciar el servidor local.
    pause
)
