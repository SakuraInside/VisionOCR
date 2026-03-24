// Express/parseurl в цепочке require(server) всё ещё тянет legacy url.parse() — Node DEP0169 из зависимостей, не из нашего кода.
process.on('warning', (w) => {
  if (w.name !== 'DeprecationWarning') return;
  const m = String(w.message || '');
  if (m.includes('url.parse') || m.includes('DEP0169')) return;
  console.warn(w);
});

const { app, BrowserWindow, session, ipcMain, dialog } = require('electron');

// По умолчанию НЕ отключаем: на части систем это ломает весь GPU/WebGL/UI в Electron.
// Только при проблемах с камерой: set VISIONOCR_ELECTRON_MF_FIX=1
if (process.platform === 'win32' && process.env.VISIONOCR_ELECTRON_MF_FIX === '1') {
  app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3DVideoCapture');
}
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow;
let ocrProcess = null;
let ocrGatewayProcess = null;
let ocrGatewayTimer = null;
let apiServer = null;
let apiModule = null;

// Logs: buffer + file writer
const logsBuffer = [];
const MAX_BUFFER = 2000;
function getLogsDir() {
  return app.isPackaged
    ? path.join(path.dirname(app.getAppPath()), 'logs')
    : path.join(__dirname, '..', 'logs');
}

function ensureLogsDir() {
  const dir = getLogsDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function addLog(source, type, raw) {
  const line = raw.toString().trim();
  if (!line) return;
  const entry = {
    time: new Date().toISOString(),
    source,
    type,
    text: line,
  };
  logsBuffer.push(entry);
  if (logsBuffer.length > MAX_BUFFER) logsBuffer.shift();
  mainWindow?.webContents?.send('logs:line', entry);
  const prefix = `[${entry.time}] [${source}] `;
  const fileLine = prefix + line + '\n';
  try {
    ensureLogsDir();
    const logFile = path.join(getLogsDir(), `${source.toLowerCase()}.log`);
    fs.appendFileSync(logFile, fileLine, 'utf8');
  } catch (e) {
    console.error('[Logs] write failed:', e.message);
  }
}

async function startApiServer() {
  const serverDir = app.isPackaged && app.getAppPath().includes('app.asar')
    ? path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked', 'server')
    : path.join(__dirname, '..', 'server');

  const serverJs = path.join(serverDir, 'server.js');

  // Start HTTP server directly inside Electron process.
  // This removes the dependency on a system-wide `node.exe`.
  if (apiServer) {
    return true;
  }

  process.env.PORT = process.env.PORT || '3001';

  apiModule = require(serverJs);
  const port = parseInt(process.env.PORT, 10) || 3001;

  try {
    apiServer = await apiModule.startServer(port);
  } catch (err) {
    const code = err && err.code;
    if (code === 'EADDRINUSE') {
      console.error(
        `[API] Port ${port} is already in use (another VisionOCR / Electron / npm run dev:all).\n` +
          '  Run: npm run free:3001   or close the other app.\n'
      );
      dialog.showErrorBox(
        'VisionOCR Hub — порт занят',
        `Порт ${port} уже занят.\n\n` +
          'Закройте второй экземпляр приложения или окно с «npm run dev:all» / «npm run start:api».\n\n' +
          'В корне проекта выполните:\n  npm run free:3001\n\n' +
          'Затем снова запустите VisionOCR.'
      );
    } else {
      console.error('[API] startServer failed:', err?.message || err);
      dialog.showErrorBox('VisionOCR Hub', `API не запустился:\n${err?.message || String(err)}`);
    }
    return false;
  }

  console.log(`[API] VisionOCR API started on port ${port} (pid: ${process.pid})...`);
  addLog('API', 'info', Buffer.from(`Started on port ${port}`));

  // Database connection can take time; connect after server is up.
  const connStr = process.env.DATABASE_URL || 'postgresql://admin:password@localhost:5432/vision_db';
  apiModule.connectToDatabase(connStr)
    .then((result) => {
      if (!result || !result.success) {
        console.warn('[API] DB not configured/connected:', result?.error || 'unknown error');
        addLog('API', 'warn', Buffer.from(`DB connection failed: ${result?.error || 'unknown error'}`));
      } else {
        console.log('[API] Postgres connected');
        addLog('API', 'info', Buffer.from('Postgres connected'));
      }
    })
    .catch((e) => {
      console.warn('[API] DB connect threw:', e?.message || String(e));
      addLog('API', 'warn', Buffer.from(`DB connect threw: ${e?.message || String(e)}`));
    });

  return true;
}

function stopApiServer() {
  try {
    if (apiServer) {
      apiServer.close();
      apiServer = null;
    }
  } catch (_) {}
}

function findOcrGatewayExe(ocrDir) {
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

function startOcrServer() {
  let scriptPath;
  if (app.isPackaged && app.getAppPath().includes('app.asar')) {
    scriptPath = path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked', 'ocr-server', 'ocr_server.py');
  } else {
    scriptPath = path.join(__dirname, '..', 'ocr-server', 'ocr_server.py');
  }

  const ocrDir = path.dirname(scriptPath);
  const gatewayExe = findOcrGatewayExe(ocrDir);
  const useCppGateway = process.env.VISIONOCR_CPP_GATEWAY === '1' && Boolean(gatewayExe);

  const spawnOpts = {
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: ocrDir,
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      VISIONOCR_CUSTOM_MODEL: process.env.VISIONOCR_CUSTOM_MODEL || 'visionocr_custom',
      // Paddle: auto = CUDA если установлен paddlepaddle-gpu и есть GPU; 0 = только CPU
      VISIONOCR_GPU: process.env.VISIONOCR_GPU || 'auto',
      PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK: process.env.PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK || 'True',
      ...(process.env.VISIONOCR_ONEDNN !== '1' &&
      String(process.env.VISIONOCR_ONEDNN || '').toLowerCase() !== 'true'
        ? { FLAGS_use_mkldnn: process.env.FLAGS_use_mkldnn || '0' }
        : {}),
      ...(useCppGateway ? { OCR_SERVER_PORT: '5556' } : {}),
    },
  };

  const venvPython =
    process.platform === 'win32'
      ? path.join(ocrDir, '.venv', 'Scripts', 'python.exe')
      : path.join(ocrDir, '.venv', 'bin', 'python');
  const preferredSystemPython =
    process.platform === 'win32' ? 'C:\\Program Files\\Python310\\python.exe' : null;

  const candidates = [];
  if (process.platform === 'win32') {
    if (preferredSystemPython && fs.existsSync(preferredSystemPython)) {
      candidates.push([preferredSystemPython, [scriptPath]]);
    }
    if (fs.existsSync(venvPython)) {
      candidates.push([venvPython, [scriptPath]]);
    }
    candidates.push(
      ['py', ['-3.10', scriptPath]],
      ['py', ['-3', scriptPath]],
      ['python', [scriptPath]],
      ['python3', [scriptPath]]
    );
  } else {
    if (fs.existsSync(venvPython)) {
      candidates.push([venvPython, [scriptPath]]);
    }
    candidates.push(['python3.10', [scriptPath]], ['python3', [scriptPath]], ['python', [scriptPath]]);
  }

  let candidateIdx = 0;
  const earlyExitRetryMs = 8000;

  const clearGateway = () => {
    if (ocrGatewayTimer) {
      clearTimeout(ocrGatewayTimer);
      ocrGatewayTimer = null;
    }
    if (ocrGatewayProcess) {
      try {
        ocrGatewayProcess.kill();
      } catch (_) {}
      ocrGatewayProcess = null;
    }
  };

  const tryNext = () => {
    clearGateway();

    if (candidateIdx >= candidates.length) {
      console.error('[OCR] Python not found. Run manually: cd ocr-server && python ocr_server.py');
      ocrProcess = null;
      return;
    }

    const [cmd, args] = candidates[candidateIdx];
    candidateIdx += 1;
    const startedAt = Date.now();

    const proc = spawn(cmd, args, spawnOpts);
    let spawnErrored = false;
    proc.stdout.on('data', (d) => {
      const s = d.toString().trim();
      if (s) {
        console.log(`[OCR] ${s}`);
        addLog('OCR', 'stdout', d);
      }
    });
    proc.stderr.on('data', (d) => {
      const s = d.toString().trim();
      if (s) {
        console.error(`[OCR] ${s}`);
        addLog('OCR', 'stderr', d);
      }
    });
    proc.once('error', (err) => {
      spawnErrored = true;
      console.error(`[OCR] ${cmd} failed:`, err.message);
      ocrProcess = null;
      tryNext();
    });
    proc.on('exit', (code) => {
      clearGateway();
      ocrProcess = null;
      if (spawnErrored) return;
      if (code) {
        console.error('[OCR] Process exited:', code);
        const elapsed = Date.now() - startedAt;
        if (elapsed < earlyExitRetryMs) {
          const usedProjectVenv =
            fs.existsSync(venvPython) &&
            typeof cmd === 'string' &&
            path.resolve(cmd) === path.resolve(venvPython);
          if (usedProjectVenv) {
            console.error(
              '[OCR] .venv failed (often missing paddle / paddleocr). Fix: ocr-server\\install-paddle-cpu.ps1 or install.bat — not using system Python.'
            );
            return;
          }
          console.warn(`[OCR] ${cmd} failed quickly (${elapsed}ms); trying next Python...`);
          tryNext();
        }
      }
    });

    ocrProcess = proc;
    console.log(`[OCR] Started with ${cmd}${useCppGateway ? ' (Paddle :5556 + C++ :5555)' : ''}`);

    if (useCppGateway && gatewayExe) {
      ocrGatewayTimer = setTimeout(() => {
        ocrGatewayTimer = null;
        const gw = spawn(gatewayExe, [], {
          stdio: ['ignore', 'pipe', 'pipe'],
          cwd: ocrDir,
          windowsHide: true,
          env: {
            ...process.env,
            OCR_LISTEN_PORT: '5555',
            PADDLE_BACKEND_HOST: '127.0.0.1',
            PADDLE_BACKEND_PORT: '5556',
          },
        });
        gw.stdout.on('data', (d) => {
          const s = d.toString().trim();
          if (s) {
            console.log(`[OCR-GW] ${s}`);
            addLog('OCR', 'stdout', d);
          }
        });
        gw.stderr.on('data', (d) => {
          const s = d.toString().trim();
          if (s) {
            console.error(`[OCR-GW] ${s}`);
            addLog('OCR', 'stderr', d);
          }
        });
        gw.on('exit', () => {
          ocrGatewayProcess = null;
        });
        ocrGatewayProcess = gw;
        console.log('[OCR] C++ gateway started');
      }, 800);
    }
  };

  tryNext();
}

async function waitForOcrReady(timeoutMs = 30000, intervalMs = 1500) {
  const start = Date.now();
  const url = new URL('http://127.0.0.1:5555/health');

  while (Date.now() - start < timeoutMs) {
    try {
      const ok = await new Promise((resolve) => {
        const req = http.request(
          {
            hostname: url.hostname,
            port: url.port || 80,
            path: url.pathname,
            method: 'GET',
            timeout: 2000,
          },
          (res) => {
            res.resume(); // drain
            resolve(res.statusCode >= 200 && res.statusCode < 300);
          }
        );
        req.on('timeout', () => {
          req.destroy(new Error('timeout'));
          resolve(false);
        });
        req.on('error', () => resolve(false));
        req.end();
      });

      if (ok) {
        console.log('[OCR] Health OK');
        addLog('OCR', 'info', Buffer.from('OCR ready'));
        return true;
      }
    } catch (_) {}

    await new Promise((r) => setTimeout(r, intervalMs));
  }

  console.warn('[OCR] Health check timeout (OCR may still be starting).');
  addLog('OCR', 'warn', Buffer.from('OCR health check timeout'));
  return false;
}

function stopOcrServer() {
  if (ocrGatewayTimer) {
    clearTimeout(ocrGatewayTimer);
    ocrGatewayTimer = null;
  }
  if (ocrGatewayProcess) {
    try {
      ocrGatewayProcess.kill();
    } catch (_) {}
    ocrGatewayProcess = null;
  }
  if (ocrProcess) {
    ocrProcess.kill();
    ocrProcess = null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'VisionOCR Hub',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexPath);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // DevTools: F12 или Ctrl+Shift+I
  mainWindow.webContents.on('before-input-event', (_, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools();
    }
  });
}

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    headers['Access-Control-Allow-Origin'] = ['*'];
    callback({ responseHeaders: headers });
  });

  // IPC for logs
  ipcMain.handle('logs:get', () => Promise.resolve([...logsBuffer]));
  ipcMain.handle('logs:list-files', () => {
    try {
      ensureLogsDir();
      const files = fs.readdirSync(getLogsDir()).filter(f => f.endsWith('.log')).sort().reverse();
      return Promise.resolve(files);
    } catch (e) {
      return Promise.resolve([]);
    }
  });
  ipcMain.handle('logs:read', (_, filename) => {
    try {
      const p = path.join(getLogsDir(), filename);
      if (!path.resolve(p).startsWith(path.resolve(getLogsDir()))) return Promise.resolve('');
      return Promise.resolve(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      return Promise.resolve('');
    }
  });
  ipcMain.handle('logs:dir', () => Promise.resolve(getLogsDir()));

  const apiOk = await startApiServer();
  if (!apiOk) {
    app.quit();
    return;
  }
  startOcrServer();
  // Background wait: OCR может стартовать дольше (скачивает веса).
  void waitForOcrReady(30000);
  await new Promise(r => setTimeout(r, 1500));
  createWindow();
});

app.on('window-all-closed', () => {
  stopApiServer();
  stopOcrServer();
  app.quit();
});

app.on('before-quit', () => {
  stopApiServer();
  stopOcrServer();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
