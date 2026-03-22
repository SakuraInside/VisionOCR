#!/usr/bin/env node
/**
 * Запуск OCR: Python Paddle (ocr_server.py). Порт 5555 — точка входа для API/Electron.
 * Если собран ocr-server/gateway/VisionOCRGateway: Python слушает 5556, C++ — 5555 (прокси).
 * C++ шлюз только при VISIONOCR_CPP_GATEWAY=1 (по умолчанию выкл — один Python на 5555).
 * CUDA: установите paddlepaddle-gpu (install-gpu-paddle.ps1). VISIONOCR_GPU=auto|1|0
 * Качество на GPU: VISIONOCR_CUDA_QUALITY=1 (больше det_limit_side_len) или VISIONOCR_DET_LIMIT_SIDE_LEN=1536
 * OneDNN: FLAGS_use_mkldnn=0 по умолчанию (Win/Linux CPU). Включить: VISIONOCR_ONEDNN=1
 * Без .venv: сначала py -3.10 / python3.10, затем запасные варианты.
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..');
const scriptPath = path.join(root, 'ocr-server', 'ocr_server.py');
const cwd = path.dirname(scriptPath);
const venvPython =
  process.platform === 'win32'
    ? path.join(root, 'ocr-server', '.venv', 'Scripts', 'python.exe')
    : path.join(root, 'ocr-server', '.venv', 'bin', 'python');

function findGatewayExe(ocrDir) {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(ocrDir, 'gateway', 'build', 'Release', 'VisionOCRGateway.exe'),
          path.join(ocrDir, 'gateway', 'build', 'Debug', 'VisionOCRGateway.exe'),
          path.join(ocrDir, 'gateway', 'build', 'VisionOCRGateway.exe'),
        ]
      : [path.join(ocrDir, 'gateway', 'build', 'VisionOCRGateway')];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const ocrDir = cwd;
const gatewayExe = findGatewayExe(ocrDir);
const useCppGateway = process.env.VISIONOCR_CPP_GATEWAY === '1' && Boolean(gatewayExe);

const onednnOff =
  process.env.VISIONOCR_ONEDNN !== '1' &&
  String(process.env.VISIONOCR_ONEDNN || '').toLowerCase() !== 'true';

const baseEnv = {
  ...process.env,
  PYTHONIOENCODING: 'utf-8',
  VISIONOCR_GPU: process.env.VISIONOCR_GPU || 'auto',
  ...(onednnOff ? { FLAGS_use_mkldnn: process.env.FLAGS_use_mkldnn || '0' } : {}),
};

const spawnOpts = {
  cwd,
  stdio: 'inherit',
  env: useCppGateway
    ? { ...baseEnv, OCR_SERVER_PORT: '5556' }
    : baseEnv,
};

let gatewayChild = null;

function killGateway() {
  if (gatewayChild && !gatewayChild.killed) {
    try {
      gatewayChild.kill();
    } catch (_) {}
    gatewayChild = null;
  }
}

function startGatewayDelayed() {
  if (!useCppGateway || !gatewayExe) return;
  setTimeout(() => {
    gatewayChild = spawn(gatewayExe, [], {
      cwd: ocrDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        OCR_LISTEN_PORT: '5555',
        PADDLE_BACKEND_HOST: '127.0.0.1',
        PADDLE_BACKEND_PORT: '5556',
      },
    });
    gatewayChild.on('error', (e) => {
      console.error('[OCR] C++ gateway failed:', e.message);
    });
  }, 800);
}

function spawnOcrPythonChain(fallbacks, index) {
  if (index >= fallbacks.length) {
    console.error('[OCR] Python 3.10 not found. Run: ocr-server\\install.bat (creates .venv with 3.10)');
    process.exit(1);
  }
  const [cmd, args] = fallbacks[index];
  const proc = spawn(cmd, args, spawnOpts);
  proc.once('spawn', () => {
    startGatewayDelayed();
  });
  proc.on('error', () => {
    spawnOcrPythonChain(fallbacks, index + 1);
  });
  proc.on('exit', () => {
    killGateway();
  });
  return proc;
}

if (useCppGateway) {
  console.log('[OCR] C++ gateway :5555 -> Paddle Python :5556 (VISIONOCR_CPP_GATEWAY=1)');
} else {
  console.log('[OCR] PaddleOCR Python on :5555 (шлюз: VISIONOCR_CPP_GATEWAY=1 + сборка gateway)');
}

if (fs.existsSync(venvPython)) {
  console.log('[OCR] Using venv:', venvPython);
  spawnOcrPythonChain([[venvPython, [scriptPath]]], 0);
} else {
  const fb =
    process.platform === 'win32'
      ? [
          ['py', ['-3.10', scriptPath]],
          ['py', ['-3', scriptPath]],
          ['python', [scriptPath]],
        ]
      : [
          ['python3.10', [scriptPath]],
          ['python3', [scriptPath]],
          ['python', [scriptPath]],
        ];
  console.warn('[OCR] No ocr-server/.venv — using system Python (prefer: ocr-server\\install.bat)');
  spawnOcrPythonChain(fb, 0);
}
