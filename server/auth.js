import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE_NAME = 'cf_session';
export const PORTAL_COOKIE_NAME = 'cf_portal';
export const MAX_SECRET_LENGTH = 128;
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias
const PORTAL_TTL_SECONDS = 60 * 60 * 4; // 4 horas

export async function hashSecret(secret) {
  if (typeof secret !== 'string' || secret.length === 0 || secret.length > MAX_SECRET_LENGTH) {
    throw new Error('SECRET_LENGTH_INVALID');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(secret, salt, 64);
  return `scrypt:${salt}:${Buffer.from(derived).toString('hex')}`;
}

export async function verifySecret(secret, storedHash) {
  if (
    typeof secret !== 'string' ||
    secret.length === 0 ||
    secret.length > MAX_SECRET_LENGTH ||
    typeof storedHash !== 'string' ||
    !storedHash.startsWith('scrypt:')
  ) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = Buffer.from(await scryptAsync(secret, salt, 64));
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

export function signSessionToken(payload, secret) {
  const fullPayload = {
    userId: payload.userId,
    username: payload.username,
    sv: payload.sv,
    pinOk: Boolean(payload.pinOk),
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = toBase64Url(crypto.createHmac('sha256', secret).update(encoded).digest());
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  const expectedSig = toBase64Url(crypto.createHmac('sha256', secret).update(encoded).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded));
    if (
      !parsed ||
      typeof parsed.userId !== 'number' ||
      typeof parsed.sv !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers.cookie;
  const result = {};
  if (!header || typeof header !== 'string') return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function shouldUseSecureCookie(req) {
  if (process.env.ALLOW_INSECURE_LOCAL_COOKIE === 'true') {
    return false;
  }
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  if (req.socket?.encrypted) return true;
  const host = String(req.headers.host ?? '').split(':')[0].toLowerCase();
  if (host.endsWith('.discloud.dev') || host.endsWith('.discloud.app')) {
    return true;
  }
  return process.env.NODE_ENV === 'production';
}

export function buildSessionCookie(token, secure, maxAge = SESSION_TTL_SECONDS) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function signPortalCookieValue(portalToken, secret) {
  const payload = {
    t: portalToken,
    exp: Date.now() + PORTAL_TTL_SECONDS * 1000,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = toBase64Url(crypto.createHmac('sha256', `portal:${secret}`).update(encoded).digest());
  return `${encoded}.${sig}`;
}

export function verifyPortalCookieValue(cookieValue, expectedToken, secret) {
  if (!cookieValue || typeof cookieValue !== 'string' || !expectedToken) return false;
  const dot = cookieValue.indexOf('.');
  if (dot <= 0) return false;
  const encoded = cookieValue.slice(0, dot);
  const sig = cookieValue.slice(dot + 1);

  const expectedSig = toBase64Url(crypto.createHmac('sha256', `portal:${secret}`).update(encoded).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded));
    if (!parsed || typeof parsed.t !== 'string' || typeof parsed.exp !== 'number') {
      return false;
    }
    if (parsed.exp < Date.now()) return false;
    return safeEqualStrings(parsed.t, expectedToken);
  } catch {
    return false;
  }
}

export function buildPortalCookie(portalToken, value, { secure = false, clear = false } = {}) {
  const safePathToken = encodeURIComponent(portalToken);
  const parts = [
    `${PORTAL_COOKIE_NAME}=${clear ? '' : encodeURIComponent(value)}`,
    `Path=/c/${safePathToken}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${clear ? 0 : PORTAL_TTL_SECONDS}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export class RateLimiter {
  constructor({ maxAttempts = 5, windowMs = 15 * 60 * 1000 } = {}) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.entries = new Map();
  }

  _prune(key, now) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (now - entry.firstAt > this.windowMs) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  check(key, now = Date.now()) {
    const entry = this._prune(key, now);
    if (!entry || entry.count < this.maxAttempts) {
      return { allowed: true, remaining: this.maxAttempts - (entry?.count ?? 0), retryAfterSeconds: 0 };
    }
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.firstAt + this.windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recordFailure(key, now = Date.now()) {
    const entry = this._prune(key, now);
    if (!entry) {
      this.entries.set(key, { count: 1, firstAt: now });
      return 1;
    }
    entry.count += 1;
    return entry.count;
  }

  reset(key) {
    this.entries.delete(key);
  }
}
