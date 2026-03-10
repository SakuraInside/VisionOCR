#!/usr/bin/env node
/**
 * Cross-platform OCR server launcher.
 * Tries python, then py -3 (Windows).
 */
const path = require('path');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..');
const scriptPath = path.join(root, 'ocr-server', 'ocr_server.py');
const cwd = path.dirname(scriptPath);

const spawnOpts = {
  cwd,
  stdio: 'inherit',
  env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
};

function run(cmd, args) {
  const proc = spawn(cmd, args, spawnOpts);
  proc.on('error', (err) => {
    if (process.platform === 'win32' && cmd === 'python') {
      const p2 = spawn('py', ['-3', scriptPath], spawnOpts);
      p2.on('error', (e2) => {
        console.error('[OCR] Python not found. Install Python 3.8+ and run: cd ocr-server && pip install -r requirements.txt');
        process.exit(1);
      });
    } else {
      console.error('[OCR] Failed:', err.message);
      process.exit(1);
    }
  });
  return proc;
}

console.log('[OCR] Starting EasyOCR server on port 5555...');
run('python', [scriptPath]);
