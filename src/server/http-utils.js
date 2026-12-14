const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { ROOT, MIME, COMPRESSIBLE_EXTS } = require('./config.js');

const PNG_EXPORT_TTL_MS = 10 * 60 * 1000;
const PNG_EXPORT_MAX_ENTRIES = 40;
const PNG_EXPORT_MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const STATIC_COMPRESSED_MAX_BYTES = 1536 * 1024;
const STATIC_COMPRESSED_MAX_ENTRIES = 80;
const compressedStaticCache = new Map();

function saveCompressedStaticCache(cacheKey, buf) {
  while (compressedStaticCache.size >= STATIC_COMPRESSED_MAX_ENTRIES) {
    const oldest = compressedStaticCache.keys().next().value;
    if (!oldest) break;
    compressedStaticCache.delete(oldest);
  }
  compressedStaticCache.set(cacheKey, buf);
}

function readBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
    };

    const onData = (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        settled = true;
        cleanup();
        try { if (typeof req.pause === 'function') req.pause(); } catch (e) {}
        try { if (typeof req.destroy === 'function') req.destroy(); } catch (e) {}
        reject(new Error('too big'));
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Buffer.concat(chunks, totalBytes).toString('utf8'));
    };

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

function sendJsonCompressed(req, res, statusCode, payloadObj, cacheControl = 'no-cache') {
  const raw = JSON.stringify(payloadObj);
  const acceptEncoding = (req && req.headers && req.headers['accept-encoding']) || '';
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'Vary': 'Accept-Encoding',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Editor-Token, X-Cron-Secret'
  };
  if (raw.length > 1024 && acceptEncoding.includes('gzip')) {
    zlib.gzip(Buffer.from(raw, 'utf8'), (err, compressed) => {
      if (err) {
        res.writeHead(statusCode, headers);
        res.end(raw);
        return;
      }
      headers['Content-Encoding'] = 'gzip';
      res.writeHead(statusCode, headers);
      res.end(compressed);
    });
  } else {
    res.writeHead(statusCode, headers);
    res.end(raw);
  }
}

const BLOCKED_STATIC_EXACT = new Set([
  '/server.js',
  '/bot.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/firebase-applet-config.json',
  '/firebase-blueprint.json',
  '/firestore.rules',
  '/data/users.json',
  '/data/entity-schedule-cache.json',
  '/data/lecturers-report.json',
  '/data/rasp-directory-meta.json',
  '/data/rooms.backup.json',
  '/data/graph.backup.json',
  '/js/user-store.js',
  '/js/ai-orchestrator.js'
]);

const BLOCKED_STATIC_PREFIXES = [
  '/node_modules/',
  '/src/',
  '/scripts/',
  '/.git/',
  '/.github/'
];

function isSafeStaticPath(urlPath) {
  let clean = String(urlPath || '').replace(/\\/g, '/');
  if (!clean.startsWith('/')) clean = '/' + clean;
  if (clean.includes('\0')) return false;

  const segments = clean.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') return false;
    if (seg.startsWith('.')) return false;
  }

  const normalized = path.posix.normalize(clean);
  if (!normalized.startsWith('/') || normalized.includes('..')) return false;

  const lower = normalized.toLowerCase();
  if (BLOCKED_STATIC_EXACT.has(lower)) return false;
  for (const pref of BLOCKED_STATIC_PREFIXES) {
    if (lower.startsWith(pref) || lower === pref.slice(0, -1)) return false;
  }
  if (lower.startsWith('/js/') && lower.endsWith('.test.js')) return false;
  if (lower.endsWith('.backup.json') || lower.endsWith('.tmp') || lower.endsWith('.bak')) return false;
  if (lower.startsWith('/data/users.json')) return false;

  return true;
}

function sendStaticFile(req, res, urlPath) {
  if (!isSafeStaticPath(urlPath)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const relPath = urlPath.replace(/^\/+/, '');
  const rootResolved = path.resolve(ROOT);
  const filePath = path.resolve(rootResolved, relPath);
  if (filePath !== rootResolved && !filePath.startsWith(rootResolved + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found: ' + urlPath);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const mtimeInt = Math.floor(stat.mtimeMs);
    const etag = `"${stat.size.toString(16)}-${mtimeInt.toString(16)}"`;
    const reqUrlStr = String((req && req.url) || urlPath || '');
    const isImmutableAsset =
      ext === '.woff' || ext === '.woff2' || ext === '.ttf' ||
      urlPath.startsWith('/vendor/') ||
      urlPath.startsWith('/css/fonts/') ||
      urlPath.startsWith('/icons/') ||
      /[?&]v=/.test(reqUrlStr);
    const isHtmlOrSw = ext === '.html' || urlPath === '/sw.js';
    const cacheControl = isImmutableAsset
      ? 'public, max-age=604800, immutable'
      : (isHtmlOrSw ? 'no-cache, must-revalidate' : 'public, max-age=300, must-revalidate');

    if (req && req.headers && req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl, Vary: 'Accept-Encoding' });
      res.end();
      return;
    }

    const acceptEncoding = (req && req.headers && req.headers['accept-encoding']) || '';
    const canCompress = COMPRESSIBLE_EXTS.has(ext) && stat.size > 1024;
    const enc = canCompress
      ? (acceptEncoding.includes('br') ? 'br' : (acceptEncoding.includes('gzip') ? 'gzip' : ''))
      : '';
    const baseHeaders = {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding',
      'Access-Control-Allow-Origin': '*',
      ETag: etag
    };

    if (enc && stat.size <= STATIC_COMPRESSED_MAX_BYTES) {
      const cKey = `${filePath}:${mtimeInt}:${enc}`;
      const cachedBuf = compressedStaticCache.get(cKey);
      if (cachedBuf) {
        res.writeHead(200, { ...baseHeaders, 'Content-Encoding': enc });
        res.end(cachedBuf);
        return;
      }
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found: ' + urlPath);
        return;
      }

      if (!enc) {
        res.writeHead(200, baseHeaders);
        res.end(data);
        return;
      }

      const sendCompressed = (compErr, compressed) => {
        if (compErr || !compressed) {
          res.writeHead(200, baseHeaders);
          res.end(data);
          return;
        }
        if (stat.size <= STATIC_COMPRESSED_MAX_BYTES) {
          saveCompressedStaticCache(`${filePath}:${mtimeInt}:${enc}`, compressed);
        }
        res.writeHead(200, { ...baseHeaders, 'Content-Encoding': enc });
        res.end(compressed);
      };

      if (enc === 'br' && typeof zlib.brotliCompress === 'function') {
        zlib.brotliCompress(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, sendCompressed);
      } else {
        zlib.gzip(data, sendCompressed);
      }
    });
  });
}

function createPngExportStore() {
  const store = new Map();
  let totalBytes = 0;

  const deleteEntry = (k) => {
    const v = store.get(k);
    if (!v) return;
    totalBytes = Math.max(0, totalBytes - (v.buf ? v.buf.length : 0));
    store.delete(k);
  };

  const cleanup = () => {
    const now = Date.now();
    for (const [k, v] of store.entries()) {
      if (now - v.createdAt > PNG_EXPORT_TTL_MS) deleteEntry(k);
    }
  };
  const timer = setInterval(cleanup, 2 * 60 * 1000);
  if (timer && typeof timer.unref === 'function') timer.unref();

  return {
    save(buf, filename) {
      cleanup();
      const bufSize = buf ? buf.length : 0;
      while (store.size >= PNG_EXPORT_MAX_ENTRIES || (store.size > 0 && totalBytes + bufSize > PNG_EXPORT_MAX_TOTAL_BYTES)) {
        const oldestKey = store.keys().next().value;
        if (!oldestKey) break;
        deleteEntry(oldestKey);
      }
      const now = Date.now();
      const id = crypto.randomBytes(12).toString('hex');
      store.set(id, { buf, filename, createdAt: now });
      totalBytes += bufSize;
      return id;
    },
    get(id) {
      cleanup();
      return store.get(id) || null;
    }
  };
}

module.exports = {
  readBody,
  sendJsonCompressed,
  isSafeStaticPath,
  sendStaticFile,
  createPngExportStore
};
