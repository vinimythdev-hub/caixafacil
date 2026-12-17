import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPortalCookie,
  buildSessionCookie,
  hashSecret,
  MAX_SECRET_LENGTH,
  parseCookies,
  PORTAL_COOKIE_NAME,
  RateLimiter,
  safeEqualStrings,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
  signPortalCookieValue,
  signSessionToken,
  verifyPortalCookieValue,
  verifySecret,
  verifySessionToken,
} from './server/auth.js';
import {
  isValidRole,
  isValidUserStatus,
  resolveEffectivePermissions,
  ROLE_METADATA,
  sanitizeCustomPermissions,
  validateStateMutationByPermissions,
} from './shared/permissions.mjs';
import { createDatabase, createInitialAppData } from './server/db.js';
import { validateCaixaFacilData, validateFullBackupV2 } from './shared/validateData.mjs';
import { extractOperationalAuditEvents } from './shared/operationalAudit.mjs';
import { computeLedgerSummaryForMonth } from './shared/ledgerSummary.mjs';
import {
  isValidReceiptCode,
  renderPublicReceiptPage,
  renderReceiptNotFoundPage,
  sanitizeReceiptPayload,
} from './server/receiptHtml.js';
import {
  generatePixPayloadForPortal,
  getBrazilTodayISO,
  getClientPhoneLast4,
  isValidPortalToken,
  renderClientPortalPage,
  renderPortalUnavailablePage,
  renderPortalVerifyPage,
} from './server/portalHtml.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'app-dist');
const PORT = Number.parseInt(process.env.PORT ?? '8080', 10);
const HOST = '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

const loginLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const setupLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const pinLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
const portalLimiter = new RateLimiter({ maxAttempts: 5, windowMs: 10 * 60 * 1000 });

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;",
    ...SECURITY_HEADERS,
  });
  res.end(html);
}

function sendPortalHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self';",
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(html);
}

function readFormBody(req, maxBytes = 8 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const params = new URLSearchParams(raw);
      const result = {};
      for (const [k, v] of params.entries()) {
        result[k] = v;
      }
      resolve(result);
    });
    req.on('error', reject);
  });
}

function sendFile(res, filePath, cacheControl) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Erro interno ao carregar arquivo.');
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      ...SECURITY_HEADERS,
    });
    res.end(content);
  });
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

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

async function getAuthenticatedSession(req) {
  if (!dbReady) return null;
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  const parsed = verifySessionToken(token, db.getSessionSecret());
  if (!parsed) return null;
  const user = await db.findUserById(parsed.userId);
  if (!user) return null;
  if (user.status === 'suspended') return null;
  if ((user.session_version ?? 1) !== parsed.sv) return null;
  return { user, token: parsed };
}

async function buildAuthPayload(user) {
  const ledgers = await db.listUserLedgers(user);
  const defaultLedgerId = await db.getDefaultLedgerIdForUser(user);
  return {
    username: user.username,
    displayName: user.display_name ?? null,
    role: user.role ?? 'user',
    status: user.status ?? 'active',
    permissions: user.effectivePermissions ?? resolveEffectivePermissions(user.role, user.permissions),
    hasPin: Boolean(user.pin_hash),
    ledgers,
    defaultLedgerId,
  };
}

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

    if (pathname.startsWith('/r/') && method === 'GET') {
      if (!dbReady) {
        sendHtml(res, 503, renderReceiptNotFoundPage());
        return;
      }
      const code = pathname.slice('/r/'.length).trim();
      if (!isValidReceiptCode(code)) {
        sendHtml(res, 404, renderReceiptNotFoundPage());
        return;
      }
      const receipt = await db.getReceiptByCode(code);
      if (!receipt) {
        sendHtml(res, 404, renderReceiptNotFoundPage());
        return;
      }
      sendHtml(res, 200, renderPublicReceiptPage(receipt));
      return;
    }

    if (pathname.startsWith('/c/')) {
      if (!dbReady) {
        sendPortalHtml(res, 503, renderPortalUnavailablePage());
        return;
      }
      const rest = pathname.slice('/c/'.length);
      const parts = rest.split('/');
      const token = (parts[0] ?? '').trim();
      const subroute = parts[1] ?? '';

      if (parts.length > 2 || !isValidPortalToken(token)) {
        if (subroute === 'pix') {
          sendJson(res, 404, { ok: false, error: 'Link do portal não encontrado.' });
        } else {
          sendPortalHtml(res, 404, renderPortalUnavailablePage());
        }
        return;
      }

      if (subroute === 'verify' && method === 'POST') {
        const context = await db.getClientPortalContext(token);
        if (!context || context.missingClient) {
          sendPortalHtml(res, 404, renderPortalUnavailablePage());
          return;
        }
        if (context.portal.status === 'revoked') {
          sendPortalHtml(res, 410, renderPortalUnavailablePage({ revoked: true }));
          return;
        }
        const expectedLast4 = getClientPhoneLast4(context.cliente.telefone);
        if (!context.portal.requirePhoneLast4 || !expectedLast4) {
          res.writeHead(303, {
            Location: `/c/${encodeURIComponent(token)}`,
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
          });
          res.end();
          return;
        }

        const limitKey = `${clientIp}:${token}`;
        const limitCheck = portalLimiter.check(limitKey);
        if (!limitCheck.allowed) {
          sendPortalHtml(
            res,
            429,
            renderPortalVerifyPage({
              token,
              ledgerName: context.ledger.name,
              clienteNome: context.cliente.nome,
              errorMessage: `Muitas tentativas incorretas. Aguarde ${Math.ceil(limitCheck.retryAfterSeconds / 60)} min e tente novamente.`,
            }),
          );
          return;
        }

        const form = await readFormBody(req);
        const submitted = String(form.last4 ?? '').replace(/\D/g, '').slice(-4);
        if (submitted.length !== 4 || !safeEqualStrings(submitted, expectedLast4)) {
          portalLimiter.recordFailure(limitKey);
          sendPortalHtml(
            res,
            401,
            renderPortalVerifyPage({
              token,
              ledgerName: context.ledger.name,
              clienteNome: context.cliente.nome,
              errorMessage: 'Os 4 dígitos informados não conferem com o WhatsApp cadastrado.',
            }),
          );
          return;
        }

        portalLimiter.reset(limitKey);
        const cookieVal = signPortalCookieValue(token, db.getSessionSecret());
        res.writeHead(303, {
          Location: `/c/${encodeURIComponent(token)}`,
          'Set-Cookie': buildPortalCookie(token, cookieVal, { secure: secureCookie }),
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS,
        });
        res.end();
        return;
      }

      if (subroute === 'pix' && method === 'GET') {
        const context = await db.getClientPortalContext(token);
        if (!context || context.missingClient) {
          sendJson(res, 404, { ok: false, error: 'Portal não encontrado.' });
          return;
        }
        if (context.portal.status === 'revoked') {
          sendJson(res, 410, { ok: false, error: 'Este link do portal foi desativado.' });
          return;
        }
        const expectedLast4 = getClientPhoneLast4(context.cliente.telefone);
        if (context.portal.requirePhoneLast4 && expectedLast4) {
          const cookies = parseCookies(req);
          const verified = verifyPortalCookieValue(cookies[PORTAL_COOKIE_NAME], token, db.getSessionSecret());
          if (!verified) {
            sendJson(res, 401, { ok: false, error: 'Confirme os 4 últimos dígitos do telefone antes de gerar o Pix.' });
            return;
          }
        }

        const loanId = reqUrl.searchParams.get('loanId')?.trim() ?? '';
        const kind = reqUrl.searchParams.get('kind')?.trim() ?? '';
        const amountParam = reqUrl.searchParams.get('amountCents');
        const requestedAmountCents = amountParam ? Number(amountParam) : undefined;

        const pixResult = await generatePixPayloadForPortal({
          context,
          loanId,
          kind,
          requestedAmountCents,
          todayISO: getBrazilTodayISO(),
        });
        if (!pixResult.ok) {
          sendJson(res, pixResult.statusCode ?? 400, { ok: false, error: pixResult.error });
          return;
        }
        sendJson(res, 200, { ok: true, pix: pixResult.pix });
        return;
      }

      if (subroute === '' && method === 'GET') {
        const preContext = await db.getClientPortalContext(token, { touchAccess: false });
        if (!preContext || preContext.missingClient) {
          sendPortalHtml(res, 404, renderPortalUnavailablePage());
          return;
        }
        if (preContext.portal.status === 'revoked') {
          sendPortalHtml(res, 410, renderPortalUnavailablePage({ revoked: true }));
          return;
        }

        const expectedLast4 = getClientPhoneLast4(preContext.cliente.telefone);
        if (preContext.portal.requirePhoneLast4 && expectedLast4) {
          const cookies = parseCookies(req);
          const verified = verifyPortalCookieValue(cookies[PORTAL_COOKIE_NAME], token, db.getSessionSecret());
          if (!verified) {
            sendPortalHtml(
              res,
              200,
              renderPortalVerifyPage({
                token,
                ledgerName: preContext.ledger.name,
                clienteNome: preContext.cliente.nome,
              }),
            );
            return;
          }
        }

        const context = await db.getClientPortalContext(token, { touchAccess: true });
        sendPortalHtml(res, 200, renderClientPortalPage(context ?? preContext));
        return;
      }

      sendPortalHtml(res, 404, renderPortalUnavailablePage());
      return;
    }

    if (pathname.startsWith('/api/')) {
      if (!dbReady) {
        sendJson(res, 503, {
          error: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
        });
        return;
      }

      if (pathname === '/api/auth/session' && method === 'GET') {
        const hasUsers = await db.hasAnyUser();
        const session = await getAuthenticatedSession(req);
        const hasPin = Boolean(session?.user.pin_hash);
        const pinLocked = hasPin && !session.token.pinOk;
        const authPayload = session ? await buildAuthPayload(session.user) : null;
        sendJson(res, 200, {
          authenticated: Boolean(session),
          needsSetup: !hasUsers,
          username: authPayload?.username ?? null,
          displayName: authPayload?.displayName ?? null,
          role: authPayload?.role ?? null,
          status: authPayload?.status ?? null,
          permissions: authPayload?.permissions ?? null,
          hasPin,
          pinLocked,
          ledgers: authPayload?.ledgers ?? [],
          defaultLedgerId: authPayload?.defaultLedgerId ?? null,
          storageMode: db.getStorageMode(),
        });
        return;
      }

      if (pathname === '/api/auth/setup' && method === 'POST') {
        const rate = setupLimiter.check(clientIp);
        if (!rate.allowed) {
          sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
          return;
        }

        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const setupCode = typeof body.setupCode === 'string' ? body.setupCode.trim().toUpperCase() : '';
        const expectedCode = db.getSetupToken().trim().toUpperCase();
        if (!expectedCode || !safeEqualStrings(setupCode, expectedCode)) {
          setupLimiter.recordFailure(clientIp);
          sendJson(res, 403, { error: 'Código de primeiro acesso inválido. Confira o código nos Logs da Discloud.' });
          return;
        }

        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';

        if (username.length < 3 || username.length > 32 || !/^[a-z0-9._-]+$/.test(username)) {
          sendJson(res, 400, {
            error: 'Use de 3 a 32 letras minúsculas, números, ponto ou hífen no usuário.',
          });
          return;
        }
        if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
          sendJson(res, 400, {
            error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
          });
          return;
        }

        let initialData = createInitialAppData();
        if (body.initialData !== undefined) {
          const check = validateCaixaFacilData(body.initialData);
          if (!check.ok) {
            sendJson(res, 400, { error: check.error });
            return;
          }
          initialData = check.data;
        }

        try {
          const passwordHash = await hashSecret(password);
          const user = await db.createInitialUser(username, passwordHash, initialData);
          await db.recordLogin(user.id);
          setupLimiter.reset(clientIp);
          const token = signSessionToken(
            { userId: user.id, username: user.username, sv: user.session_version, pinOk: true },
            db.getSessionSecret(),
          );
          const authPayload = await buildAuthPayload(user);
          sendJson(
            res,
            201,
            {
              ok: true,
              ...authPayload,
              pinLocked: false,
              storageMode: db.getStorageMode(),
            },
            { 'Set-Cookie': buildSessionCookie(token, secureCookie) },
          );
        } catch (err) {
          if (err?.message === 'ALREADY_INITIALIZED') {
            sendJson(res, 403, { error: 'O acesso já foi configurado. Faça login com sua senha.' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody(req, 16 * 1024);
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const rateKey = `${clientIp}:${username || 'anon'}`;

        const rate = loginLimiter.check(rateKey);
        if (!rate.allowed) {
          sendJson(res, 429, {
            error: 'Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar de novo.',
          });
          return;
        }

        if (!username || !password || password.length > MAX_SECRET_LENGTH) {
          loginLimiter.recordFailure(rateKey);
          sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
          return;
        }

        const user = await db.findUserByUsername(username);
        const valid = user ? await verifySecret(password, user.password_hash) : false;
        if (!user || !valid) {
          loginLimiter.recordFailure(rateKey);
          sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
          return;
        }
        if (user.status === 'suspended') {
          loginLimiter.recordFailure(rateKey);
          sendJson(res, 403, { error: 'Esta conta está suspensa. Fale com o administrador.' });
          return;
        }

        await db.recordLogin(user.id);
        loginLimiter.reset(rateKey);
        const token = signSessionToken(
          { userId: user.id, username: user.username, sv: user.session_version ?? 1, pinOk: true },
          db.getSessionSecret(),
        );
        const authPayload = await buildAuthPayload(user);
        sendJson(
          res,
          200,
          {
            ok: true,
            ...authPayload,
            pinLocked: false,
            storageMode: db.getStorageMode(),
          },
          { 'Set-Cookie': buildSessionCookie(token, secureCookie) },
        );
        return;
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (session) {
          await db.bumpSessionVersion(session.user.id);
        }
        sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie('', secureCookie, 0) });
        return;
      }

      if (pathname === '/api/auth/change-password' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Desbloqueie com seu PIN primeiro.' });
          return;
        }

        const body = await readJsonBody(req, 16 * 1024);
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

        if (!(await verifySecret(currentPassword, session.user.password_hash))) {
          sendJson(res, 400, { error: 'A senha atual não confere.' });
          return;
        }
        if (newPassword.length < 6 || newPassword.length > MAX_SECRET_LENGTH) {
          sendJson(res, 400, {
            error: `A nova senha precisa ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
          });
          return;
        }

        const newSv = await db.updateUserPassword(session.user.id, await hashSecret(newPassword));
        const newToken = signSessionToken(
          { userId: session.user.id, username: session.user.username, sv: newSv, pinOk: true },
          db.getSessionSecret(),
        );
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildSessionCookie(newToken, secureCookie) },
        );
        return;
      }

      // --- PIN seguro no servidor ---
      if (pathname === '/api/auth/pin/lock' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (!session.user.pin_hash) {
          sendJson(res, 400, { error: 'Ative um PIN de 4 dígitos nas configurações primeiro.' });
          return;
        }
        const newSv = await db.bumpSessionVersion(session.user.id);
        const lockedToken = signSessionToken(
          { userId: session.user.id, username: session.user.username, sv: newSv, pinOk: false },
          db.getSessionSecret(),
        );
        sendJson(
          res,
          200,
          { ok: true, pinLocked: true },
          { 'Set-Cookie': buildSessionCookie(lockedToken, secureCookie) },
        );
        return;
      }

      if (pathname === '/api/auth/pin/verify' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (!session.user.pin_hash) {
          sendJson(res, 200, { ok: true, pinLocked: false });
          return;
        }

        const pinKey = `pin:${session.user.id}:${clientIp}`;
        const rate = pinLimiter.check(pinKey);
        if (!rate.allowed) {
          await db.bumpSessionVersion(session.user.id);
          sendJson(
            res,
            401,
            { error: 'Muitas tentativas de PIN incorretas. Entre novamente com sua senha.' },
            { 'Set-Cookie': buildSessionCookie('', secureCookie, 0) },
          );
          return;
        }

        const body = await readJsonBody(req, 4096);
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';
        const ok = pin.length === 4 && (await verifySecret(pin, session.user.pin_hash));
        if (!ok) {
          const fails = pinLimiter.recordFailure(pinKey);
          if (fails >= 5) {
            await db.bumpSessionVersion(session.user.id);
            sendJson(
              res,
              401,
              { error: 'PIN bloqueado após 5 tentativas. Faça login com sua senha.' },
              { 'Set-Cookie': buildSessionCookie('', secureCookie, 0) },
            );
            return;
          }
          sendJson(res, 400, { error: `PIN incorreto. Restam ${5 - fails} tentativa(s).` });
          return;
        }

        pinLimiter.reset(pinKey);
        const unlockedToken = signSessionToken(
          {
            userId: session.user.id,
            username: session.user.username,
            sv: session.user.session_version ?? 1,
            pinOk: true,
          },
          db.getSessionSecret(),
        );
        sendJson(
          res,
          200,
          { ok: true, pinLocked: false },
          { 'Set-Cookie': buildSessionCookie(unlockedToken, secureCookie) },
        );
        return;
      }

      if (pathname === '/api/auth/pin/set' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Desbloqueie com o PIN atual primeiro.' });
          return;
        }
        const body = await readJsonBody(req, 4096);
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';
        if (pin.length !== 4) {
          sendJson(res, 400, { error: 'O PIN deve ter exatamente 4 números.' });
          return;
        }
        await db.updateUserPinHash(session.user.id, await hashSecret(pin));
        sendJson(res, 200, { ok: true, hasPin: true });
        return;
      }

      if (pathname === '/api/auth/pin/remove' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Desbloqueie com o PIN atual primeiro.' });
          return;
        }
        await db.updateUserPinHash(session.user.id, null);
        sendJson(res, 200, { ok: true, hasPin: false });
        return;
      }

      // --- Rotas exclusivas do ADMIN (usuários, backup, restauração, exemplo e limpeza) ---
      if (pathname.startsWith('/api/admin/')) {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        if (session.user.role !== 'admin') {
          sendJson(res, 403, { error: 'Acesso restrito ao administrador.' });
          return;
        }

        if (pathname === '/api/admin/users' && method === 'GET') {
          const users = await db.listUsers();
          sendJson(res, 200, { users, currentUserId: session.user.id });
          return;
        }

        if (pathname === '/api/admin/audit' && method === 'GET') {
          const logs = await db.listAuditLogs(200);
          sendJson(res, 200, { logs });
          return;
        }

        if (pathname === '/api/admin/users' && method === 'POST') {
          const body = await readJsonBody(req, 16 * 1024);
          const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
          const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : null;
          const password = typeof body.password === 'string' ? body.password : '';
          const role = body.role === undefined ? 'user' : body.role;
          const customPermissions = sanitizeCustomPermissions(body.permissions);
          const ledgerIds = Array.isArray(body.ledgerIds)
            ? body.ledgerIds.filter((item) => typeof item === 'string' && item.trim())
            : undefined;
          const defaultLedgerId =
            typeof body.defaultLedgerId === 'string' && body.defaultLedgerId.trim()
              ? body.defaultLedgerId.trim()
              : null;
          const createPersonalLedger = Boolean(body.createPersonalLedger);

          if (username.length < 3 || username.length > 32 || !/^[a-z0-9._-]+$/.test(username)) {
            sendJson(res, 400, {
              error: 'Use de 3 a 32 letras minúsculas, números, ponto ou hífen no usuário.',
            });
            return;
          }
          if (!isValidRole(role)) {
            sendJson(res, 400, { error: 'Nível de acesso inválido.' });
            return;
          }
          if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
            sendJson(res, 400, {
              error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
            });
            return;
          }

          try {
            const user = await db.createUser({
              username,
              displayName,
              passwordHash: await hashSecret(password),
              role,
              permissions: customPermissions,
              ledgerIds,
              defaultLedgerId,
              createPersonalLedger,
            });
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'USER_CREATED',
              targetUsername: user.username,
              details: {
                role: ROLE_METADATA[user.role]?.label ?? user.role,
                displayName: user.displayName,
                createPersonalLedger,
                ledgerCount: user.ledgerIds?.length ?? 0,
              },
            });
            sendJson(res, 201, { ok: true, user });
          } catch (err) {
            if (err?.message === 'USER_EXISTS') {
              sendJson(res, 409, { error: 'Já existe um usuário com esse nome.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname.startsWith('/api/admin/users/') && method === 'PATCH') {
          const targetId = Number.parseInt(pathname.slice('/api/admin/users/'.length), 10);
          if (!Number.isFinite(targetId)) {
            sendJson(res, 400, { error: 'ID de usuário inválido.' });
            return;
          }
          const body = await readJsonBody(req, 16 * 1024);
          if (body.role !== undefined && !isValidRole(body.role)) {
            sendJson(res, 400, { error: 'Nível de acesso inválido.' });
            return;
          }
          if (body.status !== undefined && !isValidUserStatus(body.status)) {
            sendJson(res, 400, { error: 'Status de conta inválido.' });
            return;
          }
          const customPermissions =
            body.permissions === undefined ? undefined : sanitizeCustomPermissions(body.permissions);
          const ledgerIds = Array.isArray(body.ledgerIds)
            ? body.ledgerIds.filter((item) => typeof item === 'string' && item.trim())
            : undefined;
          const defaultLedgerId =
            body.defaultLedgerId === undefined
              ? undefined
              : typeof body.defaultLedgerId === 'string' && body.defaultLedgerId.trim()
                ? body.defaultLedgerId.trim()
                : null;

          try {
            const { before, after } = await db.updateUserAccess(targetId, {
              actorId: session.user.id,
              displayName: body.displayName,
              role: body.role,
              status: body.status,
              permissions: customPermissions,
              ledgerIds,
              defaultLedgerId,
            });
            let action = 'USER_UPDATED';
            if (before.status !== after.status) {
              action = after.status === 'suspended' ? 'USER_SUSPENDED' : 'USER_ACTIVATED';
            }
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action,
              targetUsername: after.username,
              details: {
                fromRole: ROLE_METADATA[before.role]?.label ?? before.role,
                toRole: ROLE_METADATA[after.role]?.label ?? after.role,
                fromStatus: before.status,
                toStatus: after.status,
                displayName: after.displayName,
              },
            });
            sendJson(res, 200, { ok: true, user: after });
          } catch (err) {
            if (err?.message === 'NOT_FOUND') {
              sendJson(res, 404, { error: 'Usuário não encontrado.' });
              return;
            }
            if (err?.message === 'CANNOT_SUSPEND_SELF') {
              sendJson(res, 400, { error: 'Você não pode suspender a sua própria conta.' });
              return;
            }
            if (err?.message === 'CANNOT_DEMOTE_SELF') {
              sendJson(res, 400, { error: 'Você não pode rebaixar o seu próprio nível de administrador.' });
              return;
            }
            if (err?.message === 'LAST_ADMIN_PROTECTED') {
              sendJson(res, 400, {
                error: 'É obrigatório manter pelo menos um administrador ativo no sistema.',
              });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname.endsWith('/reset-password') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
          const rawId = pathname.slice('/api/admin/users/'.length, -'/reset-password'.length);
          const targetId = Number.parseInt(rawId, 10);
          if (!Number.isFinite(targetId)) {
            sendJson(res, 400, { error: 'ID de usuário inválido.' });
            return;
          }
          const body = await readJsonBody(req, 16 * 1024);
          const password = typeof body.password === 'string' ? body.password : '';
          if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
            sendJson(res, 400, {
              error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
            });
            return;
          }
          const target = await db.findUserById(targetId);
          if (!target) {
            sendJson(res, 404, { error: 'Usuário não encontrado.' });
            return;
          }
          await db.updateUserPassword(targetId, await hashSecret(password));
          await db.addAuditLog({
            actorId: session.user.id,
            actorUsername: session.user.username,
            action: 'PASSWORD_RESET',
            targetUsername: target.username,
            details: { note: 'Senha redefinida pelo administrador (sessões encerradas).' },
          });
          sendJson(res, 200, { ok: true });
          return;
        }

        if (pathname.endsWith('/clear-pin') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
          const rawId = pathname.slice('/api/admin/users/'.length, -'/clear-pin'.length);
          const targetId = Number.parseInt(rawId, 10);
          if (!Number.isFinite(targetId)) {
            sendJson(res, 400, { error: 'ID de usuário inválido.' });
            return;
          }
          const target = await db.findUserById(targetId);
          if (!target) {
            sendJson(res, 404, { error: 'Usuário não encontrado.' });
            return;
          }
          await db.updateUserPinHash(targetId, null);
          await db.addAuditLog({
            actorId: session.user.id,
            actorUsername: session.user.username,
            action: 'PIN_CLEARED',
            targetUsername: target.username,
            details: { note: 'Bloqueio por PIN removido pelo administrador.' },
          });
          sendJson(res, 200, { ok: true });
          return;
        }

        if (pathname.endsWith('/revoke-sessions') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
          const rawId = pathname.slice('/api/admin/users/'.length, -'/revoke-sessions'.length);
          const targetId = Number.parseInt(rawId, 10);
          if (!Number.isFinite(targetId)) {
            sendJson(res, 400, { error: 'ID de usuário inválido.' });
            return;
          }
          const target = await db.findUserById(targetId);
          if (!target) {
            sendJson(res, 404, { error: 'Usuário não encontrado.' });
            return;
          }
          await db.bumpSessionVersion(targetId);
          await db.addAuditLog({
            actorId: session.user.id,
            actorUsername: session.user.username,
            action: 'SESSIONS_REVOKED',
            targetUsername: target.username,
            details: { note: 'Todas as sessões ativas foram encerradas.' },
          });
          sendJson(res, 200, { ok: true });
          return;
        }

        if (pathname.startsWith('/api/admin/users/') && method === 'DELETE') {
          const targetId = Number.parseInt(pathname.slice('/api/admin/users/'.length), 10);
          if (!Number.isFinite(targetId)) {
            sendJson(res, 400, { error: 'ID de usuário inválido.' });
            return;
          }
          try {
            const removed = await db.deleteUserByAdmin(targetId, session.user.id);
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'USER_DELETED',
              targetUsername: removed.username,
              details: { role: ROLE_METADATA[removed.role]?.label ?? removed.role },
            });
            sendJson(res, 200, { ok: true });
          } catch (err) {
            if (err?.message === 'CANNOT_DELETE_SELF') {
              sendJson(res, 400, { error: 'Você não pode apagar a sua própria conta logada.' });
              return;
            }
            if (err?.message === 'LAST_ADMIN_PROTECTED' || err?.message === 'CANNOT_DELETE_ADMIN') {
              sendJson(res, 400, { error: 'É obrigatório manter pelo menos um administrador ativo no sistema.' });
              return;
            }
            if (err?.message === 'NOT_FOUND') {
              sendJson(res, 404, { error: 'Usuário não encontrado.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname === '/api/admin/ledgers' && method === 'GET') {
          const includeArchived = reqUrl.searchParams.get('includeArchived') !== 'false';
          const ledgers = await db.listAllLedgers({ includeArchived });
          sendJson(res, 200, { ledgers });
          return;
        }

        if (pathname === '/api/admin/ledgers/summary' && method === 'GET') {
          const rawComp = reqUrl.searchParams.get('competencia') ?? '';
          const competencia = /^\d{4}-\d{2}$/.test(rawComp)
            ? rawComp
            : new Date().toISOString().slice(0, 7);
          const rawHoje = reqUrl.searchParams.get('hoje') ?? '';
          const hojeISO = /^\d{4}-\d{2}-\d{2}$/.test(rawHoje)
            ? rawHoje
            : new Date().toISOString().slice(0, 10);
          const includeArchived = reqUrl.searchParams.get('includeArchived') === 'true';

          const allWithData = await db.getAllLedgersWithData();
          const filtered = includeArchived ? allWithData : allWithData.filter((l) => !l.archived);

          const ledgers = filtered.map((l) => ({
            id: l.id,
            name: l.name,
            ownerUserId: l.ownerUserId,
            ownerUsername: l.ownerUsername,
            ownerDisplayName: l.ownerDisplayName,
            archived: l.archived,
            revision: l.revision,
            updatedAt: l.updatedAt,
            summary: computeLedgerSummaryForMonth(l.data, competencia, hojeISO),
            clientsPreview: Array.isArray(l.data?.clientes)
              ? l.data.clientes.map((c) => ({
                  id: c.id,
                  nome: c.nome,
                  telefone: c.telefone ?? '',
                  ativo: Boolean(c.ativo),
                }))
              : [],
          }));

          const totals = allWithData
            .filter((l) => !l.archived)
            .reduce(
              (acc, l) => {
                const s = computeLedgerSummaryForMonth(l.data, competencia, hojeISO);
                acc.ledgersAtivas += 1;
                acc.clientesCount += s.clientesCount;
                acc.ativosCount += s.ativosCount;
                acc.totalEmprestado += s.totalEmprestado;
                acc.jurosPrevistosMes += s.jurosPrevistosMes;
                acc.jurosRecebidosMes += s.jurosRecebidosMes;
                acc.faltaReceberMes += s.faltaReceberMes;
                acc.jurosAtrasadosMes += s.jurosAtrasadosMes;
                acc.pagosCount += s.pagosCount;
                acc.atrasadosCount += s.atrasadosCount;
                acc.venceHojeCount += s.venceHojeCount;
                acc.reservaCaixaLivre += s.reservaCaixaLivre;
                return acc;
              },
              {
                ledgersAtivas: 0,
                clientesCount: 0,
                ativosCount: 0,
                totalEmprestado: 0,
                jurosPrevistosMes: 0,
                jurosRecebidosMes: 0,
                faltaReceberMes: 0,
                jurosAtrasadosMes: 0,
                pagosCount: 0,
                atrasadosCount: 0,
                venceHojeCount: 0,
                reservaCaixaLivre: 0,
              },
            );

          sendJson(res, 200, { competencia, hojeISO, ledgers, totals });
          return;
        }

        if (pathname === '/api/admin/ledgers' && method === 'POST') {
          const body = await readJsonBody(req, 2 * 1024 * 1024);
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          if (name.length < 2 || name.length > 80) {
            sendJson(res, 400, { error: 'O nome da caderneta deve ter entre 2 e 80 caracteres.' });
            return;
          }
          let ownerUserId = null;
          if (body.ownerUserId !== undefined && body.ownerUserId !== null && body.ownerUserId !== '') {
            const parsedOwner = Number(body.ownerUserId);
            if (!Number.isInteger(parsedOwner) || parsedOwner <= 0) {
              sendJson(res, 400, { error: 'Responsável inválido.' });
              return;
            }
            ownerUserId = parsedOwner;
          }

          let initialData = createInitialAppData();
          if (body.initialData !== undefined) {
            const check = validateCaixaFacilData(body.initialData);
            if (!check.ok) {
              sendJson(res, 400, { error: check.error });
              return;
            }
            initialData = check.data;
          }

          try {
            const ledger = await db.createLedger({ name, ownerUserId, initialData });
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'LEDGER_CREATED',
              targetUsername: ledger.name,
              details: { ledgerId: ledger.id, ownerUserId },
            });
            sendJson(res, 201, { ok: true, ledger });
          } catch (err) {
            if (err?.message === 'INVALID_LEDGER_NAME') {
              sendJson(res, 400, { error: 'Nome de caderneta inválido.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname.startsWith('/api/admin/ledgers/') && pathname.endsWith('/transfer-contract') && method === 'POST') {
          const sourceLedgerId = pathname
            .slice('/api/admin/ledgers/'.length, -'/transfer-contract'.length)
            .trim();
          const body = await readJsonBody(req, 16 * 1024);
          const targetLedgerId = typeof body.targetLedgerId === 'string' ? body.targetLedgerId.trim() : '';
          const emprestimoId = typeof body.emprestimoId === 'string' ? body.emprestimoId.trim() : '';

          if (!sourceLedgerId || !targetLedgerId || !emprestimoId) {
            sendJson(res, 400, { error: 'Informe caderneta de origem, destino e contrato.' });
            return;
          }

          try {
            const result = await db.transferContractBetweenLedgers({
              sourceLedgerId,
              targetLedgerId,
              emprestimoId,
            });
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'CONTRACT_TRANSFERRED',
              targetUsername: result.clienteNome,
              details: {
                sourceLedgerId,
                targetLedgerId,
                sourceName: result.sourceName,
                targetName: result.targetName,
                emprestimoId,
              },
            });
            sendJson(res, 200, { ok: true, ...result });
          } catch (err) {
            if (err?.message === 'INVALID_TRANSFER_TARGET') {
              sendJson(res, 400, { error: 'Escolha uma caderneta de destino diferente da atual.' });
              return;
            }
            if (err?.message === 'CONTRACT_NOT_FOUND' || err?.message === 'CLIENT_NOT_FOUND' || err?.message === 'LEDGER_NOT_FOUND') {
              sendJson(res, 404, { error: 'Contrato ou caderneta não encontrados para transferência.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname.startsWith('/api/admin/ledgers/') && method === 'PATCH') {
          const ledgerId = pathname.slice('/api/admin/ledgers/'.length).trim();
          if (!ledgerId || ledgerId.includes('/')) {
            sendJson(res, 400, { error: 'Caderneta inválida.' });
            return;
          }
          const body = await readJsonBody(req, 16 * 1024);
          let ownerUserId = body.ownerUserId;
          if (ownerUserId !== undefined && ownerUserId !== null && ownerUserId !== '') {
            const parsedOwner = Number(ownerUserId);
            if (!Number.isInteger(parsedOwner) || parsedOwner <= 0) {
              sendJson(res, 400, { error: 'Responsável inválido.' });
              return;
            }
            ownerUserId = parsedOwner;
          } else if (ownerUserId === '') {
            ownerUserId = null;
          }

          try {
            const ledger = await db.updateLedger(ledgerId, {
              name: body.name,
              ownerUserId,
              archived: body.archived,
            });
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'LEDGER_UPDATED',
              targetUsername: ledger.name,
              details: { ledgerId: ledger.id, archived: ledger.archived, ownerUserId: ledger.ownerUserId },
            });
            sendJson(res, 200, { ok: true, ledger });
          } catch (err) {
            if (err?.message === 'LEDGER_NOT_FOUND') {
              sendJson(res, 404, { error: 'Caderneta não encontrada.' });
              return;
            }
            if (err?.message === 'INVALID_LEDGER_NAME') {
              sendJson(res, 400, { error: 'O nome da caderneta não pode ficar vazio.' });
              return;
            }
            if (err?.message === 'LAST_ACTIVE_LEDGER_PROTECTED') {
              sendJson(res, 400, { error: 'É obrigatório manter pelo menos uma caderneta ativa.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname.startsWith('/api/admin/ledgers/') && method === 'DELETE') {
          const ledgerId = pathname.slice('/api/admin/ledgers/'.length).trim();
          if (!ledgerId || ledgerId.includes('/')) {
            sendJson(res, 400, { error: 'Caderneta inválida.' });
            return;
          }
          try {
            const removed = await db.deleteLedger(ledgerId);
            await db.addAuditLog({
              actorId: session.user.id,
              actorUsername: session.user.username,
              action: 'LEDGER_DELETED',
              targetUsername: removed.name ?? ledgerId,
              details: { ledgerId },
            });
            sendJson(res, 200, { ok: true, removed });
          } catch (err) {
            if (err?.message === 'LEDGER_NOT_FOUND') {
              sendJson(res, 404, { error: 'Caderneta não encontrada.' });
              return;
            }
            if (err?.message === 'LAST_LEDGER_PROTECTED') {
              sendJson(res, 400, { error: 'Não é possível excluir a única caderneta do sistema.' });
              return;
            }
            throw err;
          }
          return;
        }

        if (pathname === '/api/admin/backup/full' && method === 'GET') {
          const ledgers = await db.getAllLedgersWithData();
          sendJson(res, 200, {
            version: 2,
            app: 'CaixaFacil',
            exportedAt: new Date().toISOString(),
            ledgers: ledgers.map((l) => ({
              id: l.id,
              name: l.name,
              ownerUsername: l.ownerUsername ?? null,
              archived: Boolean(l.archived),
              data: l.data,
            })),
          });
          return;
        }

        if (pathname === '/api/admin/backup/full' && method === 'POST') {
          const body = await readJsonBody(req, 10 * 1024 * 1024);
          const check = validateFullBackupV2(body);
          if (!check.ok) {
            sendJson(res, 400, { error: check.error });
            return;
          }
          await db.restoreAllLedgersBackup(check.backup);
          const ledgers = await db.listAllLedgers({ includeArchived: true });
          await db.addAuditLog({
            actorId: session.user.id,
            actorUsername: session.user.username,
            action: 'FULL_BACKUP_RESTORED',
            targetUsername: `${check.backup.ledgers.length} cadernetas`,
            details: { ledgerCount: check.backup.ledgers.length },
          });
          sendJson(res, 200, {
            ok: true,
            restoredCount: check.backup.ledgers.length,
            ledgers,
            storageMode: db.getStorageMode(),
          });
          return;
        }

        if (pathname === '/api/admin/state/replace' && method === 'POST') {
          const body = await readJsonBody(req);
          const check = validateCaixaFacilData(body?.data);
          if (!check.ok) {
            sendJson(res, 400, { error: check.error });
            return;
          }
          const requestedLedgerId =
            reqUrl.searchParams.get('ledgerId')?.trim() ||
            (typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '') ||
            (await db.getDefaultLedgerIdForUser(session.user));
          if (!requestedLedgerId) {
            sendJson(res, 400, { error: 'Nenhuma caderneta selecionada.' });
            return;
          }
          try {
            const saved = await db.saveLedgerState(requestedLedgerId, check.data);
            sendJson(res, 200, {
              ok: true,
              ledgerId: saved.ledgerId,
              revision: saved.revision,
              updatedAt: saved.updatedAt,
              storageMode: db.getStorageMode(),
            });
          } catch (err) {
            if (err?.message === 'LEDGER_NOT_FOUND') {
              sendJson(res, 404, { error: 'Caderneta não encontrada.' });
              return;
            }
            throw err;
          }
          return;
        }

        sendJson(res, 404, { error: 'Rota administrativa não encontrada.' });
        return;
      }

      // --- Estado financeiro (dono autenticado e com PIN desbloqueado) ---
      if (pathname === '/api/state' && method === 'GET') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() || '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada a este usuário.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Você não tem permissão para acessar esta caderneta.' });
          return;
        }
        try {
          const state = await db.getLedgerState(ledgerId);
          sendJson(res, 200, {
            ledgerId: state.ledgerId,
            ledgerName: state.ledgerName,
            archived: state.archived,
            data: state.data,
            revision: state.revision,
            updatedAt: state.updatedAt,
            storageMode: db.getStorageMode(),
          });
        } catch (err) {
          if (err?.message === 'LEDGER_NOT_FOUND') {
            sendJson(res, 404, { error: 'Caderneta não encontrada.' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/state' && method === 'PUT') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const body = await readJsonBody(req);
        const check = validateCaixaFacilData(body?.data);
        if (!check.ok) {
          sendJson(res, 400, { error: check.error });
          return;
        }
        const requestedLedgerId =
          reqUrl.searchParams.get('ledgerId')?.trim() ||
          (typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '');
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada a este usuário.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Você não tem permissão para alterar esta caderneta.' });
          return;
        }
        let prevState;
        try {
          prevState = await db.getLedgerState(ledgerId);
        } catch (err) {
          if (err?.message === 'LEDGER_NOT_FOUND') {
            sendJson(res, 404, { error: 'Caderneta não encontrada.' });
            return;
          }
          throw err;
        }
        if (prevState.archived) {
          sendJson(res, 403, { error: 'Esta caderneta está arquivada e não aceita alterações.' });
          return;
        }
        const permCheck = validateStateMutationByPermissions(
          prevState.data,
          check.data,
          session.user.role,
          session.user.effectivePermissions,
        );
        if (!permCheck.ok) {
          sendJson(res, 403, { error: permCheck.error });
          return;
        }
        const expectedRevision =
          typeof body?.expectedRevision === 'number' && Number.isFinite(body.expectedRevision)
            ? body.expectedRevision
            : undefined;
        try {
          const saved = await db.saveLedgerState(ledgerId, check.data, { expectedRevision });
          try {
            const auditEvents = extractOperationalAuditEvents(prevState.data, check.data, {
              ledgerId: saved.ledgerId,
              ledgerName: prevState.ledgerName,
            });
            for (const ev of auditEvents) {
              await db.addAuditLog({
                actorId: session.user.id,
                actorUsername: session.user.username,
                action: ev.action,
                targetUsername: ev.targetUsername,
                details: ev.details,
              });
            }
          } catch {
            // Auditoria não deve impedir confirmação do estado salvo
          }
          sendJson(res, 200, {
            ok: true,
            ledgerId: saved.ledgerId,
            revision: saved.revision,
            updatedAt: saved.updatedAt,
            storageMode: db.getStorageMode(),
          });
        } catch (err) {
          if (err?.message === 'REVISION_CONFLICT') {
            sendJson(res, 409, {
              error: 'Esta caderneta foi atualizada em outro dispositivo. Recarregando os dados mais recentes.',
              currentRevision: err.currentRevision ?? null,
              ledgerId,
            });
            return;
          }
          if (err?.message === 'LEDGER_NOT_FOUND') {
            sendJson(res, 404, { error: 'Caderneta não encontrada.' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/receipts' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const canIssue =
          session.user.role === 'admin' ||
          Boolean(session.user.effectivePermissions?.receiveInterest) ||
          Boolean(session.user.effectivePermissions?.editCapital);
        if (!canIssue) {
          sendJson(res, 403, { error: 'Seu perfil não tem permissão para emitir comprovantes.' });
          return;
        }

        const body = await readJsonBody(req, 32 * 1024);
        const code = typeof body.code === 'string' ? body.code.trim() : '';
        const paymentRefKey = typeof body.paymentRefKey === 'string' ? body.paymentRefKey.trim() : '';
        if (!isValidReceiptCode(code)) {
          sendJson(res, 400, { error: 'Código do comprovante inválido.' });
          return;
        }
        if (!paymentRefKey || paymentRefKey.length > 120) {
          sendJson(res, 400, { error: 'Referência do pagamento inválida.' });
          return;
        }

        const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Sem permissão para emitir comprovante nesta caderneta.' });
          return;
        }

        const payloadCheck = sanitizeReceiptPayload(body.payload);
        if (!payloadCheck.ok) {
          sendJson(res, 400, { error: payloadCheck.error });
          return;
        }

        try {
          const resCreate = await db.createOrReuseReceipt({
            code,
            ledgerId,
            paymentRefKey,
            payload: payloadCheck.payload,
            userId: session.user.id,
          });
          sendJson(res, resCreate.reused ? 200 : 201, {
            ok: true,
            receipt: resCreate.receipt,
            reused: resCreate.reused,
          });
        } catch (err) {
          if (err?.message === 'RECEIPT_CODE_CONFLICT') {
            sendJson(res, 409, { error: 'Código de comprovante em uso. Tente novamente.' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/receipts/revoke' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const canRevoke =
          session.user.role === 'admin' ||
          Boolean(session.user.effectivePermissions?.reverseInterest) ||
          Boolean(session.user.effectivePermissions?.editCapital);
        if (!canRevoke) {
          sendJson(res, 403, { error: 'Seu perfil não tem permissão para revogar comprovantes.' });
          return;
        }

        const body = await readJsonBody(req, 16 * 1024);
        const paymentRefKey = typeof body.paymentRefKey === 'string' ? body.paymentRefKey.trim() : '';
        if (!paymentRefKey || paymentRefKey.length > 120) {
          sendJson(res, 400, { error: 'Referência do pagamento inválida.' });
          return;
        }
        const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Sem permissão para revogar comprovante nesta caderneta.' });
          return;
        }

        const revokedCount = await db.revokeReceiptsByPaymentRef({ ledgerId, paymentRefKey });
        sendJson(res, 200, { ok: true, revokedCount });
        return;
      }

      if (pathname === '/api/client-portals' && method === 'GET') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const clienteId = reqUrl.searchParams.get('clienteId')?.trim() ?? '';
        if (!clienteId) {
          sendJson(res, 400, { error: 'Cliente não informado.' });
          return;
        }
        const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() ?? '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Sem permissão para acessar esta caderneta.' });
          return;
        }
        const portal = await db.getActiveClientPortalForClient({ ledgerId, clienteId });
        sendJson(res, 200, { ok: true, portal });
        return;
      }

      if (pathname === '/api/client-portals' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const canManagePortal =
          session.user.role === 'admin' ||
          Boolean(session.user.effectivePermissions?.receiveInterest) ||
          Boolean(session.user.effectivePermissions?.editCapital) ||
          Boolean(session.user.effectivePermissions?.printSheets);
        if (!canManagePortal) {
          sendJson(res, 403, { error: 'Seu perfil não tem permissão para gerar links do Portal do Cliente.' });
          return;
        }

        const body = await readJsonBody(req, 16 * 1024);
        const clienteId = typeof body.clienteId === 'string' ? body.clienteId.trim() : '';
        if (!clienteId || clienteId.length > 80) {
          sendJson(res, 400, { error: 'Cliente inválido.' });
          return;
        }

        const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Sem permissão para acessar esta caderneta.' });
          return;
        }

        let ledgerState;
        try {
          ledgerState = await db.getLedgerState(ledgerId);
        } catch (err) {
          if (err?.message === 'LEDGER_NOT_FOUND') {
            sendJson(res, 404, { error: 'Caderneta não encontrada.' });
            return;
          }
          throw err;
        }
        const clienteExists = (ledgerState.data?.clientes ?? []).some((c) => c.id === clienteId);
        if (!clienteExists) {
          sendJson(res, 404, { error: 'Cliente não encontrado nesta caderneta.' });
          return;
        }

        const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
        if (rawToken && !isValidPortalToken(rawToken)) {
          sendJson(res, 400, { error: 'Token do portal inválido.' });
          return;
        }
        const token = rawToken || crypto.randomBytes(16).toString('base64url');
        const defaultRequireLast4 = ledgerState.data?.pixConfig?.exigirUltimos4Digitos !== false;
        const requirePhoneLast4 =
          typeof body.requirePhoneLast4 === 'boolean' ? body.requirePhoneLast4 : defaultRequireLast4;
        const rotate = Boolean(body.rotate);

        try {
          const result = await db.createOrReuseClientPortal({
            token,
            ledgerId,
            clienteId,
            requirePhoneLast4,
            userId: session.user.id,
            rotate,
          });
          sendJson(res, result.reused ? 200 : 201, {
            ok: true,
            portal: result.portal,
            reused: result.reused,
          });
        } catch (err) {
          if (err?.message === 'PORTAL_TOKEN_CONFLICT') {
            sendJson(res, 409, { error: 'Token em conflito. Tente gerar novamente.' });
            return;
          }
          throw err;
        }
        return;
      }

      if (pathname === '/api/client-portals/revoke' && method === 'POST') {
        const session = await getAuthenticatedSession(req);
        if (!session) {
          sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
          return;
        }
        if (session.user.pin_hash && !session.token.pinOk) {
          sendJson(res, 423, { error: 'Tela bloqueada por PIN.', pinLocked: true });
          return;
        }
        const canRevokePortal =
          session.user.role === 'admin' ||
          Boolean(session.user.effectivePermissions?.receiveInterest) ||
          Boolean(session.user.effectivePermissions?.editCapital) ||
          Boolean(session.user.effectivePermissions?.editWhatsappConfig);
        if (!canRevokePortal) {
          sendJson(res, 403, { error: 'Seu perfil não tem permissão para desativar links do portal.' });
          return;
        }

        const body = await readJsonBody(req, 16 * 1024);
        const clienteId = typeof body.clienteId === 'string' ? body.clienteId.trim() : '';
        if (!clienteId || clienteId.length > 80) {
          sendJson(res, 400, { error: 'Cliente inválido.' });
          return;
        }
        const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
        const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
        if (!ledgerId) {
          sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
          return;
        }
        const allowed = await db.userCanAccessLedger(session.user, ledgerId);
        if (!allowed) {
          sendJson(res, 403, { error: 'Sem permissão para esta caderneta.' });
          return;
        }
        const revokedCount = await db.revokeClientPortal({ ledgerId, clienteId });
        sendJson(res, 200, { ok: true, revokedCount });
        return;
      }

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
