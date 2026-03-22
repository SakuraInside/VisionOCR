# Доставить paddlepaddle + зависимости в УЖЕ существующий .venv (Python 3.10, см. install.bat).
# Запуск: powershell -ExecutionPolicy Bypass -File ocr-server\install-paddle-cpu.ps1

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

$venvPy = Join-Path $scriptDir ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
    Write-Host "ERROR: no .venv. Run install.bat first." -ForegroundColor Red
    exit 1
}

Write-Host "Upgrading pip ..." -ForegroundColor Cyan
& $venvPy -m pip install --upgrade pip

Write-Host "Installing paddlepaddle (CPU, CN mirror) ..." -ForegroundColor Cyan
& $venvPy -m pip install --no-cache-dir paddlepaddle -i https://www.paddlepaddle.org.cn/packages/stable/cpu/

Write-Host "Installing requirements (paddleocr, etc.) ..." -ForegroundColor Cyan
& $venvPy -m pip install --no-cache-dir -r (Join-Path $scriptDir "requirements.txt")

Write-Host "Verify ..." -ForegroundColor Cyan
& $venvPy -c "import paddle; import paddleocr; print('OK paddle', paddle.__version__)"

Write-Host "=== Done. Restart OCR (npm run start:ocr or Electron). ===" -ForegroundColor Green
