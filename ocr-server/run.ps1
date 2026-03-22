# Запуск OCR-сервера (видны все ошибки)
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

Write-Host "Starting OCR server on port 5555..." -ForegroundColor Cyan
$hasPy = Get-Command python -ErrorAction SilentlyContinue
if (-not $hasPy) { $hasPy = Get-Command py -ErrorAction SilentlyContinue }
if (-not $hasPy) {
    Write-Host "ERROR: Python not found." -ForegroundColor Red
    exit 1
}

python ocr_server.py
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nIf EasyOCR failed: run install.bat first, then: python test_ocr.py" -ForegroundColor Yellow
}
