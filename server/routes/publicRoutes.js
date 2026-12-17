import {
  buildPortalCookie,
  parseCookies,
  PORTAL_COOKIE_NAME,
  safeEqualStrings,
  signPortalCookieValue,
  verifyPortalCookieValue,
} from '../auth.js';
import {
  isValidReceiptCode,
  renderPublicReceiptPage,
  renderReceiptNotFoundPage,
} from '../receiptHtml.js';
import {
  generatePixPayloadForPortal,
  getBrazilTodayISO,
  getClientPhoneLast4,
  isValidPortalToken,
  renderClientPortalPage,
  renderPortalUnavailablePage,
  renderPortalVerifyPage,
} from '../portalHtml.js';
import {
  readFormBody,
  SECURITY_HEADERS,
  sendHtml,
  sendJson,
  sendPortalHtml,
} from '../httpUtils.js';

/**
 * Trata rotas públicas de comprovante (/r/:code) e Portal do Cliente (/c/:token).
 */
export async function handlePublicRoutes(ctx) {
  const { req, res, reqUrl, pathname, method, clientIp, secureCookie, db, dbReady, portalLimiter } = ctx;

  if (pathname.startsWith('/r/') && method === 'GET') {
    if (!dbReady) {
      sendHtml(res, 503, renderReceiptNotFoundPage());
      return true;
    }
    const code = pathname.slice('/r/'.length).trim();
    if (!isValidReceiptCode(code)) {
      sendHtml(res, 404, renderReceiptNotFoundPage());
      return true;
    }
    const receipt = await db.getReceiptByCode(code);
    if (!receipt) {
      sendHtml(res, 404, renderReceiptNotFoundPage());
      return true;
    }
    sendHtml(res, 200, renderPublicReceiptPage(receipt));
    return true;
  }

  if (pathname.startsWith('/c/')) {
    if (!dbReady) {
      sendPortalHtml(res, 503, renderPortalUnavailablePage());
      return true;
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
      return true;
    }

    if (subroute === 'verify' && method === 'POST') {
      const context = await db.getClientPortalContext(token);
      if (!context || context.missingClient) {
        sendPortalHtml(res, 404, renderPortalUnavailablePage());
        return true;
      }
      if (context.portal.status === 'revoked') {
        sendPortalHtml(res, 410, renderPortalUnavailablePage({ revoked: true }));
        return true;
      }
      const expectedLast4 = getClientPhoneLast4(context.cliente.telefone);
      if (!context.portal.requirePhoneLast4 || !expectedLast4) {
        res.writeHead(303, {
          Location: `/c/${encodeURIComponent(token)}`,
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS,
        });
        res.end();
        return true;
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
        return true;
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
        return true;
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
      return true;
    }

    if (subroute === 'pix' && method === 'GET') {
      const context = await db.getClientPortalContext(token);
      if (!context || context.missingClient) {
        sendJson(res, 404, { ok: false, error: 'Portal não encontrado.' });
        return true;
      }
      if (context.portal.status === 'revoked') {
        sendJson(res, 410, { ok: false, error: 'Este link do portal foi desativado.' });
        return true;
      }
      const expectedLast4 = getClientPhoneLast4(context.cliente.telefone);
      if (context.portal.requirePhoneLast4 && expectedLast4) {
        const cookies = parseCookies(req);
        const verified = verifyPortalCookieValue(cookies[PORTAL_COOKIE_NAME], token, db.getSessionSecret());
        if (!verified) {
          sendJson(res, 401, { ok: false, error: 'Confirme os 4 últimos dígitos do telefone antes de gerar o Pix.' });
          return true;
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
        return true;
      }
      sendJson(res, 200, { ok: true, pix: pixResult.pix });
      return true;
    }

    if (subroute === '' && method === 'GET') {
      const preContext = await db.getClientPortalContext(token, { touchAccess: false });
      if (!preContext || preContext.missingClient) {
        sendPortalHtml(res, 404, renderPortalUnavailablePage());
        return true;
      }
      if (preContext.portal.status === 'revoked') {
        sendPortalHtml(res, 410, renderPortalUnavailablePage({ revoked: true }));
        return true;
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
          return true;
        }
      }

      const context = await db.getClientPortalContext(token, { touchAccess: true });
      sendPortalHtml(res, 200, renderClientPortalPage(context ?? preContext));
      return true;
    }

    sendPortalHtml(res, 404, renderPortalUnavailablePage());
    return true;
  }

  return false;
}
