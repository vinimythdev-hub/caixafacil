import {
  buildSessionCookie,
  hashSecret,
  MAX_SECRET_LENGTH,
  safeEqualStrings,
  signSessionToken,
  verifySecret,
} from '../auth.js';
import { createInitialAppData } from '../db.js';
import { validateCaixaFacilData } from '../../shared/validateData.mjs';
import {
  buildAuthPayload,
  getAuthenticatedSession,
  readJsonBody,
  requireSession,
  sendJson,
} from '../httpUtils.js';

/**
 * Trata autenticação, setup inicial, troca de senha e bloqueio/desbloqueio por PIN.
 */
export async function handleAuthRoutes(ctx) {
  const { req, res, pathname, method, clientIp, secureCookie, db, dbReady, loginLimiter, setupLimiter, pinLimiter } =
    ctx;

  if (!pathname.startsWith('/api/auth/')) {
    return false;
  }

  if (pathname === '/api/auth/session' && method === 'GET') {
    const hasUsers = await db.hasAnyUser();
    const session = await getAuthenticatedSession(req, db, dbReady);
    const hasPin = Boolean(session?.user.pin_hash);
    const pinLocked = hasPin && !session.token.pinOk;
    const authPayload = session ? await buildAuthPayload(db, session.user) : null;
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
    return true;
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    const rate = setupLimiter.check(clientIp);
    if (!rate.allowed) {
      sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return true;
    }

    const body = await readJsonBody(req, 2 * 1024 * 1024);
    const setupCode = typeof body.setupCode === 'string' ? body.setupCode.trim().toUpperCase() : '';
    const expectedCode = db.getSetupToken().trim().toUpperCase();
    if (!expectedCode || !safeEqualStrings(setupCode, expectedCode)) {
      setupLimiter.recordFailure(clientIp);
      sendJson(res, 403, { error: 'Código de primeiro acesso inválido. Confira o código nos Logs da Discloud.' });
      return true;
    }

    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (username.length < 3 || username.length > 32 || !/^[a-z0-9._-]+$/.test(username)) {
      sendJson(res, 400, {
        error: 'Use de 3 a 32 letras minúsculas, números, ponto ou hífen no usuário.',
      });
      return true;
    }
    if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
      sendJson(res, 400, {
        error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
      });
      return true;
    }

    let initialData = createInitialAppData();
    if (body.initialData !== undefined) {
      const check = validateCaixaFacilData(body.initialData);
      if (!check.ok) {
        sendJson(res, 400, { error: check.error });
        return true;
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
      const authPayload = await buildAuthPayload(db, user);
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
        return true;
      }
      throw err;
    }
    return true;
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
      return true;
    }

    if (!username || !password || password.length > MAX_SECRET_LENGTH) {
      loginLimiter.recordFailure(rateKey);
      sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
      return true;
    }

    const user = await db.findUserByUsername(username);
    const valid = user ? await verifySecret(password, user.password_hash) : false;
    if (!user || !valid) {
      loginLimiter.recordFailure(rateKey);
      sendJson(res, 401, { error: 'Usuário ou senha inválidos.' });
      return true;
    }
    if (user.status === 'suspended') {
      loginLimiter.recordFailure(rateKey);
      sendJson(res, 403, { error: 'Esta conta está suspensa. Fale com o administrador.' });
      return true;
    }

    await db.recordLogin(user.id);
    loginLimiter.reset(rateKey);
    const token = signSessionToken(
      { userId: user.id, username: user.username, sv: user.session_version ?? 1, pinOk: true },
      db.getSessionSecret(),
    );
    const authPayload = await buildAuthPayload(db, user);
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
    return true;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const session = await getAuthenticatedSession(req, db, dbReady);
    if (session) {
      await db.bumpSessionVersion(session.user.id);
    }
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie('', secureCookie, 0) });
    return true;
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const session = await requireSession(req, res, {
      db,
      dbReady,
      pinErrorMessage: 'Desbloqueie com seu PIN primeiro.',
    });
    if (!session) return true;

    const body = await readJsonBody(req, 16 * 1024);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!(await verifySecret(currentPassword, session.user.password_hash))) {
      sendJson(res, 400, { error: 'A senha atual não confere.' });
      return true;
    }
    if (newPassword.length < 6 || newPassword.length > MAX_SECRET_LENGTH) {
      sendJson(res, 400, {
        error: `A nova senha precisa ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
      });
      return true;
    }

    const newSv = await db.updateUserPassword(session.user.id, await hashSecret(newPassword));
    const newToken = signSessionToken(
      { userId: session.user.id, username: session.user.username, sv: newSv, pinOk: true },
      db.getSessionSecret(),
    );
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie(newToken, secureCookie) });
    return true;
  }

  if (pathname === '/api/auth/pin/lock' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady, requirePinUnlocked: false });
    if (!session) return true;
    if (!session.user.pin_hash) {
      sendJson(res, 400, { error: 'Ative um PIN de 4 dígitos nas configurações primeiro.' });
      return true;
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
    return true;
  }

  if (pathname === '/api/auth/pin/verify' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady, requirePinUnlocked: false });
    if (!session) return true;
    if (!session.user.pin_hash) {
      sendJson(res, 200, { ok: true, pinLocked: false });
      return true;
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
      return true;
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
        return true;
      }
      sendJson(res, 400, { error: `PIN incorreto. Restam ${5 - fails} tentativa(s).` });
      return true;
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
    return true;
  }

  if (pathname === '/api/auth/pin/set' && method === 'POST') {
    const session = await requireSession(req, res, {
      db,
      dbReady,
      pinErrorMessage: 'Desbloqueie com o PIN atual primeiro.',
    });
    if (!session) return true;
    const body = await readJsonBody(req, 4096);
    const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';
    if (pin.length !== 4) {
      sendJson(res, 400, { error: 'O PIN deve ter exatamente 4 números.' });
      return true;
    }
    await db.updateUserPinHash(session.user.id, await hashSecret(pin));
    sendJson(res, 200, { ok: true, hasPin: true });
    return true;
  }

  if (pathname === '/api/auth/pin/remove' && method === 'POST') {
    const session = await requireSession(req, res, {
      db,
      dbReady,
      pinErrorMessage: 'Desbloqueie com o PIN atual primeiro.',
    });
    if (!session) return true;
    await db.updateUserPinHash(session.user.id, null);
    sendJson(res, 200, { ok: true, hasPin: false });
    return true;
  }

  return false;
}
