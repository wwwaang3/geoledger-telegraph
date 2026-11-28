import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GeoLedgerEngine } from './engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 262_144) { reject(new Error('Request payload too large (>256KB)')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) { reject(new Error(`Invalid JSON body: ${err.message}`)); }
    });
    req.on('error', reject);
  });
}

export function createGeoLedgerServer(overrides = {}) {
  const engine = new GeoLedgerEngine(overrides);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = decodeURIComponent(url.pathname);

      if (req.method === 'GET' && pathname === '/api/status') return sendJson(res, 200, await engine.getStatus());
      if (req.method === 'GET' && pathname === '/api/telegraph/live') return sendJson(res, 200, await engine.getLiveTelegraphSnapshot());
      if (req.method === 'GET' && pathname === '/api/presets') return sendJson(res, 200, { presets: engine.listPresets() });
      if (req.method === 'GET' && pathname === '/api/ledger') return sendJson(res, 200, { entries: engine.getLedger(Number(url.searchParams.get('limit') || 30)) });
      if (req.method === 'GET' && pathname === '/api/cache') return sendJson(res, 200, engine.cache.stats());
      if (req.method === 'POST' && pathname === '/api/cache/clear') return sendJson(res, 200, { cleared: true, stats: engine.clearCache() });

      if (req.method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody(req);
        const brief = await engine.analyze({
          presetId: body.presetId || null, title: body.title || null, corridor: body.corridor || null,
          text: body.text || null, items: body.items || null, mode: body.mode || 'live',
          maxBriefBudgetUsdc: body.maxBriefBudgetUsdc !== undefined && body.maxBriefBudgetUsdc !== null && body.maxBriefBudgetUsdc !== '' ? Number(body.maxBriefBudgetUsdc) : null,
          useCache: body.useCache !== false, recordLedger: body.recordLedger !== false,
        });
        return sendJson(res, 200, brief);
      }

      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidate = path.resolve(PUBLIC_DIR, rel);
      if (!candidate.startsWith(PUBLIC_DIR) || !fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      const ext = path.extname(candidate);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(candidate).pipe(res);
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });

  return { server, engine };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  const { server, engine } = createGeoLedgerServer();
  const port = engine.config.port;
  server.listen(port, '127.0.0.1', () => {
    console.log(`GeoLedger (Telegraph Mission 05) listening on http://127.0.0.1:${port} | rail=${engine.client.activePaymentRail}`);
  });
}
