@echo off
cd /d "%~dp0"
echo Installing OCR dependencies...

set PY=python
where python >nul 2>&1 || set PY=py -3
%PY% -m pip install --upgrade pip
%PY% -m pip install -r requirements.txt

if errorlevel 1 (
    echo.
    echo Try: py -3 -m pip install -r requirements.txt
)
echo Done.
pause
