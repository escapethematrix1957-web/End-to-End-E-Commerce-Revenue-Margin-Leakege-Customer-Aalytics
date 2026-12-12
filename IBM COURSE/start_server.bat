@echo off
setlocal
set "DIR=%~dp0"
set "AGY_PY=C:\Users\ELCOT\AppData\Local\antigravity\python\fe0e87e65fead2c2\python.exe"

if exist "%AGY_PY%" (
  "%AGY_PY%" "%DIR%serve.py"
  goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
  py "%DIR%serve.py"
  goto :end
)

python "%DIR%serve.py"

:end
pause
