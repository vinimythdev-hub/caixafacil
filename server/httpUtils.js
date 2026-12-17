import fs from 'node:fs';
import path from 'node:path';
import {
  parseCookies,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './auth.js';
import { resolveEffectivePermissions } from '../shared/permissions.mjs';

export const MIME_TYPES = {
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

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

export function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

export function sendHtml(res, statusCode, html) {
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

export function sendPortalHtml(res, statusCode, html, extraHeaders = {}) {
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

export function readFormBody(req, maxBytes = 8 * 1024) {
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

export function sendFile(res, filePath, cacheControl) {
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

export function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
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

export async function getAuthenticatedSession(req, db, dbReady) {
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

export async function requireSession(
  req,
  res,
  { db, dbReady, requirePinUnlocked = true, requireAdmin = false, pinErrorMessage = 'Tela bloqueada por PIN.' },
) {
  const session = await getAuthenticatedSession(req, db, dbReady);
  if (!session) {
    sendJson(res, 401, { error: 'Sessão expirada. Entre novamente.' });
    return null;
  }
  if (requirePinUnlocked && session.user.pin_hash && !session.token.pinOk) {
    sendJson(res, 423, { error: pinErrorMessage, pinLocked: true });
    return null;
  }
  if (requireAdmin && session.user.role !== 'admin') {
    sendJson(res, 403, { error: 'Acesso restrito ao administrador.' });
    return null;
  }
  return session;
}

export async function buildAuthPayload(db, user) {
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
