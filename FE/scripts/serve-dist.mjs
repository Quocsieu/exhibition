#!/usr/bin/env node
/**
 * Hardened zero-dependency static SPA server for FE/dist.
 * - Enforces GET/HEAD/OPTIONS only (405 Method Not Allowed for PUT/DELETE/TRACE/POST)
 * - Blocks sensitive file probes (.env, .git, .db, .sqlite, .sql, .bak, .key) with 403
 * - Sends standard browser Security Headers (HSTS, nosniff, X-Frame-Options, Referrer/Permissions-Policy)
 * - Serves static assets with immutable caching for /assets/* and SPA fallback to index.html for routes
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(SCRIPT_DIR, '../dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');

const portIdx = process.argv.indexOf('--port');
const PORT = Number((portIdx >= 0 && process.argv[portIdx + 1]) || process.env.PORT || 4001);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const SENSITIVE_PATH_RE =
  /(^|\/)\.(env|git|htaccess|htpasswd|user\.ini)\b|\.(sqlite|sqlite3|db|sql|bak|key|pem|php|log)$/i;

function applySecurityHeaders(res) {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
}

const server = http.createServer((req, res) => {
  applySecurityHeaders(res);

  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.writeHead(204);
    res.end();
    return;
  }

  let pathname = '/';
  try {
    pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (pathname.includes('\0') || pathname.includes('..') || SENSITIVE_PATH_RE.test(pathname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const candidate = path.resolve(DIST_DIR, pathname.replace(/^\/+/, ''));
  let filePath = INDEX_HTML;
  let isAsset = false;

  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    filePath = candidate;
    isAsset = pathname.startsWith('/assets/') || pathname.startsWith('/models/') || pathname.startsWith('/draco/');
  } else if (path.extname(pathname)) {
    // Missing static file (e.g. .js/.png/.glb/.map) should return 404 instead of HTML
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const cacheControl = isAsset
    ? 'public, max-age=31536000, immutable'
    : ext === '.html'
      ? 'no-cache'
      : 'public, max-age=3600';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  });

  if (method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[exhibition-fe] hardened static server listening on :${PORT} (${DIST_DIR})`);
});
