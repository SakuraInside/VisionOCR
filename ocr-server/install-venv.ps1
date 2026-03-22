# VisionOCR — полная переустановка OCR-сервера на Python 3.10 (удаление .venv, чистая установка).
# Запуск из корня репозитория или из этой папки:
#   powershell -ExecutionPolicy Bypass -File ocr-server\install-venv.ps1
# Опционально: -RestoreModels — удалить собранные .pth в ocr-custom/model и заново склеить из splits/

param(
    [switch]$RestoreModels,
    # После requirements: поставить paddlepaddle-gpu (none | cu118 | cu121). См. install-gpu-paddle.ps1
    [ValidateSet('none', 'cu118', 'cu121')]
    [string]$PaddleCuda = 'none'
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

function Get-Python310Executable {
    $launcher = Get-Command py -ErrorAction SilentlyContinue
    if ($launcher) {
        $out = & py -3.10 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $out) { return $out.Trim() }
    }
    $p = Get-Command python3.10 -ErrorAction SilentlyContinue
    if ($p) { return $p.Source }
    $p = Get-Command python -ErrorAction SilentlyContinue
    if ($p) {
        & python -c "import sys; assert sys.version_info[:2] == (3, 10), 'need 3.10'" 2>$null
        if ($LASTEXITCODE -eq 0) { return $p.Source }
    }
    return $null
}

Write-Host "=== OCR server: full reinstall (Python 3.10 venv) ===" -ForegroundColor Cyan
Write-Host "Directory: $scriptDir"

if (Test-Path .venv) {
    Write-Host "Removing .venv ..." -ForegroundColor Yellow
    Remove-Item -Recurse -Force .venv
}
Get-ChildItem -Path . -Recurse -Directory -Filter __pycache__ -ErrorAction SilentlyContinue |
    ForEach-Object { Remove-Item -Recurse -Force $_.FullName -ErrorAction SilentlyContinue }

$pyExe = Get-Python310Executable
if (-not $pyExe) {
    Write-Host @"
ERROR: Python 3.10 not found.

Install: https://www.python.org/downloads/release/python-31011/ (Windows: check "Add to PATH")
Then either:
  - Run: py -3.10 -m venv .venv   from this folder, or
  - Re-run this script (uses py -3.10 or python3.10 on PATH).
"@ -ForegroundColor Red
    exit 1
}

Write-Host "Using Python 3.10: $pyExe" -ForegroundColor DarkGray
Write-Host "Creating venv (.venv) ..." -ForegroundColor Cyan
& $pyExe -m venv .venv

$venvPy = Join-Path $scriptDir ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
    Write-Host "ERROR: venv not created at $venvPy" -ForegroundColor Red
    exit 1
}

Write-Host "Upgrading pip and installing requirements (no pip cache) ..." -ForegroundColor Cyan
& $venvPy -m pip install --upgrade pip
& $venvPy -m pip install --no-cache-dir --force-reinstall -r (Join-Path $scriptDir "requirements.txt")

# На Windows wheel paddlepaddle с PyPI часто недоступен — ставим CPU с официального зеркала Paddle.
if ($PaddleCuda -eq 'none' -and $env:OS -match 'Windows') {
    Write-Host "Installing paddlepaddle (CPU, Windows, paddlepaddle.org.cn) ..." -ForegroundColor Cyan
    & $venvPy -m pip install --no-cache-dir paddlepaddle -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
}

if ($PaddleCuda -ne 'none') {
    $gpuIndex = switch ($PaddleCuda) {
        'cu118' { 'https://www.paddlepaddle.org.cn/packages/stable/cu118/' }
        'cu121' { 'https://www.paddlepaddle.org.cn/packages/stable/cu121/' }
    }
    Write-Host "Installing paddlepaddle-gpu ($PaddleCuda) ..." -ForegroundColor Cyan
    & $venvPy -m pip uninstall -y paddlepaddle 2>$null
    & $venvPy -m pip uninstall -y paddlepaddle-gpu 2>$null
    & $venvPy -m pip install --no-cache-dir paddlepaddle-gpu -i $gpuIndex
}

Write-Host "Verifying imports ..." -ForegroundColor Cyan
& $venvPy -c "import paddle; import paddleocr; import flask; import cv2; import numpy; print('imports OK paddle', paddle.__version__, 'numpy', numpy.__version__)"

if ($RestoreModels) {
    $root = Split-Path -Parent $scriptDir
    $models = @(
        (Join-Path $root "ocr-custom\model\visionocr_custom.pth"),
        (Join-Path $root "ocr-custom\model\craft_mlt_25k.pth")
    )
    foreach ($m in $models) {
        if (Test-Path $m) {
            Write-Host "Removing $m for restore ..." -ForegroundColor Yellow
            Remove-Item -Force $m
        }
    }
    Set-Location $root
    Write-Host "Running npm run restore-models ..." -ForegroundColor Cyan
    npm run restore-models
    Set-Location $scriptDir
}

Write-Host "=== Done (Python 3.10 in .venv). Use: npm run start:ocr  или  .venv\Scripts\python.exe ocr_server.py ===" -ForegroundColor Green
Write-Host "GPU/CUDA: install-gpu-paddle.ps1  или  install-venv.ps1 -PaddleCuda cu118" -ForegroundColor DarkGray
