#!/usr/bin/env node
/**
 * Windows: освободить TCP-порт (завершить LISTENING-процесс).
 * Использование: node scripts/free-port.cjs 3001 [5555 ...]
 */
const { execSync, spawnSync } = require('child_process');

const ports = process.argv.slice(2).map((p) => parseInt(p, 10)).filter((n) => !Number.isNaN(n));
if (ports.length === 0) {
  console.error('Usage: node scripts/free-port.cjs <port> [port2 ...]');
  process.exit(1);
}

if (process.platform !== 'win32') {
  console.warn('[free-port] Only Windows netstat/taskkill is implemented; skipping.');
  process.exit(0);
}

for (const port of ports) {
  try {
    const out = execSync(`netstat -ano`, { encoding: 'utf8' });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      if (!line.includes(`:${port}`) || !line.includes('LISTENING')) continue;
      const parts = line.trim().split(/\s+/).filter(Boolean);
      const pid = parts[parts.length - 1];
      if (/^\d+$/.test(pid)) pids.add(pid);
    }
    for (const pid of pids) {
      console.log(`[free-port] Stopping PID ${pid} on port ${port}...`);
      spawnSync('taskkill', ['/PID', pid, '/F'], { stdio: 'inherit' });
    }
    if (pids.size === 0) {
      console.log(`[free-port] Port ${port} is free.`);
    }
  } catch (e) {
    console.error(`[free-port] ${port}:`, e.message);
  }
}
