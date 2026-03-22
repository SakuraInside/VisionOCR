# VisionOCR - установка EasyOCR и зависимостей
# Запуск: PowerShell -ExecutionPolicy Bypass -File install.ps1

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

Write-Host "Installing OCR dependencies..." -ForegroundColor Cyan
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Write-Host "Done." -ForegroundColor Green
