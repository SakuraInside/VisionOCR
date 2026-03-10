@echo off
cd /d "%~dp0"
echo Starting OCR server on port 5555...
echo.
where python >nul 2>&1 && set PYCMD=python || (where py >nul 2>&1 && set PYCMD=py -3) || (
    echo ERROR: Python not found. Install Python 3.8+ from python.org
    pause
    exit /b 1
)
%PYCMD% ocr_server.py 2>&1
if errorlevel 1 (
    echo.
    echo If EasyOCR failed: run install.bat first, then: python test_ocr.py
)
echo.
echo Server stopped. Press any key to close.
pause > nul
