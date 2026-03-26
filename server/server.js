const express = require('express');
const { Client } = require('pg');
const cors = require('cors');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config();

const SALT_ROUNDS = 10;

// SMTP config (from env or runtime configure API)
let smtpConfig = null;
const SMTP_CONFIG_FILE = path.join(__dirname, 'smtp-config.json');

function loadSmtpConfig() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
    smtpConfig = {
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER,
      password: process.env.SMTP_PASSWORD,
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
    };
    return;
  }
  try {
    if (fs.existsSync(SMTP_CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(SMTP_CONFIG_FILE, 'utf8'));
      if (data.host && data.user && data.password) smtpConfig = data;
    }
  } catch (_) {}
}

loadSmtpConfig();

async function sendResetEmail(to, code) {
  if (!smtpConfig) return false;
  try {
    const transporter = nodemailer.createTransport({
      host: smtpConfig.host,
      port: smtpConfig.port,
      secure: smtpConfig.secure,
      auth: { user: smtpConfig.user, pass: smtpConfig.password },
    });
    await transporter.sendMail({
      from: smtpConfig.from,
      to,
      subject: 'VisionOCR Hub — код восстановления пароля',
      text: `Ваш код для восстановления пароля: ${code}\n\nКод действует 10 минут.\n\nЕсли вы не запрашивали восстановление, проигнорируйте это письмо.`,
      html: `<p>Ваш код для восстановления пароля: <strong>${code}</strong></p><p>Код действует 10 минут.</p><p>Если вы не запрашивали восстановление, проигнорируйте это письмо.</p>`,
    });
    return true;
  } catch (e) {
    console.error('SMTP send error:', e.message);
    return false;
  }
}

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// OCR proxy: forward requests to Python OCR server (avoids CORS issues from Electron/file:// origin)
const OCR_SERVER_PORT = 5555;

function ocrProxyRespond(res, status, payload, isJson = true) {
  if (res.headersSent) return;
  if (isJson) res.status(status).json(payload);
  else res.status(status).send(payload);
}

app.get('/api/ocr-health', (req, res) => {
  const http = require('http');
  let tid;
  const clear = () => {
    if (tid) clearTimeout(tid);
    tid = null;
  };

  const proxyReq = http.get(`http://127.0.0.1:${OCR_SERVER_PORT}/health`, (proxyRes) => {
    let data = '';
    proxyRes.on('data', (chunk) => { data += chunk; });
    proxyRes.on('end', () => {
      clear();
      if (res.headersSent) return;
      res.status(proxyRes.statusCode).set('Content-Type', proxyRes.headers['content-type'] || 'application/json').send(data || '{}');
    });
  });
  proxyReq.on('error', (e) => {
    clear();
    ocrProxyRespond(res, 502, { error: 'OCR server unavailable', details: e.message });
  });
  const OCR_HEALTH_MS = parseInt(process.env.OCR_HEALTH_PROXY_MS || '8000', 10) || 8000;
  tid = setTimeout(() => {
    tid = null;
    proxyReq.destroy();
    ocrProxyRespond(res, 504, { error: 'OCR health check timeout' });
  }, OCR_HEALTH_MS);
});

app.post('/api/ocr-proxy', (req, res) => {
  const http = require('http');
  const body = JSON.stringify(req.body || {});
  const opts = {
    hostname: '127.0.0.1',
    port: OCR_SERVER_PORT,
    path: '/ocr',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    },
  };

  // CPU + 3 пайплайна EasyOCR: короткий таймаут даёт destroy() и гонку с proxyRes 'end' → ERR_HTTP_HEADERS_SENT.
  const OCR_PROXY_MS = parseInt(process.env.OCR_PROXY_TIMEOUT_MS || '300000', 10) || 300000;
  let tid;
  const clearTimer = () => {
    if (tid) clearTimeout(tid);
    tid = null;
  };

  const proxyReq = http.request(opts, (proxyRes) => {
    let data = '';
    proxyRes.on('data', (chunk) => { data += chunk; });
    proxyRes.on('end', () => {
      clearTimer();
      if (res.headersSent) return;
      try {
        const parsed = data ? JSON.parse(data) : {};
        res.status(proxyRes.statusCode).json(parsed);
      } catch (e) {
        ocrProxyRespond(res, 502, { error: 'OCR response parse error', details: e.message });
      }
    });
  });
  proxyReq.on('error', (e) => {
    clearTimer();
    ocrProxyRespond(res, 502, { error: 'OCR server unavailable', details: e.message });
  });
  tid = setTimeout(() => {
    tid = null;
    proxyReq.destroy();
    ocrProxyRespond(res, 504, { error: 'OCR request timeout', hint: 'CPU-OCR может занимать минуты; задайте VISIONOCR_FAST=1 или OCR_PROXY_TIMEOUT_MS' });
  }, OCR_PROXY_MS);
  proxyReq.write(body);
  proxyReq.end();
});

// Dataset (CoMNIST) storage
const DATASET_ROOT = path.resolve(__dirname, '..', 'datasets', 'comnist');
const DATASET_IMAGES = path.join(DATASET_ROOT, 'images');
const DATASET_LABELS = path.join(DATASET_ROOT, 'labels');
const DATASET_INDEX = path.join(DATASET_ROOT, 'index.json');
const DATASET_MANIFEST = path.join(DATASET_ROOT, 'manifest.jsonl');
let datasetIndex = null;

function ensureDatasetDirs() {
  fs.mkdirSync(DATASET_IMAGES, { recursive: true });
  fs.mkdirSync(DATASET_LABELS, { recursive: true });
  if (!fs.existsSync(DATASET_INDEX)) fs.writeFileSync(DATASET_INDEX, '{}', 'utf8');
  if (!fs.existsSync(DATASET_MANIFEST)) fs.writeFileSync(DATASET_MANIFEST, '', 'utf8');
}

function loadDatasetIndex() {
  try {
    datasetIndex = JSON.parse(fs.readFileSync(DATASET_INDEX, 'utf8') || '{}');
  } catch {
    datasetIndex = {};
  }
}

function saveDatasetIndex() {
  try {
    fs.writeFileSync(DATASET_INDEX, JSON.stringify(datasetIndex, null, 2));
  } catch (e) {
    console.error('Failed to save dataset index:', e.message);
  }
}

function decodeDataUrl(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1];
  const buf = Buffer.from(match[2], 'base64');
  const ext = mime === 'image/png' ? 'png' : 'jpg';
  return { mime, buf, ext };
}

function hashBuffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

ensureDatasetDirs();
loadDatasetIndex();

// PostgreSQL connection
let dbClient = null;

async function connectToDatabase(connectionString) {
  try {
    if (dbClient) {
      try { await dbClient.end(); } catch (_) {}
      dbClient = null;
    }

    const client = new Client({ connectionString });
    await client.connect();

    await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        username VARCHAR(100) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    const isDuplicateColumn = (e) => {
      if (!e) return false;
      if (e.code === '42701') return true;
      const msg = String(e.message || '').toLowerCase();
      return msg.includes('already exists') || msg.includes('уже существует');
    };
    try {
      await client.query(`ALTER TABLE users ADD COLUMN username VARCHAR(100) UNIQUE`);
    } catch (e) {
      if (!isDuplicateColumn(e)) throw e;
    }
    try {
      await client.query(`ALTER TABLE users ADD COLUMN email VARCHAR(255) UNIQUE`);
    } catch (e) {
      if (!isDuplicateColumn(e)) throw e;
    }
    await client.query(`CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);
    try {
      await client.query(`ALTER TABLE users ADD COLUMN admin BOOLEAN DEFAULT FALSE`);
    } catch (e) {
      if (!isDuplicateColumn(e)) throw e;
    }
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS password_resets (
          email VARCHAR(255) PRIMARY KEY,
          code VARCHAR(10) NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL
        )
      `);
    } catch (_) {}

    await client.query(`
      CREATE TABLE IF NOT EXISTS ocr_results (
        id UUID PRIMARY KEY,
        user_id UUID,
        timestamp TEXT,
        detected_text TEXT,
        object_description TEXT,
        confidence DOUBLE PRECISION,
        image_url TEXT,
        bounding_box JSONB,
        image_width INTEGER,
        image_height INTEGER
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ocr_results_user_id ON ocr_results(user_id)`);
    try {
      await client.query(`ALTER TABLE ocr_results ADD COLUMN IF NOT EXISTS user_id UUID`);
    } catch (_) {}
    try {
      await client.query(`ALTER TABLE ocr_results ADD COLUMN IF NOT EXISTS image_width INTEGER`);
    } catch (_) {}
    try {
      await client.query(`ALTER TABLE ocr_results ADD COLUMN IF NOT EXISTS image_height INTEGER`);
    } catch (_) {}

    dbClient = client;
    console.log('PostgreSQL connected');
    return { success: true };
  } catch (error) {
    dbClient = null;
    console.error('Database connection failed:', error.message);
    return { success: false, error: error.message || String(error) };
  }
}

function parseConnectionString(connectionString) {
  try {
    // Remove postgresql:// prefix and parse
    const url = connectionString.replace('postgresql://', 'http://');
    const parsedUrl = new URL(url);
    return {
      host: parsedUrl.hostname,
      port: parsedUrl.port || 5432,
      database: parsedUrl.pathname.slice(1) || 'vision_db',
      user: parsedUrl.username,
      password: parsedUrl.password,
      ssl: false
    };
  } catch (error) {
    throw new Error('Invalid connection string format');
  }
}

// Configure database from client (for Electron / Settings)
app.post('/api/configure', async (req, res) => {
  try {
    const { connectionString } = req.body;
    if (!connectionString || typeof connectionString !== 'string') {
      return res.status(400).json({ success: false, error: 'connectionString required' });
    }
    const result = await connectToDatabase(connectionString.trim());
    res.json(result);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// SMTP configuration (for password reset emails)
app.post('/api/configure-smtp', async (req, res) => {
  try {
    const { host, port, secure, user, password, from } = req.body;
    if (!host || !user || !password) {
      return res.status(400).json({ success: false, error: 'host, user и password обязательны' });
    }
    smtpConfig = {
      host: String(host).trim(),
      port: parseInt(port || '587', 10),
      secure: !!secure,
      user: String(user).trim(),
      password: String(password).trim(),
      from: from ? String(from).trim() : String(user).trim(),
    };
    try {
      fs.writeFileSync(SMTP_CONFIG_FILE, JSON.stringify({ ...smtpConfig, password: smtpConfig.password }, null, 2), 'utf8');
    } catch (e) {
      console.warn('Could not save SMTP config to file:', e.message);
    }
    res.json({ success: true, message: 'SMTP настроен' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/smtp-status', (req, res) => {
  res.json({ configured: !!smtpConfig });
});

// --- Auth Routes (регистрация и логин) ---

app.post('/api/auth/register', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Почта и пароль обязательны' });
    }

    const emailTrimmed = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      return res.status(400).json({ error: 'Некорректный формат электронной почты' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
    }

    const existingByEmail = await dbClient.query('SELECT id FROM users WHERE LOWER(email) = $1', [emailTrimmed]);
    if (existingByEmail.rows.length > 0) {
      return res.status(409).json({ error: 'Пользователь с такой почтой уже зарегистрирован' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const username = 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const result = await dbClient.query(
      `INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, created_at`,
      [username, emailTrimmed, passwordHash]
    );
    const user = result.rows[0];
    res.status(201).json({
      message: 'User registered successfully',
      user: { id: user.id, username: user.username, createdAt: user.created_at }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Почта и пароль обязательны' });
    }

    const input = String(email).trim().toLowerCase();
    if (!input.includes('@')) {
      return res.status(400).json({ error: 'Введите электронную почту' });
    }

    const result = await dbClient.query(
      'SELECT id, username, password_hash, COALESCE(admin, false) as admin FROM users WHERE LOWER(email) = $1',
      [input]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Неверная почта или пароль' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);

    if (!match) {
      return res.status(401).json({ error: 'Неверная почта или пароль' });
    }

    const isAdmin = !!user.admin || input === 'lera.bukharina.03@mail.ru';
    res.json({
      message: 'Login successful',
      user: { id: user.id, username: user.username, isAdmin }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Failed to login' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Укажите электронную почту' });
    }
    const emailTrimmed = String(email).trim().toLowerCase();
    const userResult = await dbClient.query('SELECT id FROM users WHERE LOWER(email) = $1', [emailTrimmed]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Пользователь с такой почтой не найден' });
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await dbClient.query(
      `INSERT INTO password_resets (email, code, expires_at) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET code = $2, expires_at = $3`,
      [emailTrimmed, code, expiresAt]
    );
    if (smtpConfig) {
      const sent = await sendResetEmail(emailTrimmed, code);
      if (sent) {
        return res.json({ sent: true, message: 'Код отправлен на вашу почту (действует 10 минут)' });
      }
      return res.status(500).json({ error: 'Не удалось отправить письмо. Проверьте настройки SMTP.' });
    }
    res.json({ code, message: 'Код восстановления создан (действует 10 минут)' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Ошибка восстановления пароля' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Укажите почту, код и новый пароль' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
    }
    const emailTrimmed = String(email).trim().toLowerCase();
    const resetResult = await dbClient.query(
      'SELECT code FROM password_resets WHERE email = $1 AND expires_at > NOW()',
      [emailTrimmed]
    );
    if (resetResult.rows.length === 0) {
      return res.status(400).json({ error: 'Код недействителен или истёк. Запросите новый код.' });
    }
    if (resetResult.rows[0].code !== String(code).trim()) {
      return res.status(400).json({ error: 'Неверный код' });
    }
    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await dbClient.query('UPDATE users SET password_hash = $1 WHERE LOWER(email) = $2', [passwordHash, emailTrimmed]);
    await dbClient.query('DELETE FROM password_resets WHERE email = $1', [emailTrimmed]);
    res.json({ message: 'Пароль успешно изменён' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Ошибка смены пароля' });
  }
});

// Fix admin: set username='admin' for user with email lera.bukharina.03@mail.ru (uses current DB connection)
app.post('/api/fix-admin-user', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ success: false, error: 'База данных не подключена' });
    }
    const ADMIN_EMAIL = 'lera.bukharina.03@mail.ru';
    const ADMIN_USERNAME = 'admin';
    const ADMIN_PASSWORD = '123456';
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, SALT_ROUNDS);
    const r = await dbClient.query(
      `UPDATE users SET username = $1, password_hash = $2, email = $3, admin = true 
       WHERE LOWER(email) = $4 RETURNING id, username, email`,
      [ADMIN_USERNAME, passwordHash, ADMIN_EMAIL, ADMIN_EMAIL]
    );
    if (r.rowCount > 0) {
      return res.json({ success: true, message: 'Логин admin установлен. Войдите: admin / 123456', updated: r.rows[0] });
    }
    const ins = await dbClient.query(
      `INSERT INTO users (username, email, password_hash, admin) VALUES ($1, $2, $3, true) 
       ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username, password_hash = EXCLUDED.password_hash, admin = true
       RETURNING id, username, email`,
      [ADMIN_USERNAME, ADMIN_EMAIL, passwordHash]
    );
    res.json({ success: true, message: 'Пользователь admin создан. Логин: admin, пароль: 123456', user: ins.rows[0] });
  } catch (e) {
    console.error('fix-admin-user error:', e);
    res.status(500).json({ success: false, error: e.message });
  }
});

// --- Routes ---
app.get('/api/health', async (req, res) => {
  try {
    const health = {
      status: 'OK',
      server: 'running',
      database: 'unknown',
      timestamp: new Date().toISOString()
    };

    if (!dbClient) {
      health.database = 'not_configured';
      health.status = 'DEGRADED';
      return res.status(200).json(health);
    }

    // Test database connection
    await dbClient.query('SELECT 1');
    health.database = 'connected';

    // Get database info
    try {
      const dbInfo = await dbClient.query('SELECT version(), current_database(), current_user');
      health.database_version = dbInfo.rows[0].version.split(' ')[0] + ' ' + dbInfo.rows[0].version.split(' ')[1];
      health.database_name = dbInfo.rows[0].current_database;
      health.database_user = dbInfo.rows[0].current_user;
    } catch (dbError) {
      // Ignore database info errors
    }

    res.json(health);
  } catch (error) {
    res.status(503).json({
      status: 'ERROR',
      server: 'running',
      database: 'connection_failed',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Status endpoint with detailed diagnostics
app.get('/api/status', async (req, res) => {
  const status = {
    server: {
      status: 'running',
      port: PORT,
      uptime: process.uptime(),
      memory: process.memoryUsage()
    },
    database: {
      status: dbClient ? 'connected' : 'disconnected',
      connection_string: process.env.DATABASE_URL ? 'configured' : 'default'
    },
    ocr: {
      engine: 'EasyOCR (external)',
      languages: 'ru+en',
      status: 'external'
    },
    timestamp: new Date().toISOString()
  };

  // Test database if connected
  if (dbClient) {
    try {
      const result = await dbClient.query('SELECT COUNT(*) as count FROM ocr_results');
      status.database.records_count = parseInt(result.rows[0].count);
    } catch (error) {
      status.database.error = error.message;
    }
  }

  res.json(status);
});

// Auto-add sample to CoMNIST dataset if not seen before
app.post('/api/dataset/auto-add', async (req, res) => {
  try {
    const {
      image_url,
      detected_text,
      confidence,
      bounding_box,
      image_width,
      image_height
    } = req.body || {};

    if (!image_url || !detected_text || typeof detected_text !== 'string') {
      return res.status(400).json({ error: 'Missing image_url or detected_text' });
    }

    const decoded = decodeDataUrl(image_url);
    if (!decoded) {
      return res.status(400).json({ error: 'Invalid image data URL' });
    }

    const hash = hashBuffer(decoded.buf);
    if (datasetIndex[hash]) {
      return res.json({ added: false, reason: 'duplicate' });
    }

    const fileBase = hash.slice(0, 16);
    const imagePath = path.join(DATASET_IMAGES, `${fileBase}.${decoded.ext}`);
    const labelPath = path.join(DATASET_LABELS, `${fileBase}.txt`);

    fs.writeFileSync(imagePath, decoded.buf);
    fs.writeFileSync(labelPath, detected_text.trim(), 'utf8');

    const entry = {
      id: fileBase,
      image: `images/${fileBase}.${decoded.ext}`,
      text: detected_text.trim(),
      confidence: Number.isFinite(confidence) ? confidence : null,
      bbox: bounding_box || null,
      image_width: Number.isFinite(image_width) ? image_width : null,
      image_height: Number.isFinite(image_height) ? image_height : null,
      created_at: new Date().toISOString()
    };

    fs.appendFileSync(DATASET_MANIFEST, JSON.stringify(entry) + '\n', 'utf8');
    datasetIndex[hash] = entry;
    saveDatasetIndex();

    res.json({ added: true, id: fileBase });
  } catch (e) {
    console.error('Dataset auto-add error:', e.message);
    res.status(500).json({ error: 'Failed to add dataset sample' });
  }
});

app.post('/api/ocr-results', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const {
      id,
      user_id,
      timestamp,
      detected_text,
      object_description,
      confidence,
      image_url,
      bounding_box,
      image_width,
      image_height
    } = req.body;

    if (!user_id || typeof user_id !== 'string') {
      return res.status(400).json({ error: 'user_id is required' });
    }

    const query = `
      INSERT INTO ocr_results (id, user_id, timestamp, detected_text, object_description, confidence, image_url, bounding_box, image_width, image_height)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `;

    const values = [
      id,
      user_id || null,
      timestamp,
      detected_text,
      object_description,
      confidence,
      image_url,
      bounding_box ? JSON.parse(bounding_box) : null,
      Number.isFinite(image_width) ? image_width : null,
      Number.isFinite(image_height) ? image_height : null
    ];

    await dbClient.query(query, values);
    res.status(201).json({ message: 'OCR result saved successfully' });
  } catch (error) {
    console.error('Error saving OCR result:', error);
    res.status(500).json({ error: 'Failed to save OCR result' });
  }
});

app.get('/api/ocr-results', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const limit = parseInt(req.query.limit) || 100;
    const userId = req.query.userId ? String(req.query.userId) : null;
    if (!userId) {
      return res.status(400).json({ error: 'userId query parameter is required' });
    }

    let query = 'SELECT * FROM ocr_results WHERE user_id = $1';
    const values = [userId];
    values.push(limit);
    query += ` ORDER BY timestamp DESC LIMIT $${values.length}`;

    const result = await dbClient.query(query, values);

    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching OCR results:', error);
    res.status(500).json({ error: 'Failed to fetch OCR results' });
  }
});

app.delete('/api/ocr-results/:id', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const { id } = req.params;
    const userId = req.query.userId ? String(req.query.userId) : null;
    if (!userId) {
      return res.status(400).json({ error: 'userId query parameter is required' });
    }

    const query = 'DELETE FROM ocr_results WHERE id = $1 AND user_id = $2';
    const result = await dbClient.query(query, [id, userId]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Not found' });
    }

    res.json({ message: 'OCR result deleted successfully' });
  } catch (error) {
    console.error('Error deleting OCR result:', error);
    res.status(500).json({ error: 'Failed to delete OCR result' });
  }
});

app.get('/api/export/sql', async (req, res) => {
  try {
    if (!dbClient) {
      return res.status(503).json({ error: 'Database not connected' });
    }

    const userId = req.query.userId ? String(req.query.userId) : null;
    if (!userId) {
      return res.status(400).json({ error: 'userId query parameter is required' });
    }
    const result = await dbClient.query('SELECT * FROM ocr_results WHERE user_id = $1 ORDER BY timestamp DESC', [userId]);
    const rows = result.rows;

    let sql = `-- VisionOCR Hub Database Export\n`;
    sql += `-- Generated on: ${new Date().toISOString()}\n\n`;
    sql += `CREATE TABLE IF NOT EXISTS ocr_results (\n`;
    sql += `    id UUID PRIMARY KEY,\n`;
    sql += `    user_id UUID,\n`;
    sql += `    timestamp TEXT,\n`;
    sql += `    detected_text TEXT,\n`;
    sql += `    object_description TEXT,\n`;
    sql += `    confidence DOUBLE PRECISION,\n`;
    sql += `    image_url TEXT,\n`;
    sql += `    bounding_box JSONB,\n`;
    sql += `    image_width INTEGER,\n`;
    sql += `    image_height INTEGER\n`;
    sql += `);\n\n`;

    rows.forEach(row => {
      const escapedText = (row.detected_text || '').replace(/'/g, "''");
      const escapedDesc = (row.object_description || '').replace(/'/g, "''");
      const escapedImageUrl = (row.image_url || '').replace(/'/g, "''");
      const boundingBoxJson = row.bounding_box ? `'${JSON.stringify(row.bounding_box)}'` : 'NULL';
      const userIdSql = row.user_id ? `'${row.user_id}'` : 'NULL';
      const imgW = Number.isFinite(row.image_width) ? row.image_width : 'NULL';
      const imgH = Number.isFinite(row.image_height) ? row.image_height : 'NULL';

      sql += `INSERT INTO ocr_results (id, user_id, timestamp, detected_text, object_description, confidence, image_url, bounding_box, image_width, image_height) VALUES (\n`;
      sql += `    '${row.id}',\n`;
      sql += `    ${userIdSql},\n`;
      sql += `    '${row.timestamp}',\n`;
      sql += `    '${escapedText}',\n`;
      sql += `    '${escapedDesc}',\n`;
      sql += `    ${row.confidence},\n`;
      sql += `    '${escapedImageUrl}',\n`;
      sql += `    ${boundingBoxJson},\n`;
      sql += `    ${imgW},\n`;
      sql += `    ${imgH}\n`;
      sql += `);\n`;
    });

    res.setHeader('Content-Type', 'text/sql');
    res.setHeader('Content-Disposition', `attachment; filename="vision_vault_dump_${new Date().getTime()}.sql"`);
    res.send(sql);
  } catch (error) {
    console.error('Error exporting database:', error);
    res.status(500).json({ error: 'Failed to export database' });
  }
});

function startServer(port = PORT) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1', () => {
      console.log(`VisionOCR API on port ${port}`);
      resolve(server);
    }).on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        console.error(
          `\n[API] Port ${port} is already in use (another VisionOCR API / Electron / node).\n` +
            `  Stop that process or run: npm run free:3001\n` +
            `  Or set a different port: set PORT=3002 && npm run start:api\n`
        );
      }
      reject(err);
    });
  });
}

if (require.main === module) {
  const connStr = process.env.DATABASE_URL || 'postgresql://admin:password@localhost:5432/vision_db';
  connectToDatabase(connStr).finally(() => startServer());
}

module.exports = { app, startServer, connectToDatabase };
