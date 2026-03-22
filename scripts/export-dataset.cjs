/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const API_BASE = 'http://127.0.0.1:3001/api';

function parseArgs() {
  const args = process.argv.slice(2);
  const out = getArg(args, '--out') || `datasets/export_${Date.now()}`;
  const limit = parseInt(getArg(args, '--limit') || '1000', 10);
  const minConf = parseFloat(getArg(args, '--min-confidence') || '0');
  return { out, limit, minConf };
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] || null;
}

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function decodeDataUrl(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1];
  const data = Buffer.from(match[2], 'base64');
  return { mime, data };
}

function getPngSize(buf) {
  if (buf.length < 24) return null;
  const sig = '89504e470d0a1a0a';
  if (buf.slice(0, 8).toString('hex') !== sig) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function getJpegSize(buf) {
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    if (
      marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3 ||
      marker === 0xc5 || marker === 0xc6 || marker === 0xc7 || marker === 0xc9 ||
      marker === 0xca || marker === 0xcb || marker === 0xcd || marker === 0xce ||
      marker === 0xcf
    ) {
      if (i + 8 >= buf.length) return null;
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      return { width, height };
    }
    if (i + 3 >= buf.length) return null;
    const segmentLength = buf.readUInt16BE(i + 2);
    if (segmentLength < 2) return null;
    i += 2 + segmentLength;
  }
  return null;
}

function getImageSize(buf, mime) {
  if (mime === 'image/png') return getPngSize(buf);
  if (mime === 'image/jpeg' || mime === 'image/jpg') return getJpegSize(buf);
  return null;
}

function toYolo(bbox, width, height) {
  const x = (bbox.xmin + bbox.xmax) / 2 / width;
  const y = (bbox.ymin + bbox.ymax) / 2 / height;
  const w = (bbox.xmax - bbox.xmin) / width;
  const h = (bbox.ymax - bbox.ymin) / height;
  return [x, y, w, h].map(v => Math.max(0, Math.min(1, v)));
}

async function main() {
  const { out, limit, minConf } = parseArgs();
  const imagesDir = path.join(out, 'images');
  const labelsDir = path.join(out, 'labels');
  ensureDir(imagesDir);
  ensureDir(labelsDir);

  let rows;
  try {
    const res = await axios.get(`${API_BASE}/ocr-results`, { params: { limit } });
    rows = res.data || [];
  } catch (err) {
    console.error('Failed to fetch results from API. Ensure the API server is running.');
    process.exit(1);
  }

  const manifest = [];
  const jsonlPath = path.join(out, 'annotations.jsonl');
  const jsonlStream = fs.createWriteStream(jsonlPath, { encoding: 'utf8' });

  for (const row of rows) {
    if ((row.confidence ?? 0) < minConf) continue;
    if (!row.image_url) continue;

    const decoded = decodeDataUrl(row.image_url);
    if (!decoded) continue;

    const ext = decoded.mime === 'image/png' ? 'png' : 'jpg';
    const fileBase = row.id || `img_${Date.now()}`;
    const imagePath = path.join(imagesDir, `${fileBase}.${ext}`);
    fs.writeFileSync(imagePath, decoded.data);

    let width = row.image_width;
    let height = row.image_height;
    if (!width || !height) {
      const size = getImageSize(decoded.data, decoded.mime);
      if (size) {
        width = size.width;
        height = size.height;
      }
    }

    let labelLine = '';
    if (row.bounding_box && width && height) {
      const bbox = typeof row.bounding_box === 'string' ? JSON.parse(row.bounding_box) : row.bounding_box;
      const [x, y, w, h] = toYolo(bbox, width, height);
      labelLine = `0 ${x.toFixed(6)} ${y.toFixed(6)} ${w.toFixed(6)} ${h.toFixed(6)}`;
    }
    fs.writeFileSync(path.join(labelsDir, `${fileBase}.txt`), labelLine + (labelLine ? '\n' : ''));

    const entry = {
      id: row.id,
      image: `images/${fileBase}.${ext}`,
      text: row.detected_text || '',
      confidence: row.confidence ?? 0,
      bbox: row.bounding_box || null,
      image_width: width || null,
      image_height: height || null
    };
    manifest.push(entry);
    jsonlStream.write(JSON.stringify(entry) + '\n');
  }

  jsonlStream.end();
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`Exported ${manifest.length} items to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
