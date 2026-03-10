const { app, BrowserWindow, session } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

let mainWindow;
let ocrProcess = null;
let apiServer = null;

async function startApiServer() {
  try {
    let mod;
    if (app.isPackaged && app.getAppPath().includes('app.asar')) {
      mod = require(path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked', 'server', 'server.js'));
    } else {
      mod = require(path.join(__dirname, '..', 'server', 'server.js'));
    }
    apiServer = await mod.startServer(3001);
  } catch (err) {
    console.error('[API] Failed to start:', err.message);
  }
}

function stopApiServer() {
  if (apiServer) {
    apiServer.close();
    apiServer = null;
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

  const tryPy = (cmd, args) => {
    const proc = spawn(cmd, args, spawnOpts);
    proc.on('error', (err) => {
      console.error('[OCR] Failed:', err.message);
      if (process.platform === 'win32' && cmd === 'python') {
        const p2 = spawn('py', ['-3', scriptPath], spawnOpts);
        p2.on('error', (e2) => console.error('[OCR] py -3 also failed:', e2.message));
        ocrProcess = attachHandlers(p2);
      }
    });
    ocrProcess = attachHandlers(proc);
  };

  tryPy('python', [scriptPath]);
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
    },
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexPath);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    headers['Access-Control-Allow-Origin'] = ['*'];
    callback({ responseHeaders: headers });
  });

  await startApiServer();
  startOcrServer();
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
