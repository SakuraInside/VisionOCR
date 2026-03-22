#!/usr/bin/env node
/**
 * Диагностика Paddle/CUDA в ocr-server/.venv
 */
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const py =
  process.platform === 'win32'
    ? path.join(root, 'ocr-server', '.venv', 'Scripts', 'python.exe')
    : path.join(root, 'ocr-server', '.venv', 'bin', 'python');

const script = path.join(root, 'ocr-server', 'diagnose_paddle.py');
if (!fs.existsSync(py)) {
  console.error('[diagnose] No venv python:', py);
  console.error('Run: ocr-server\\install.bat');
  process.exit(1);
}
const r = spawnSync(py, [script], { stdio: 'inherit', cwd: path.join(root, 'ocr-server') });
process.exit(r.status ?? 1);
