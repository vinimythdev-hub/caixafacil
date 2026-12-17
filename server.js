import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RateLimiter, shouldUseSecureCookie } from './server/auth.js';
import { createDatabase } from './server/db.js';
import {
  getClientIp,
  SECURITY_HEADERS,
  sendFile,
  sendJson,
} from './server/httpUtils.js';
import { handlePublicRoutes } from './server/routes/publicRoutes.js';
import { handleAuthRoutes } from './server/routes/authRoutes.js';
import { handleAdminRoutes } from './server/routes/adminRoutes.js';
import { handleWorkspaceRoutes } from './server/routes/workspaceRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'app-dist');
const PORT = Number.parseInt(process.env.PORT ?? '8080', 10);
const HOST = '0.0.0.0';

const loginLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const setupLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const pinLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const portalLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 10 * 60 * 1000 });

const db = createDatabase({ rootDir: __dirname });
let dbReady = false;

async function initDatabaseWithRetry() {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      await db.init();
      dbReady = true;
      console.log(`Banco de dados iniciado no modo: ${db.getStorageMode()}`);
      return;
    } catch (err) {
      dbReady = false;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[DB] Tentativa ${attempt}/4 falhou:`, msg);
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
  }
}

initDatabaseWithRetry();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    let pathname = decodeURIComponent(reqUrl.pathname);
    const method = (req.method ?? 'GET').toUpperCase();
    const clientIp = getClientIp(req);
    const secureCookie = shouldUseSecureCookie(req);

    if (pathname === '/health' || pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        app: 'CaixaFacil',
        ready: dbReady,
      });
      return;
    }

    const ctx = {
      req,
      res,
      reqUrl,
      pathname,
      method,
      clientIp,
      secureCookie,
      db,
      dbReady,
      loginLimiter,
      setupLimiter,
      pinLimiter,
      portalLimiter,
    };

    if (await handlePublicRoutes(ctx)) {
      return;
    }

    if (pathname.startsWith('/api/')) {
      if (!dbReady) {
        sendJson(res, 503, {
          error: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
        });
        return;
      }

      if (await handleAuthRoutes(ctx)) return;
      if (await handleAdminRoutes(ctx)) return;
      if (await handleWorkspaceRoutes(ctx)) return;

      sendJson(res, 404, { error: 'Rota da API não encontrada.' });
      return;
    }

    // --- Arquivos estáticos do frontend ---
    if (pathname === '/') {
      pathname = '/index.html';
    }

    const safeRelative = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    const candidatePath = path.join(DIST_DIR, safeRelative);

    if (candidatePath.startsWith(DIST_DIR) && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      const isHashedAsset = safeRelative.startsWith(`assets${path.sep}`) || safeRelative.startsWith('assets/');
      const cacheControl = isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache';
      sendFile(res, candidatePath, cacheControl);
      return;
    }

    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      sendFile(res, indexHtml, 'no-cache');
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    res.end('Build não encontrada. Execute npm run build.');
  } catch (err) {
    if (err?.message === 'INVALID_JSON') {
      sendJson(res, 400, { error: 'JSON inválido.' });
      return;
    }
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { error: 'Arquivo muito grande.' });
      return;
    }
    console.error('Erro na requisição:', err);
    sendJson(res, 500, { error: 'Erro interno do servidor.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`CaixaFácil rodando em http://${HOST}:${PORT}`);
});
