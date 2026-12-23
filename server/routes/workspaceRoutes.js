import crypto from 'node:crypto';
import { validateStateMutationByPermissions } from '../../shared/permissions.mjs';
import { validateCaixaFacilData } from '../../shared/validateData.mjs';
import { extractOperationalAuditEvents } from '../../shared/operationalAudit.mjs';
import { isValidReceiptCode, sanitizeReceiptPayload } from '../receiptHtml.js';
import { isValidPortalToken } from '../portalHtml.js';
import {
  detectDocumentMimeType,
  MAX_DOCUMENT_BYTES,
  sanitizeDocumentFilename,
  sha256Hex,
  VALID_DOC_TYPES,
} from '../documentUtils.js';
import { readJsonBody, requireSession, SECURITY_HEADERS, sendJson } from '../httpUtils.js';

/**
 * Trata sincronização do estado da caderneta (/api/state), comprovantes e portais do cliente.
 */
export async function handleWorkspaceRoutes(ctx) {
  const { req, res, reqUrl, pathname, method, db, dbReady } = ctx;

  if (pathname === '/api/state' && method === 'GET') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() || '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada a este usuário.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Você não tem permissão para acessar esta caderneta.' });
      return true;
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
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname === '/api/state' && method === 'PUT') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const body = await readJsonBody(req);
    const check = validateCaixaFacilData(body?.data);
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return true;
    }
    const requestedLedgerId =
      reqUrl.searchParams.get('ledgerId')?.trim() ||
      (typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '');
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada a este usuário.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Você não tem permissão para alterar esta caderneta.' });
      return true;
    }
    let prevState;
    try {
      prevState = await db.getLedgerState(ledgerId);
    } catch (err) {
      if (err?.message === 'LEDGER_NOT_FOUND') {
        sendJson(res, 404, { error: 'Caderneta não encontrada.' });
        return true;
      }
      throw err;
    }
    if (prevState.archived) {
      sendJson(res, 403, { error: 'Esta caderneta está arquivada e não aceita alterações.' });
      return true;
    }
    const permCheck = validateStateMutationByPermissions(
      prevState.data,
      check.data,
      session.user.role,
      session.user.effectivePermissions,
    );
    if (!permCheck.ok) {
      sendJson(res, 403, { error: permCheck.error });
      return true;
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
        return true;
      }
      if (err?.message === 'LEDGER_NOT_FOUND') {
        sendJson(res, 404, { error: 'Caderneta não encontrada.' });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname === '/api/receipts' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canIssue =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.receiveInterest) ||
      Boolean(session.user.effectivePermissions?.editCapital);
    if (!canIssue) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para emitir comprovantes.' });
      return true;
    }

    const body = await readJsonBody(req, 32 * 1024);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const paymentRefKey = typeof body.paymentRefKey === 'string' ? body.paymentRefKey.trim() : '';
    if (!isValidReceiptCode(code)) {
      sendJson(res, 400, { error: 'Código do comprovante inválido.' });
      return true;
    }
    if (!paymentRefKey || paymentRefKey.length > 120) {
      sendJson(res, 400, { error: 'Referência do pagamento inválida.' });
      return true;
    }

    const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para emitir comprovante nesta caderneta.' });
      return true;
    }

    const payloadCheck = sanitizeReceiptPayload(body.payload);
    if (!payloadCheck.ok) {
      sendJson(res, 400, { error: payloadCheck.error });
      return true;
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
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname === '/api/receipts/revoke' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canRevoke =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.reverseInterest) ||
      Boolean(session.user.effectivePermissions?.editCapital);
    if (!canRevoke) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para revogar comprovantes.' });
      return true;
    }

    const body = await readJsonBody(req, 16 * 1024);
    const paymentRefKey = typeof body.paymentRefKey === 'string' ? body.paymentRefKey.trim() : '';
    if (!paymentRefKey || paymentRefKey.length > 120) {
      sendJson(res, 400, { error: 'Referência do pagamento inválida.' });
      return true;
    }
    const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para revogar comprovante nesta caderneta.' });
      return true;
    }

    const revokedCount = await db.revokeReceiptsByPaymentRef({ ledgerId, paymentRefKey });
    sendJson(res, 200, { ok: true, revokedCount });
    return true;
  }

  if (pathname === '/api/client-portals' && method === 'GET') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const clienteId = reqUrl.searchParams.get('clienteId')?.trim() ?? '';
    if (!clienteId) {
      sendJson(res, 400, { error: 'Cliente não informado.' });
      return true;
    }
    const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() ?? '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para acessar esta caderneta.' });
      return true;
    }
    const portal = await db.getActiveClientPortalForClient({ ledgerId, clienteId });
    sendJson(res, 200, { ok: true, portal });
    return true;
  }

  if (pathname === '/api/client-portals' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canManagePortal =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.receiveInterest) ||
      Boolean(session.user.effectivePermissions?.editCapital) ||
      Boolean(session.user.effectivePermissions?.printSheets);
    if (!canManagePortal) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para gerar links do Portal do Cliente.' });
      return true;
    }

    const body = await readJsonBody(req, 16 * 1024);
    const clienteId = typeof body.clienteId === 'string' ? body.clienteId.trim() : '';
    if (!clienteId || clienteId.length > 80) {
      sendJson(res, 400, { error: 'Cliente inválido.' });
      return true;
    }

    const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para acessar esta caderneta.' });
      return true;
    }

    let ledgerState;
    try {
      ledgerState = await db.getLedgerState(ledgerId);
    } catch (err) {
      if (err?.message === 'LEDGER_NOT_FOUND') {
        sendJson(res, 404, { error: 'Caderneta não encontrada.' });
        return true;
      }
      throw err;
    }
    const clienteExists = (ledgerState.data?.clientes ?? []).some((c) => c.id === clienteId);
    if (!clienteExists) {
      sendJson(res, 404, { error: 'Cliente não encontrado nesta caderneta.' });
      return true;
    }

    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    if (rawToken && !isValidPortalToken(rawToken)) {
      sendJson(res, 400, { error: 'Token do portal inválido.' });
      return true;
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
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname === '/api/client-portals/revoke' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canRevokePortal =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.receiveInterest) ||
      Boolean(session.user.effectivePermissions?.editCapital) ||
      Boolean(session.user.effectivePermissions?.editWhatsappConfig);
    if (!canRevokePortal) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para desativar links do portal.' });
      return true;
    }

    const body = await readJsonBody(req, 16 * 1024);
    const clienteId = typeof body.clienteId === 'string' ? body.clienteId.trim() : '';
    if (!clienteId || clienteId.length > 80) {
      sendJson(res, 400, { error: 'Cliente inválido.' });
      return true;
    }
    const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para esta caderneta.' });
      return true;
    }
    const revokedCount = await db.revokeClientPortal({ ledgerId, clienteId });
    sendJson(res, 200, { ok: true, revokedCount });
    return true;
  }

  if (pathname === '/api/documents' && method === 'GET') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const emprestimoId = reqUrl.searchParams.get('emprestimoId')?.trim() ?? '';
    if (!emprestimoId) {
      sendJson(res, 400, { error: 'Contrato não informado.' });
      return true;
    }
    const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() ?? '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para acessar documentos desta caderneta.' });
      return true;
    }
    const documents = await db.listLoanDocuments({ ledgerId, emprestimoId });
    sendJson(res, 200, { ok: true, documents });
    return true;
  }

  if (pathname === '/api/documents' && method === 'POST') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canUpload =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.createLoan) ||
      Boolean(session.user.effectivePermissions?.editCapital);
    if (!canUpload) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para anexar documentos.' });
      return true;
    }

    const body = await readJsonBody(req, 8 * 1024 * 1024);
    const emprestimoId = typeof body.emprestimoId === 'string' ? body.emprestimoId.trim() : '';
    const clienteId = typeof body.clienteId === 'string' ? body.clienteId.trim() : '';
    const docType = typeof body.docType === 'string' ? body.docType.trim() : 'termo_assinado';
    const rawBase64 = typeof body.contentBase64 === 'string' ? body.contentBase64.trim() : '';
    if (!emprestimoId || !clienteId) {
      sendJson(res, 400, { error: 'Informe o contrato e o cliente do documento.' });
      return true;
    }
    if (!VALID_DOC_TYPES.has(docType)) {
      sendJson(res, 400, { error: 'Tipo de documento inválido.' });
      return true;
    }
    if (!rawBase64) {
      sendJson(res, 400, { error: 'Arquivo vazio ou inválido.' });
      return true;
    }

    const requestedLedgerId = typeof body.ledgerId === 'string' ? body.ledgerId.trim() : '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId) {
      sendJson(res, 403, { error: 'Nenhuma caderneta vinculada.' });
      return true;
    }
    const allowed = await db.userCanAccessLedger(session.user, ledgerId);
    if (!allowed) {
      sendJson(res, 403, { error: 'Sem permissão para anexar documentos nesta caderneta.' });
      return true;
    }

    let ledgerState;
    try {
      ledgerState = await db.getLedgerState(ledgerId);
    } catch (err) {
      if (err?.message === 'LEDGER_NOT_FOUND') {
        sendJson(res, 404, { error: 'Caderneta não encontrada.' });
        return true;
      }
      throw err;
    }
    if (ledgerState.archived) {
      sendJson(res, 403, { error: 'Esta caderneta está arquivada e não aceita novos anexos.' });
      return true;
    }
    const loanExists = (ledgerState.data?.emprestimos ?? []).some(
      (e) => e.id === emprestimoId && e.clienteId === clienteId,
    );
    if (!loanExists) {
      sendJson(res, 404, { error: 'Contrato ou cliente não encontrados nesta caderneta.' });
      return true;
    }

    const cleanB64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    if (!buffer.length || buffer.length > MAX_DOCUMENT_BYTES) {
      sendJson(res, 400, { error: 'O arquivo deve ter entre 1 byte e 5 MB.' });
      return true;
    }

    const detectedMime = detectDocumentMimeType(buffer);
    if (!detectedMime) {
      sendJson(res, 400, {
        error: 'Formato não permitido. Envie apenas PDF, JPG, PNG ou WEBP válidos.',
      });
      return true;
    }

    const filename = sanitizeDocumentFilename(body.filename, detectedMime);
    const sha256 = sha256Hex(buffer);
    const id = `doc-${crypto.randomBytes(10).toString('hex')}`;
    const saved = await db.saveLoanDocument({
      id,
      ledgerId,
      emprestimoId,
      clienteId,
      docType,
      filename,
      mimeType: detectedMime,
      buffer,
      sha256,
      userId: session.user.id,
    });

    try {
      await db.addAuditLog({
        actorId: session.user.id,
        actorUsername: session.user.username,
        action: 'LOAN_DOCUMENT_UPLOADED',
        targetUsername: clienteId,
        details: {
          ledgerId,
          emprestimoId,
          documentId: saved.id,
          docType,
          filename,
          byteSize: saved.byteSize,
          sha256,
        },
      });
    } catch {
      // auditoria não bloqueia resposta
    }

    sendJson(res, 201, { ok: true, document: saved });
    return true;
  }

  if (pathname.startsWith('/api/documents/') && pathname.endsWith('/file') && method === 'GET') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const documentId = pathname.slice('/api/documents/'.length, -'/file'.length).trim();
    if (!documentId || documentId.includes('/')) {
      sendJson(res, 400, { error: 'Documento inválido.' });
      return true;
    }
    const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() ?? '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId || !(await db.userCanAccessLedger(session.user, ledgerId))) {
      sendJson(res, 403, { error: 'Sem permissão para acessar este documento.' });
      return true;
    }
    const found = await db.getLoanDocumentFile({ ledgerId, documentId });
    if (!found) {
      sendJson(res, 404, { error: 'Documento não encontrado.' });
      return true;
    }
    const forceDownload = reqUrl.searchParams.get('download') === '1';
    const disposition = forceDownload ? 'attachment' : 'inline';
    res.writeHead(200, {
      'Content-Type': found.meta.mimeType,
      'Content-Length': String(found.buffer.length),
      'Content-Disposition': `${disposition}; filename="${found.meta.filename}"`,
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    });
    res.end(found.buffer);
    return true;
  }

  if (pathname.startsWith('/api/documents/') && method === 'DELETE') {
    const session = await requireSession(req, res, { db, dbReady });
    if (!session) return true;
    const canDelete =
      session.user.role === 'admin' ||
      Boolean(session.user.effectivePermissions?.editCapital) ||
      Boolean(session.user.effectivePermissions?.deleteRecords);
    if (!canDelete) {
      sendJson(res, 403, { error: 'Seu perfil não tem permissão para excluir documentos.' });
      return true;
    }
    const documentId = pathname.slice('/api/documents/'.length).trim();
    if (!documentId || documentId.includes('/')) {
      sendJson(res, 400, { error: 'Documento inválido.' });
      return true;
    }
    const requestedLedgerId = reqUrl.searchParams.get('ledgerId')?.trim() ?? '';
    const ledgerId = requestedLedgerId || (await db.getDefaultLedgerIdForUser(session.user));
    if (!ledgerId || !(await db.userCanAccessLedger(session.user, ledgerId))) {
      sendJson(res, 403, { error: 'Sem permissão para excluir este documento.' });
      return true;
    }
    const removed = await db.deleteLoanDocument({ ledgerId, documentId });
    if (!removed) {
      sendJson(res, 404, { error: 'Documento não encontrado.' });
      return true;
    }
    try {
      await db.addAuditLog({
        actorId: session.user.id,
        actorUsername: session.user.username,
        action: 'LOAN_DOCUMENT_DELETED',
        targetUsername: removed.clienteId,
        details: {
          ledgerId,
          emprestimoId: removed.emprestimoId,
          documentId: removed.id,
          filename: removed.filename,
          sha256: removed.sha256,
        },
      });
    } catch {
      // ignora erro de auditoria
    }
    sendJson(res, 200, { ok: true, removed });
    return true;
  }

  return false;
}
