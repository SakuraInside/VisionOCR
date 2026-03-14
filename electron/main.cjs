const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow;
let ocrProcess = null;
let apiProcess = null;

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

function startApiServer() {
  const serverDir = app.isPackaged && app.getAppPath().includes('app.asar')
    ? path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked', 'server')
    : path.join(__dirname, '..', 'server');

  const serverJs = path.join(serverDir, 'server.js');

  const nodePath = process.platform === 'win32' ? 'node.exe' : 'node';
  const proc = require('child_process').spawn(
    nodePath,
    [serverJs],
    {
      cwd: serverDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, PORT: '3001' },
    }
  );

  proc.stdout.on('data', (d) => {
    const s = d.toString().trim();
    if (s) { console.log(`[API] ${s}`); addLog('API', 'stdout', d); }
  });
  proc.stderr.on('data', (d) => {
    const s = d.toString().trim();
    if (s) { console.error(`[API] ${s}`); addLog('API', 'stderr', d); }
  });
  proc.on('exit', (code) => {
    apiProcess = null;
    if (code) console.error('[API] Process exited:', code);
  });
  proc.on('error', (err) => console.error('[API] Spawn failed:', err.message));

  apiProcess = proc;
  console.log('[API] Starting on port 3001...');
}

function stopApiServer() {
  if (apiProcess) {
    apiProcess.kill();
    apiProcess = null;
  }
}

function startOcrServer() {
  let scriptPath;
  if (app.isPackaged && app.getAppPath().includes('app.asar')) {
    scriptPath = path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked', 'ocr-server', 'ocr_server.py');
  } else {
    scriptPath = path.join(__dirname, '..', 'ocr-server', 'ocr_server.py');
  }

  const spawnOpts = {
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: path.dirname(scriptPath),
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  };

  const attachHandlers = (proc) => {
    proc.stdout.on('data', (d) => console.log(`[OCR] ${d.toString().trim()}`));
    proc.stderr.on('data', (d) => console.error(`[OCR] ${d.toString().trim()}`));
    proc.on('exit', (code) => { ocrProcess = null; });
    return proc;
  };

  const trySpawn = (cmd, args) => {
    const proc = spawn(cmd, args, spawnOpts);
    proc.stdout.on('data', (d) => {
      const s = d.toString().trim();
      if (s) { console.log(`[OCR] ${s}`); addLog('OCR', 'stdout', d); }
    });
    proc.stderr.on('data', (d) => {
      const s = d.toString().trim();
      if (s) { console.error(`[OCR] ${s}`); addLog('OCR', 'stderr', d); }
    });
    proc.on('exit', (code) => { ocrProcess = null; if (code) console.error('[OCR] Process exited:', code); });
    proc.on('error', (err) => {
      console.error(`[OCR] ${cmd} failed:`, err.message);
      return false;
    });
    ocrProcess = proc;
    return true;
  };

  // Windows: py -3 often works when python doesn't
  const cmds = process.platform === 'win32'
    ? [['py', ['-3', scriptPath]], ['python', [scriptPath]], ['python3', [scriptPath]]]
    : [['python3', [scriptPath]], ['python', [scriptPath]]];

  for (const [cmd, args] of cmds) {
    try {
      const ok = trySpawn(cmd, args);
      if (ok) { console.log(`[OCR] Started with ${cmd}`); break; }
    } catch (_) {}
  }
  if (!ocrProcess) {
    console.error('[OCR] Python not found. Run manually: cd ocr-server && python ocr_server.py');
  }
}

function stopOcrServer() {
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

  startApiServer();
  startOcrServer();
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
