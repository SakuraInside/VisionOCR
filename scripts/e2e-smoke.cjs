#!/usr/bin/env node
/**
 * Дымовой тест API + OCR (без запуска серверов).
 * Перед запуском: npm run dev:all  или  start:api + start:ocr
 *
 * Переменные: API_URL (по умолчанию http://127.0.0.1:3001)
 */
const http = require('http');

const API = (process.env.API_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');

function request(method, path, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(API + path);
    const body = bodyObj != null ? JSON.stringify(bodyObj) : null;
    const opts = {
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method,
      headers: body
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        : {},
    };
    const req = http.request(opts, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('error', reject);
    const ms = path.includes('ocr-proxy') ? 120000 : 25000;
    req.setTimeout(ms, () => {
      req.destroy(new Error(`timeout ${ms}ms`));
    });
    if (body) req.write(body);
    req.end();
  });
}

(async () => {
  console.log('[e2e-smoke] API:', API);
  try {
    const h = await request('GET', '/api/health');
    console.log('[e2e-smoke] GET /api/health', h.status, h.body.slice(0, 240));
    if (h.status !== 200) {
      console.error('[e2e-smoke] ожидался HTTP 200');
      process.exit(1);
    }

    const o = await request('GET', '/api/ocr-health');
    console.log('[e2e-smoke] GET /api/ocr-health', o.status, o.body.slice(0, 240));
    if (o.status !== 200) {
      console.error('[e2e-smoke] OCR недоступен (поднимите ocr-server на 5555)');
      process.exit(1);
    }

    const tinyPng =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const p = await request('POST', '/api/ocr-proxy', {
      image: `data:image/png;base64,${tinyPng}`,
    });
    console.log('[e2e-smoke] POST /api/ocr-proxy', p.status, p.body.slice(0, 320));
    if (p.status !== 200) {
      console.error('[e2e-smoke] OCR proxy вернул не 200');
      process.exit(1);
    }
    JSON.parse(p.body);

    console.log('[e2e-smoke] OK');
  } catch (e) {
    console.error('[e2e-smoke] FAIL:', e.message);
    console.error('Запустите: npm run dev:all  (или npm run start:api и npm run start:ocr)');
    process.exit(1);
  }
})();
