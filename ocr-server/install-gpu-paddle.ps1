# Установка PaddlePaddle с поддержкой CUDA (GPU) в существующий .venv ocr-server.
# Нужны драйвер NVIDIA и CUDA Toolkit, совместимые с выбранной сборкой wheel.
# Справочник сборок: https://www.paddlepaddle.org.cn/install/quick
#
# Примеры:
#   powershell -ExecutionPolicy Bypass -File ocr-server\install-gpu-paddle.ps1 -Cuda cu118
#   powershell -ExecutionPolicy Bypass -File ocr-server\install-gpu-paddle.ps1 -Cuda cu121

param(
    [Parameter(Mandatory = $false)]
    [ValidateSet('cu118', 'cu121')]
    [string]$Cuda = 'cu118'
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

$venvPy = Join-Path $scriptDir ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
    Write-Host "ERROR: нет .venv. Сначала: install.bat или install-venv.ps1" -ForegroundColor Red
    exit 1
}

$index = switch ($Cuda) {
    'cu118' { 'https://www.paddlepaddle.org.cn/packages/stable/cu118/' }
    'cu121' { 'https://www.paddlepaddle.org.cn/packages/stable/cu121/' }
}

Write-Host "=== paddlepaddle-gpu ($Cuda) ===" -ForegroundColor Cyan
Write-Host "Index: $index"

& $venvPy -m pip uninstall -y paddlepaddle 2>$null
& $venvPy -m pip uninstall -y paddlepaddle-gpu 2>$null

& $venvPy -m pip install --upgrade pip
& $venvPy -m pip install --no-cache-dir paddlepaddle-gpu -i $index

Write-Host "Проверка CUDA в Paddle:" -ForegroundColor Cyan
& $venvPy -c @"
import paddle
c = paddle.device.is_compiled_with_cuda()
n = paddle.device.cuda.device_count() if c else 0
print('compiled_with_cuda=', c, 'device_count=', n)
"@

Write-Host "=== Готово ===" -ForegroundColor Green
Write-Host "Проверка: npm run diagnose:ocr   (compiled_with_cuda=true, device_count>=1)" -ForegroundColor Cyan
Write-Host "Запуск: VISIONOCR_GPU=auto или 1. В Electron/start-ocr уже передаётся auto." -ForegroundColor DarkGray
