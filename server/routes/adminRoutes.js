import { hashSecret, MAX_SECRET_LENGTH } from '../auth.js';
import { createInitialAppData } from '../db.js';
import {
  isValidRole,
  isValidUserStatus,
  ROLE_METADATA,
  sanitizeCustomPermissions,
} from '../../shared/permissions.mjs';
import { validateCaixaFacilData, validateFullBackupV2 } from '../../shared/validateData.mjs';
import { computeLedgerSummaryForMonth } from '../../shared/ledgerSummary.mjs';
import { readJsonBody, requireSession, sendJson } from '../httpUtils.js';

/**
 * Rotas exclusivas do administrador: equipe, cadernetas, auditoria e backup v2.
 */
export async function handleAdminRoutes(ctx) {
  const { req, res, reqUrl, pathname, method, db, dbReady } = ctx;

  if (!pathname.startsWith('/api/admin/')) {
    return false;
  }

  const session = await requireSession(req, res, { db, dbReady, requireAdmin: true });
  if (!session) return true;

  if (pathname === '/api/admin/users' && method === 'GET') {
    const users = await db.listUsers();
    sendJson(res, 200, { users, currentUserId: session.user.id });
    return true;
  }

  if (pathname === '/api/admin/audit' && method === 'GET') {
    const logs = await db.listAuditLogs(200);
    sendJson(res, 200, { logs });
    return true;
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
      return true;
    }
    if (!isValidRole(role)) {
      sendJson(res, 400, { error: 'Nível de acesso inválido.' });
      return true;
    }
    if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
      sendJson(res, 400, {
        error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
      });
      return true;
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
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname.startsWith('/api/admin/users/') && method === 'PATCH') {
    const targetId = Number.parseInt(pathname.slice('/api/admin/users/'.length), 10);
    if (!Number.isFinite(targetId)) {
      sendJson(res, 400, { error: 'ID de usuário inválido.' });
      return true;
    }
    const body = await readJsonBody(req, 16 * 1024);
    if (body.role !== undefined && !isValidRole(body.role)) {
      sendJson(res, 400, { error: 'Nível de acesso inválido.' });
      return true;
    }
    if (body.status !== undefined && !isValidUserStatus(body.status)) {
      sendJson(res, 400, { error: 'Status de conta inválido.' });
      return true;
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
        return true;
      }
      if (err?.message === 'CANNOT_SUSPEND_SELF') {
        sendJson(res, 400, { error: 'Você não pode suspender a sua própria conta.' });
        return true;
      }
      if (err?.message === 'CANNOT_DEMOTE_SELF') {
        sendJson(res, 400, { error: 'Você não pode rebaixar o seu próprio nível de administrador.' });
        return true;
      }
      if (err?.message === 'LAST_ADMIN_PROTECTED') {
        sendJson(res, 400, {
          error: 'É obrigatório manter pelo menos um administrador ativo no sistema.',
        });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname.endsWith('/reset-password') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
    const rawId = pathname.slice('/api/admin/users/'.length, -'/reset-password'.length);
    const targetId = Number.parseInt(rawId, 10);
    if (!Number.isFinite(targetId)) {
      sendJson(res, 400, { error: 'ID de usuário inválido.' });
      return true;
    }
    const body = await readJsonBody(req, 16 * 1024);
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 6 || password.length > MAX_SECRET_LENGTH) {
      sendJson(res, 400, {
        error: `A senha deve ter entre 6 e ${MAX_SECRET_LENGTH} caracteres.`,
      });
      return true;
    }
    const target = await db.findUserById(targetId);
    if (!target) {
      sendJson(res, 404, { error: 'Usuário não encontrado.' });
      return true;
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
    return true;
  }

  if (pathname.endsWith('/clear-pin') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
    const rawId = pathname.slice('/api/admin/users/'.length, -'/clear-pin'.length);
    const targetId = Number.parseInt(rawId, 10);
    if (!Number.isFinite(targetId)) {
      sendJson(res, 400, { error: 'ID de usuário inválido.' });
      return true;
    }
    const target = await db.findUserById(targetId);
    if (!target) {
      sendJson(res, 404, { error: 'Usuário não encontrado.' });
      return true;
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
    return true;
  }

  if (pathname.endsWith('/revoke-sessions') && pathname.startsWith('/api/admin/users/') && method === 'POST') {
    const rawId = pathname.slice('/api/admin/users/'.length, -'/revoke-sessions'.length);
    const targetId = Number.parseInt(rawId, 10);
    if (!Number.isFinite(targetId)) {
      sendJson(res, 400, { error: 'ID de usuário inválido.' });
      return true;
    }
    const target = await db.findUserById(targetId);
    if (!target) {
      sendJson(res, 404, { error: 'Usuário não encontrado.' });
      return true;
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
    return true;
  }

  if (pathname.startsWith('/api/admin/users/') && method === 'DELETE') {
    const targetId = Number.parseInt(pathname.slice('/api/admin/users/'.length), 10);
    if (!Number.isFinite(targetId)) {
      sendJson(res, 400, { error: 'ID de usuário inválido.' });
      return true;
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
        return true;
      }
      if (err?.message === 'LAST_ADMIN_PROTECTED' || err?.message === 'CANNOT_DELETE_ADMIN') {
        sendJson(res, 400, { error: 'É obrigatório manter pelo menos um administrador ativo no sistema.' });
        return true;
      }
      if (err?.message === 'NOT_FOUND') {
        sendJson(res, 404, { error: 'Usuário não encontrado.' });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname === '/api/admin/ledgers' && method === 'GET') {
    const includeArchived = reqUrl.searchParams.get('includeArchived') !== 'false';
    const ledgers = await db.listAllLedgers({ includeArchived });
    sendJson(res, 200, { ledgers });
    return true;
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
    return true;
  }

  if (pathname === '/api/admin/ledgers' && method === 'POST') {
    const body = await readJsonBody(req, 2 * 1024 * 1024);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 80) {
      sendJson(res, 400, { error: 'O nome da caderneta deve ter entre 2 e 80 caracteres.' });
      return true;
    }
    let ownerUserId = null;
    if (body.ownerUserId !== undefined && body.ownerUserId !== null && body.ownerUserId !== '') {
      const parsedOwner = Number(body.ownerUserId);
      if (!Number.isInteger(parsedOwner) || parsedOwner <= 0) {
        sendJson(res, 400, { error: 'Responsável inválido.' });
        return true;
      }
      ownerUserId = parsedOwner;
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
        return true;
      }
      throw err;
    }
    return true;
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
      return true;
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
        return true;
      }
      if (
        err?.message === 'CONTRACT_NOT_FOUND' ||
        err?.message === 'CLIENT_NOT_FOUND' ||
        err?.message === 'LEDGER_NOT_FOUND'
      ) {
        sendJson(res, 404, { error: 'Contrato ou caderneta não encontrados para transferência.' });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname.startsWith('/api/admin/ledgers/') && method === 'PATCH') {
    const ledgerId = pathname.slice('/api/admin/ledgers/'.length).trim();
    if (!ledgerId || ledgerId.includes('/')) {
      sendJson(res, 400, { error: 'Caderneta inválida.' });
      return true;
    }
    const body = await readJsonBody(req, 16 * 1024);
    let ownerUserId = body.ownerUserId;
    if (ownerUserId !== undefined && ownerUserId !== null && ownerUserId !== '') {
      const parsedOwner = Number(ownerUserId);
      if (!Number.isInteger(parsedOwner) || parsedOwner <= 0) {
        sendJson(res, 400, { error: 'Responsável inválido.' });
        return true;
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
        return true;
      }
      if (err?.message === 'INVALID_LEDGER_NAME') {
        sendJson(res, 400, { error: 'O nome da caderneta não pode ficar vazio.' });
        return true;
      }
      if (err?.message === 'LAST_ACTIVE_LEDGER_PROTECTED') {
        sendJson(res, 400, { error: 'É obrigatório manter pelo menos uma caderneta ativa.' });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (pathname.startsWith('/api/admin/ledgers/') && method === 'DELETE') {
    const ledgerId = pathname.slice('/api/admin/ledgers/'.length).trim();
    if (!ledgerId || ledgerId.includes('/')) {
      sendJson(res, 400, { error: 'Caderneta inválida.' });
      return true;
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
        return true;
      }
      if (err?.message === 'LAST_LEDGER_PROTECTED') {
        sendJson(res, 400, { error: 'Não é possível excluir a única caderneta do sistema.' });
        return true;
      }
      throw err;
    }
    return true;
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
    return true;
  }

  if (pathname === '/api/admin/backup/full' && method === 'POST') {
    const body = await readJsonBody(req, 10 * 1024 * 1024);
    const check = validateFullBackupV2(body);
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return true;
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
    return true;
  }

  if (pathname === '/api/admin/state/replace' && method === 'POST') {
    const body = await readJsonBody(req);
    const check = validateCaixaFacilData(body?.data);
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return true;
    }
    const requestedLedgerId =
      reqUrl.searchParams.get('ledgerId')?.trim() ||
      (typeof body?.ledgerId === 'string' ? body.ledgerId.trim() : '') ||
      (await db.getDefaultLedgerIdForUser(session.user));
    if (!requestedLedgerId) {
      sendJson(res, 400, { error: 'Nenhuma caderneta selecionada.' });
      return true;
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
        return true;
      }
      throw err;
    }
    return true;
  }

  sendJson(res, 404, { error: 'Rota administrativa não encontrada.' });
  return true;
}
