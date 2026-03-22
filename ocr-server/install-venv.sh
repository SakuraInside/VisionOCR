#!/usr/bin/env bash
# Создаёт .venv на Python 3.10 (Linux/macOS). Аналог install-venv.ps1.
set -euo pipefail
cd "$(dirname "$0")"

echo "=== OCR server: venv Python 3.10 ==="

resolve_py310() {
  if command -v python3.10 >/dev/null 2>&1; then
    command -v python3.10
    return 0
  fi
  if command -v python3 >/dev/null 2>&1; then
    ver="$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null || true)"
    if [[ "$ver" == "3.10" ]]; then
      command -v python3
      return 0
    fi
  fi
  return 1
}

PY="$(resolve_py310)" || {
  echo "ERROR: нужен Python 3.10 (например: sudo apt install python3.10 python3.10-venv)" >&2
  exit 1
}

echo "Using: $PY"
rm -rf .venv
find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true

"$PY" -m venv .venv
./.venv/bin/python -m pip install --upgrade pip
./.venv/bin/python -m pip install --no-cache-dir --force-reinstall -r requirements.txt

# Paddle CPU: зеркало для Linux x86_64; иначе колесо с PyPI (macOS и т.д.)
if [[ "$(uname -s)" == "Linux" ]]; then
  ./.venv/bin/python -m pip install --no-cache-dir paddlepaddle -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
else
  ./.venv/bin/python -m pip install --no-cache-dir paddlepaddle
fi

./.venv/bin/python -c "import paddle; import paddleocr; import flask; print('OK paddle', paddle.__version__)"
echo "=== Done. Запуск: npm run start:ocr (из корня репозитория) ==="
