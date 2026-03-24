#!/usr/bin/env node
/**
 * OCR launcher for ocr-server/ocr_server.py.
 * Prefers the system Python 3.10 on Windows when available because it may
 * already have GPU-enabled torch installed. Falls back to ocr-server/.venv.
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
const preferredSystemPython =
  process.platform === 'win32' ? 'C:\\Program Files\\Python310\\python.exe' : null;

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
  PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK: process.env.PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK || 'True',
  ...(onednnOff ? { FLAGS_use_mkldnn: process.env.FLAGS_use_mkldnn || '0' } : {}),
};

const spawnOpts = {
  cwd,
  stdio: 'inherit',
  env: useCppGateway ? { ...baseEnv, OCR_SERVER_PORT: '5556' } : baseEnv,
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
  console.log('[OCR] OCR Python on :5555');
}

const fallbacks =
  process.platform === 'win32'
    ? [
        ...(preferredSystemPython && fs.existsSync(preferredSystemPython)
          ? [[preferredSystemPython, [scriptPath]]]
          : []),
        ...(fs.existsSync(venvPython) ? [[venvPython, [scriptPath]]] : []),
        ['py', ['-3.10', scriptPath]],
        ['py', ['-3', scriptPath]],
        ['python', [scriptPath]],
      ]
    : [
        ...(fs.existsSync(venvPython) ? [[venvPython, [scriptPath]]] : []),
        ['python3.10', [scriptPath]],
        ['python3', [scriptPath]],
        ['python', [scriptPath]],
      ];

if (process.platform === 'win32' && preferredSystemPython && fs.existsSync(preferredSystemPython)) {
  console.log('[OCR] Preferring system Python 3.10 with GPU torch:', preferredSystemPython);
} else if (fs.existsSync(venvPython)) {
  console.log('[OCR] Preferred Python not found, using venv fallback:', venvPython);
} else {
  console.warn('[OCR] No preferred Python / .venv, trying system Python fallbacks');
}

spawnOcrPythonChain(fallbacks, 0);
