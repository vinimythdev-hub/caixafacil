import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  hashSecret,
  RateLimiter,
  signPortalCookieValue,
  signSessionToken,
  verifyPortalCookieValue,
  verifySecret,
  verifySessionToken,
} from './auth.js';
import {
  resolveEffectivePermissions,
  validateStateMutationByPermissions,
} from '../shared/permissions.mjs';
import { createDatabase, createInitialAppData } from './db.js';
import { renderPublicReceiptPage, sanitizeReceiptPayload } from './receiptHtml.js';
import {
  generatePixPayloadForPortal,
  renderClientPortalPage,
  renderPortalVerifyPage,
} from './portalHtml.js';
import { crc16ccitt } from '../shared/pixBrCode.mjs';
import { detectDocumentMimeType, sanitizeDocumentFilename, sha256Hex } from './documentUtils.js';
import { validateCaixaFacilData, validateFullBackupV2 } from '../shared/validateData.mjs';
import { extractOperationalAuditEvents } from '../shared/operationalAudit.mjs';
import { computeLedgerSummaryForMonth } from '../shared/ledgerSummary.mjs';

describe('Autenticação, revogação de sessão, rate limit e persistência', () => {
  it('gera e verifica senha/PIN com scrypt assíncrono e limita tamanho máximo', async () => {
    const hash = await hashSecret('minhaSenha123');
    expect(await verifySecret('minhaSenha123', hash)).toBe(true);
    expect(await verifySecret('errada', hash)).toBe(false);
    expect(await verifySecret('a'.repeat(200), hash)).toBe(false);
    await expect(hashSecret('a'.repeat(200))).rejects.toThrow('SECRET_LENGTH_INVALID');

    const secret = 'segredo-teste-32-bytes-minimo-aqui';
    const token = signSessionToken({ userId: 1, username: 'raimundo', sv: 3, pinOk: true }, secret);
    const decoded = verifySessionToken(token, secret);
    expect(decoded?.userId).toBe(1);
    expect(decoded?.sv).toBe(3);
    expect(decoded?.pinOk).toBe(true);
    expect(verifySessionToken(`${token}x`, secret)).toBeNull();
  });

  it('bloqueia tentativas excessivas no RateLimiter e limpa após sucesso', () => {
    const limiter = new RateLimiter({ maxAttempts: 3, windowMs: 60_000 });
    expect(limiter.check('ip:user').allowed).toBe(true);
    limiter.recordFailure('ip:user');
    limiter.recordFailure('ip:user');
    expect(limiter.check('ip:user').allowed).toBe(true);
    limiter.recordFailure('ip:user');
    expect(limiter.check('ip:user').allowed).toBe(false);
    limiter.reset('ip:user');
    expect(limiter.check('ip:user').allowed).toBe(true);
  });

  it('revoga sessões via bumpSessionVersion, protege PIN no servidor e persiste dados', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-db-'));
    const origDbUrl = process.env.DATABASE_URL;
    const origSetup = process.env.SETUP_TOKEN;
    delete process.env.DATABASE_URL;
    process.env.SETUP_TOKEN = 'TESTCODE';

    try {
      const db = createDatabase({ rootDir: tmpDir });
      await db.init();
      expect(db.getStorageMode()).toBe('local-file');
      expect(db.getSetupToken()).toBe('TESTCODE');
      expect(await db.hasAnyUser()).toBe(false);

      const user = await db.createInitialUser('raimundo', await hashSecret('123456'), createInitialAppData());
      expect(user.username).toBe('raimundo');
      expect(user.role).toBe('admin');
      expect(user.session_version).toBe(1);
      expect(await db.hasAnyUser()).toBe(true);

      await expect(
        db.createInitialUser('outro', await hashSecret('123456'), createInitialAppData()),
      ).rejects.toThrow('ALREADY_INITIALIZED');

      const op = await db.createOperatorUser('operador', await hashSecret('654321'));
      expect(op.role).toBe('user');
      expect((await db.listUsers()).map((u) => `${u.username}:${u.role}`)).toEqual([
        'raimundo:admin',
        'operador:user',
      ]);
      await expect(db.deleteOperatorUser(user.id)).rejects.toThrow('CANNOT_DELETE_ADMIN');
      await db.deleteOperatorUser(op.id);
      expect(await db.listUsers()).toHaveLength(1);

      const svAfterLogout = await db.bumpSessionVersion(user.id);
      expect(svAfterLogout).toBe(2);

      const svAfterPwChange = await db.updateUserPassword(user.id, await hashSecret('novaSenha123'));
      expect(svAfterPwChange).toBe(3);

      await db.updateUserPinHash(user.id, await hashSecret('4321'));
      const reloadedUser = await db.findUserById(user.id);
      expect(reloadedUser.session_version).toBe(3);
      expect(await verifySecret('4321', reloadedUser.pin_hash)).toBe(true);

      const state1 = await db.getState();
      expect(state1.revision).toBe(1);
      const updated = {
        ...state1.data,
        clientes: [{ id: 'c1', nome: 'Luciana', telefone: '11999990000', criadoEm: '2026-01-01T00:00:00.000Z' }],
      };
      const saved = await db.saveState(updated);
      expect(saved.revision).toBe(2);

      const state2 = await db.getState();
      expect(state2.data.clientes).toHaveLength(1);
      await db.close();

      // Reabrir com ADMIN_USER/ADMIN_PASSWORD: cria 'admin', rebaixa 'raimundo' para 'user' e preserva os dados
      process.env.ADMIN_USER = 'admin';
      process.env.ADMIN_PASSWORD = 'adminPassTemp123';
      const db2 = createDatabase({ rootDir: tmpDir });
      await db2.init();
      const usersAfterEnv = await db2.listUsers();
      expect(usersAfterEnv.map((u) => `${u.username}:${u.role}`)).toEqual([
        'admin:admin',
        'raimundo:user',
      ]);
      const adminRow = await db2.findUserByUsername('admin');
      expect(await verifySecret('adminPassTemp123', adminRow.password_hash)).toBe(true);
      const preservedState = await db2.getState();
      expect(preservedState.data.clientes).toHaveLength(1);
      expect(preservedState.data.clientes[0].nome).toBe('Luciana');
      await db2.close();
    } finally {
      delete process.env.ADMIN_USER;
      delete process.env.ADMIN_PASSWORD;
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      if (origSetup !== undefined) process.env.SETUP_TOKEN = origSetup;
      else delete process.env.SETUP_TOKEN;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('valida mutações de estado por nível de acesso e permissões granulares', () => {
    const base = createInitialAppData();
    const cli = { id: 'c1', nome: 'Luciana', telefone: '11999990000', criadoEm: '2026-01-01T00:00:00.000Z' };
    const emp = {
      id: 'e1',
      clienteId: 'c1',
      diaVencimento: 5,
      valorEmprestado: 100000,
      juroMensalValor: 20000,
      taxaMensalPercent: 20,
      dataInicio: '2026-01-05',
      status: 'ativo',
      pagamentosJuros: [],
      movimentosCapital: [],
    };
    const withLoan = { ...base, clientes: [cli], emprestimos: [emp] };
    const withPayment = {
      ...withLoan,
      emprestimos: [
        {
          ...emp,
          pagamentosJuros: [
            {
              id: 'pg1',
              competencia: '2026-02',
              valorPago: 20000,
              dataPagamento: '2026-02-05',
              formaPagamento: 'Pix',
            },
          ],
        },
      ],
    };

    // Viewer não pode cadastrar empréstimo, receber juro nem alterar config
    expect(validateStateMutationByPermissions(base, withLoan, 'viewer').ok).toBe(false);
    expect(validateStateMutationByPermissions(withLoan, withPayment, 'viewer').ok).toBe(false);
    expect(
      validateStateMutationByPermissions(base, { ...base, reservaCaixaLivre: 5000 }, 'viewer').ok,
    ).toBe(false);

    // Operador padrão pode criar empréstimo e receber/estornar juro, mas não excluir nem registrar backup
    expect(validateStateMutationByPermissions(base, withLoan, 'user').ok).toBe(true);
    expect(validateStateMutationByPermissions(withLoan, withPayment, 'user').ok).toBe(true);
    expect(validateStateMutationByPermissions(withPayment, withLoan, 'user').ok).toBe(true);
    expect(validateStateMutationByPermissions(withLoan, base, 'user').ok).toBe(false);
    expect(
      validateStateMutationByPermissions(base, { ...base, ultimoBackupEm: '2026-12-16T00:00:00.000Z' }, 'user').ok,
    ).toBe(false);

    // Permissão granular customizada libera deleteRecords para operador específico
    const customUser = resolveEffectivePermissions('user', { deleteRecords: true });
    expect(validateStateMutationByPermissions(withLoan, base, 'user', customUser).ok).toBe(true);
    expect(validateStateMutationByPermissions(withLoan, base, 'manager').ok).toBe(true);
  });

  it('gerencia níveis, suspensão, auditoria, proteção anti-lockout e preservação de estado ao apagar usuário', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-rbac-'));
    const origDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const db = createDatabase({ rootDir: tmpDir });
      await db.init();
      const admin1 = await db.createInitialUser('admin', await hashSecret('123456'), {
        ...createInitialAppData(),
        clientes: [{ id: 'c1', nome: 'Denilso', telefone: '11988887777', criadoEm: '2026-01-01T00:00:00.000Z' }],
      });
      const ger = await db.createUser({
        username: 'gerente',
        displayName: 'Carlos Gerente',
        passwordHash: await hashSecret('654321'),
        role: 'manager',
      });
      expect(ger.role).toBe('manager');
      expect(ger.permissions.manageBackups).toBe(true);

      // Proteções anti-lockout
      await expect(
        db.updateUserAccess(admin1.id, { actorId: admin1.id, status: 'suspended' }),
      ).rejects.toThrow('CANNOT_SUSPEND_SELF');
      await expect(
        db.updateUserAccess(admin1.id, { actorId: admin1.id, role: 'user' }),
      ).rejects.toThrow('CANNOT_DEMOTE_SELF');
      await expect(db.deleteUserByAdmin(admin1.id, admin1.id)).rejects.toThrow('CANNOT_DELETE_SELF');

      // Promover gerente para admin e testar suspensão + auditoria + exclusão preservando estado
      const { after: gerAdmin } = await db.updateUserAccess(ger.id, {
        actorId: admin1.id,
        role: 'admin',
      });
      expect(gerAdmin.role).toBe('admin');

      await db.addAuditLog({
        actorId: admin1.id,
        actorUsername: 'admin',
        action: 'USER_UPDATED',
        targetUsername: 'gerente',
        details: { toRole: 'Administrador' },
      });
      const logs = await db.listAuditLogs(20);
      expect(logs).toHaveLength(1);
      expect(logs[0].targetUsername).toBe('gerente');

      // Apagar o primeiro admin (agora que gerente também é admin ativo) deve preservar cf_state intacto!
      await db.deleteUserByAdmin(admin1.id, gerAdmin.id);
      const stateAfterAdminDelete = await db.getState();
      expect(stateAfterAdminDelete.data.clientes).toHaveLength(1);
      expect(stateAfterAdminDelete.data.clientes[0].nome).toBe('Denilso');

      // Agora restando apenas 1 admin ativo, não permite rebaixar, suspender nem apagar
      await expect(
        db.updateUserAccess(gerAdmin.id, { actorId: null, role: 'viewer' }),
      ).rejects.toThrow('LAST_ADMIN_PROTECTED');
      await expect(db.deleteUserByAdmin(gerAdmin.id, null)).rejects.toThrow('LAST_ADMIN_PROTECTED');

      await db.close();
    } finally {
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migra cf_state legado para Caderneta de Raimundo, isola usuários, protege revisão, transfere contrato e restaura backup v2', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-ledgers-'));
    const origDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      // 1. Simular banco legado pré-cadernetas com usuário "raimundo" e dados em data/db.json
      const dataDir = path.join(tmpDir, 'data');
      fs.mkdirSync(dataDir, { recursive: true });
      const legacyClient = {
        id: 'cli_legacy_1',
        nome: 'Luciana Legado',
        telefone: '11999991111',
        criadoEm: '2026-01-01T00:00:00.000Z',
      };
      const legacyLoan = {
        id: 'emp_legacy_1',
        clienteId: 'cli_legacy_1',
        diaVencimento: 10,
        valorEmprestado: 500000,
        juroMensalValor: 50000,
        taxaMensalPercent: 10,
        dataInicio: '2026-01-10',
        status: 'ativo',
        pagamentosJuros: [
          {
            id: 'pg_leg_1',
            competencia: '2026-12',
            valorPago: 50000,
            dataPagamento: '2026-12-10',
            formaPagamento: 'Pix',
          },
        ],
        movimentosCapital: [
          {
            id: 'mov_leg_1',
            tipo: 'inicial',
            data: '2026-01-10',
            valorMovimento: 500000,
            capitalAntes: 0,
            capitalDepois: 500000,
            juroMensalAntes: 0,
            juroMensalDepois: 50000,
          },
        ],
      };

      fs.writeFileSync(
        path.join(dataDir, 'caixafacil-db.json'),
        JSON.stringify({
          sessionSecret: 'segredo-teste-migracao',
          users: [
            {
              id: 1,
              username: 'admin',
              display_name: 'Administrador',
              password_hash: await hashSecret('84170734'),
              role: 'admin',
              status: 'active',
              permissions: null,
              session_version: 1,
              pin_hash: null,
              created_at: '2026-01-01T00:00:00.000Z',
            },
            {
              id: 2,
              username: 'raimundo',
              display_name: 'Raimundo',
              password_hash: await hashSecret('123456'),
              role: 'user',
              status: 'active',
              permissions: null,
              session_version: 1,
              pin_hash: null,
              created_at: '2026-01-01T00:00:00.000Z',
            },
          ],
          states: {
            '1': {
              data: {
                ...createInitialAppData(),
                clientes: [legacyClient],
                emprestimos: [legacyLoan],
              },
              revision: 4,
              updated_at: '2026-02-01T00:00:00.000Z',
            },
          },
        }),
      );

      const db = createDatabase({ rootDir: tmpDir });
      await db.init();

      const allLedgers = await db.listAllLedgers({ includeArchived: true });
      expect(allLedgers).toHaveLength(1);
      expect(allLedgers[0].name).toBe('Caderneta de Raimundo');
      const raimundoLedgerId = allLedgers[0].id;

      const adminUser = await db.findUserByUsername('admin');
      const raimundoUser = await db.findUserByUsername('raimundo');
      expect(await db.userCanAccessLedger(adminUser, raimundoLedgerId)).toBe(true);
      expect(await db.userCanAccessLedger(raimundoUser, raimundoLedgerId)).toBe(true);

      const migratedState = await db.getLedgerState(raimundoLedgerId);
      expect(migratedState.data.clientes).toHaveLength(1);
      expect(migratedState.data.clientes[0].nome).toBe('Luciana Legado');
      expect(migratedState.data.emprestimos).toHaveLength(1);

      // 2. Criar novo cobrador com caderneta própria e verificar isolamento estrito
      const joao = await db.createUser({
        username: 'joao',
        displayName: 'João Cobrador',
        passwordHash: await hashSecret('654321'),
        role: 'user',
        createPersonalLedger: true,
      });
      expect(joao.ledgerIds).toHaveLength(1);
      const joaoLedgerId = joao.ledgerIds[0];
      expect(joaoLedgerId).not.toBe(raimundoLedgerId);

      const joaoUser = await db.findUserByUsername('joao');
      expect(await db.userCanAccessLedger(joaoUser, joaoLedgerId)).toBe(true);
      expect(await db.userCanAccessLedger(joaoUser, raimundoLedgerId)).toBe(false);
      expect(await db.userCanAccessLedger(raimundoUser, joaoLedgerId)).toBe(false);
      expect(await db.userCanAccessLedger(adminUser, joaoLedgerId)).toBe(true);

      // 3. Concorrência otimista (expectedRevision -> REVISION_CONFLICT)
      const beforeSave = await db.getLedgerState(raimundoLedgerId);
      const savedOk = await db.saveLedgerState(
        raimundoLedgerId,
        { ...beforeSave.data, reservaCaixaLivre: 120000 },
        { expectedRevision: beforeSave.revision },
      );
      expect(savedOk.revision).toBe(beforeSave.revision + 1);

      await expect(
        db.saveLedgerState(
          raimundoLedgerId,
          { ...beforeSave.data, reservaCaixaLivre: 999999 },
          { expectedRevision: beforeSave.revision },
        ),
      ).rejects.toThrow('REVISION_CONFLICT');

      // 4. Resumo consolidado por mês antes da transferência
      const resumoRaimundo = computeLedgerSummaryForMonth(
        (await db.getLedgerState(raimundoLedgerId)).data,
        '2026-12',
        '2026-12-15',
      );
      expect(resumoRaimundo.totalEmprestado).toBe(500000);
      expect(resumoRaimundo.jurosRecebidosMes).toBe(50000);

      // 5. Transferir contrato da Caderneta de Raimundo -> Caderneta de João
      const transferRes = await db.transferContractBetweenLedgers({
        sourceLedgerId: raimundoLedgerId,
        targetLedgerId: joaoLedgerId,
        emprestimoId: 'emp_legacy_1',
      });
      expect(transferRes.clienteNome).toBe('Luciana Legado');
      expect((await db.getLedgerState(raimundoLedgerId)).data.emprestimos).toHaveLength(0);
      const joaoAfterTransfer = await db.getLedgerState(joaoLedgerId);
      expect(joaoAfterTransfer.data.emprestimos).toHaveLength(1);
      expect(joaoAfterTransfer.data.clientes).toHaveLength(1);
      expect(joaoAfterTransfer.data.emprestimos[0].pagamentosJuros).toHaveLength(1);

      // 6. Backup completo v2 + validação + restauração
      const allWithData = await db.getAllLedgersWithData();
      const backupPayload = {
        version: 2,
        app: 'CaixaFacil',
        exportedAt: new Date().toISOString(),
        ledgers: allWithData.map((l) => ({
          id: l.id,
          name: l.name,
          ownerUsername: l.ownerUsername,
          archived: l.archived,
          data: l.data,
        })),
      };
      const checkV2 = validateFullBackupV2(backupPayload);
      expect(checkV2.ok).toBe(true);
      await db.deleteLedger(joaoLedgerId);
      expect(await db.listAllLedgers({ includeArchived: true })).toHaveLength(1);

      if (checkV2.ok) {
        await db.restoreAllLedgersBackup(checkV2.backup);
      }
      const restoredLedgers = await db.listAllLedgers({ includeArchived: true });
      expect(restoredLedgers).toHaveLength(2);
      expect((await db.getLedgerState(joaoLedgerId)).data.emprestimos).toHaveLength(1);

      await db.close();
    } finally {
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('valida dívida sem juros (divida_fixa), permissões de pagamento/estorno e resumo sem inflar juros', () => {
    const baseData = {
      ...createInitialAppData(),
      clientes: [{ id: 'c_fix', nome: 'Marcos', telefone: '11988880000', criadoEm: '2026-12-01T00:00:00.000Z' }],
      emprestimos: [
        {
          id: 'e_fix',
          clienteId: 'c_fix',
          modalidade: 'divida_fixa',
          diaVencimento: 16,
          valorEmprestado: 2000000,
          valorOriginalDivida: 2000000,
          juroMensalValor: 999, // deve ser zerado automaticamente na validação
          taxaMensalPercent: 10,
          dataInicio: '2026-12-01',
          dataVencimentoCombinada: '2026-12-20',
          status: 'ativo',
          pagamentosJuros: [],
          movimentosCapital: [
            {
              id: 'm_ini',
              tipo: 'inicial',
              data: '2026-12-01',
              valorMovimento: 2000000,
              capitalAntes: 0,
              capitalDepois: 2000000,
              juroMensalAntes: 0,
              juroMensalDepois: 0,
            },
          ],
        },
      ],
    };

    const checked = validateCaixaFacilData(baseData);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.data.emprestimos[0].juroMensalValor).toBe(0);
    expect(checked.data.emprestimos[0].taxaMensalPercent).toBe(0);
    expect(checked.data.emprestimos[0].valorOriginalDivida).toBe(2000000);

    const summary = computeLedgerSummaryForMonth(checked.data, '2026-12', '2026-12-16');
    expect(summary.totalEmprestado).toBe(2000000);
    expect(summary.jurosPrevistosMes).toBe(0);
    expect(summary.jurosRecebidosMes).toBe(0);
    expect(summary.jurosAtrasadosMes).toBe(0);

    const quitadoData = {
      ...checked.data,
      emprestimos: [
        {
          ...checked.data.emprestimos[0],
          status: 'quitado',
          dataQuitacao: '2026-12-16',
          valorEmprestado: 0,
          movimentosCapital: [
            ...checked.data.emprestimos[0].movimentosCapital,
            {
              id: 'm_quit',
              tipo: 'quitacao',
              data: '2026-12-16',
              valorMovimento: 2000000,
              capitalAntes: 2000000,
              capitalDepois: 0,
              juroMensalAntes: 0,
              juroMensalDepois: 0,
              observacao: 'Quitação total (Pix)',
            },
          ],
        },
      ],
    };

    // Viewer não pode quitar
    expect(validateStateMutationByPermissions(checked.data, quitadoData, 'viewer').ok).toBe(false);
    // Operador mesmo sem editCapital, com receiveInterest=true, pode dar baixa em dívida sem juros; e estornar com reverseInterest=true
    const onlyReceivePerms = resolveEffectivePermissions('viewer', { receiveInterest: true, reverseInterest: true });
    expect(validateStateMutationByPermissions(checked.data, quitadoData, 'viewer', onlyReceivePerms).ok).toBe(true);
    expect(validateStateMutationByPermissions(quitadoData, checked.data, 'viewer', onlyReceivePerms).ok).toBe(true);
  });

  it('persiste, reutiliza por idempotência, revoga comprovante ao desfazer e escapa HTML na página pública', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-receipt-db-'));
    const origDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const db = createDatabase({ rootDir: tmpDir });
      await db.init();
      const admin = await db.createInitialUser('admin', await hashSecret('123456'), createInitialAppData());
      const ledgerId = await db.getDefaultLedgerIdForUser(admin);
      expect(ledgerId).toBeTruthy();

      const sanitized = sanitizeReceiptPayload({
        id: 'pg-1',
        tipo: 'juro_mensal',
        ledgerName: 'Caderneta <Admin>',
        clienteNome: 'Luciana <script>alert(1)</script>',
        clienteTelefone: '11999991111', // deve ser descartado da carga pública!
        valorPagoCents: 140000,
        competenciaLabel: 'Dezembro de 2026',
        dataPagamentoISO: '2026-12-16',
        formaPagamento: 'Pix',
      });
      expect(sanitized.ok).toBe(true);
      if (!sanitized.ok) return;
      expect(sanitized.payload).not.toHaveProperty('clienteTelefone');

      const first = await db.createOrReuseReceipt({
        code: 'AbCdEfGhIjKlMnOpQrStUv',
        ledgerId,
        paymentRefKey: 'emp:e1:pg:2026-12',
        payload: sanitized.payload,
        userId: admin.id,
      });
      expect(first.reused).toBe(false);
      expect(first.receipt.status).toBe('active');

      // Reemissão para o mesmo pagamento retorna o mesmo código (idempotência)
      const second = await db.createOrReuseReceipt({
        code: 'ZzYyXxWwVvUuTtSsRrQqPp',
        ledgerId,
        paymentRefKey: 'emp:e1:pg:2026-12',
        payload: sanitized.payload,
        userId: admin.id,
      });
      expect(second.reused).toBe(true);
      expect(second.receipt.code).toBe('AbCdEfGhIjKlMnOpQrStUv');

      // Conflito de código em referência diferente deve ser bloqueado
      await expect(
        db.createOrReuseReceipt({
          code: 'AbCdEfGhIjKlMnOpQrStUv',
          ledgerId,
          paymentRefKey: 'emp:e2:pg:2026-12',
          payload: sanitized.payload,
          userId: admin.id,
        }),
      ).rejects.toThrow('RECEIPT_CODE_CONFLICT');

      const htmlActive = renderPublicReceiptPage(first.receipt);
      expect(htmlActive).toContain('JURO MENSAL PAGO');
      expect(htmlActive).not.toContain('<script>alert(1)</script>');
      expect(htmlActive).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

      // Revogação ao desfazer pagamento
      const revokedCount = await db.revokeReceiptsByPaymentRef({
        ledgerId,
        paymentRefKey: 'emp:e1:pg:2026-12',
      });
      expect(revokedCount).toBe(1);

      const loadedRevoked = await db.getReceiptByCode('AbCdEfGhIjKlMnOpQrStUv');
      expect(loadedRevoked.status).toBe('revoked');
      const htmlRevoked = renderPublicReceiptPage(loadedRevoked);
      expect(htmlRevoked).toContain('COMPROVANTE CANCELADO / ESTORNADO');

      await db.close();
    } finally {
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('cria, reutiliza, rotaciona e isola Portal do Cliente com cookie HMAC, QR Code Pix e proteção XSS', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-portal-db-'));
    const origDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const db = createDatabase({ rootDir: tmpDir });
      await db.init();
      const admin = await db.createInitialUser('admin', await hashSecret('123456'), {
        ...createInitialAppData(),
        reservaCaixaLivre: 999000,
        pixConfig: {
          enabled: true,
          tipoChave: 'cpf',
          chave: '52998224725',
          nomeRecebedor: 'Raimundo Silva',
          cidade: 'Sao Paulo',
          whatsappConfirmacao: '11988887777',
          exigirUltimos4Digitos: true,
        },
        clientes: [
          {
            id: 'cli_a',
            nome: 'Luciana <script>xss</script>',
            telefone: '11999991234',
            observacoes: 'Nota interna super secreta',
            criadoEm: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'cli_b',
            nome: 'Outro Cliente Confidencial',
            telefone: '11977776666',
            criadoEm: '2026-01-01T00:00:00.000Z',
          },
        ],
        emprestimos: [
          {
            id: 'emp_a_juros',
            clienteId: 'cli_a',
            modalidade: 'juros_mensais',
            diaVencimento: 10,
            valorEmprestado: 700000,
            juroMensalValor: 140000,
            taxaMensalPercent: 20,
            dataInicio: '2026-01-10',
            observacoes: 'Obs privada contrato A',
            status: 'ativo',
            pagamentosJuros: [
              {
                id: 'pg_a1',
                competencia: '2026-11',
                valorPago: 140000,
                dataPagamento: '2026-11-10',
                formaPagamento: 'Pix',
              },
            ],
            movimentosCapital: [],
          },
          {
            id: 'emp_a_fixa',
            clienteId: 'cli_a',
            modalidade: 'divida_fixa',
            diaVencimento: 20,
            valorEmprestado: 1500000,
            valorOriginalDivida: 2000000,
            juroMensalValor: 0,
            taxaMensalPercent: 0,
            dataInicio: '2026-02-01',
            status: 'ativo',
            pagamentosJuros: [],
            movimentosCapital: [
              {
                id: 'mov_a_abat',
                tipo: 'abatimento',
                data: '2026-10-05',
                valorMovimento: 500000,
                capitalAntes: 2000000,
                capitalDepois: 1500000,
                juroMensalAntes: 0,
                juroMensalDepois: 0,
              },
            ],
          },
          {
            id: 'emp_b',
            clienteId: 'cli_b',
            diaVencimento: 15,
            valorEmprestado: 500000,
            juroMensalValor: 50000,
            taxaMensalPercent: 10,
            dataInicio: '2026-01-15',
            status: 'ativo',
            pagamentosJuros: [],
            movimentosCapital: [],
          },
        ],
      });
      const ledgerId = await db.getDefaultLedgerIdForUser(admin);
      expect(ledgerId).toBeTruthy();

      // Emitir um recibo ativo apenas para o pagamento de novembro da cli_a
      await db.createOrReuseReceipt({
        code: 'ReciboNovembroCliA01',
        ledgerId,
        paymentRefKey: 'emp:emp_a_juros:pg:2026-11',
        payload: {
          id: 'pg_a1',
          tipo: 'juro_mensal',
          clienteNome: 'Luciana',
          valorPagoCents: 140000,
          dataPagamentoISO: '2026-11-10',
          formaPagamento: 'Pix',
        },
        userId: admin.id,
      });

      // Criar portal + reuso idempotente
      const p1 = await db.createOrReuseClientPortal({
        token: 'PortalTokenCliA001',
        ledgerId,
        clienteId: 'cli_a',
        requirePhoneLast4: true,
        userId: admin.id,
      });
      expect(p1.reused).toBe(false);
      expect(p1.portal.status).toBe('active');

      const p2 = await db.createOrReuseClientPortal({
        token: 'OutroTokenNaoUsado01',
        ledgerId,
        clienteId: 'cli_a',
        requirePhoneLast4: true,
        userId: admin.id,
      });
      expect(p2.reused).toBe(true);
      expect(p2.portal.token).toBe('PortalTokenCliA001');

      // Cookie HMAC vinculado apenas ao token esperado
      const cookieVal = signPortalCookieValue('PortalTokenCliA001', db.getSessionSecret());
      expect(verifyPortalCookieValue(cookieVal, 'PortalTokenCliA001', db.getSessionSecret())).toBe(true);
      expect(verifyPortalCookieValue(cookieVal, 'PortalTokenCliB999', db.getSessionSecret())).toBe(false);

      // Contexto filtrado + validação XSS + isolamento de outros clientes/observações
      const ctx = await db.getClientPortalContext('PortalTokenCliA001', { touchAccess: true });
      expect(ctx).toBeTruthy();
      expect(ctx.emprestimos).toHaveLength(2);
      expect(ctx.portal.lastAccessedAt).toBeTruthy();

      const verifyHtml = renderPortalVerifyPage({
        token: 'PortalTokenCliA001',
        ledgerName: 'Caderneta',
        clienteNome: ctx.cliente.nome,
      });
      expect(verifyHtml).not.toContain('<script>xss</script>');
      expect(verifyHtml).toContain('&lt;script&gt;xss&lt;/script&gt;');
      expect(verifyHtml).not.toContain('7.000,00');

      const portalHtml = renderClientPortalPage(ctx, { now: new Date('2026-12-16T15:00:00Z') });
      expect(portalHtml).toContain('/r/ReciboNovembroCliA01');
      expect(portalHtml).not.toContain('Outro Cliente Confidencial');
      expect(portalHtml).not.toContain('Nota interna super secreta');
      expect(portalHtml).not.toContain('Obs privada contrato A');
      expect(portalHtml).not.toContain('9.990,00');
      expect(portalHtml).not.toContain('11999991234');
      expect(portalHtml).toContain('(**) *****-1234');
      expect(portalHtml).not.toContain('<script>xss</script>');

      // Geração Pix do servidor para juro do mês (R$ 1.400,00) e dívida parcial (R$ 500,00)
      const pixJuro = await generatePixPayloadForPortal({
        context: ctx,
        loanId: 'emp_a_juros',
        kind: 'juro',
        todayISO: '2026-12-16',
      });
      expect(pixJuro.ok).toBe(true);
      if (pixJuro.ok) {
        expect(pixJuro.pix.amountCents).toBe(140000);
        expect(pixJuro.pix.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
        expect(pixJuro.pix.brcode.slice(-4)).toBe(crc16ccitt(pixJuro.pix.brcode.slice(0, -4)));
        expect(pixJuro.pix.whatsappConfirmUrl).toContain('wa.me/5511988887777');
      }

      const pixParcialInvalido = await generatePixPayloadForPortal({
        context: ctx,
        loanId: 'emp_a_fixa',
        kind: 'parcial',
        requestedAmountCents: 99999999,
        todayISO: '2026-12-16',
      });
      expect(pixParcialInvalido.ok).toBe(false);

      const pixParcialValido = await generatePixPayloadForPortal({
        context: ctx,
        loanId: 'emp_a_fixa',
        kind: 'parcial',
        requestedAmountCents: 50000,
        todayISO: '2026-12-16',
      });
      expect(pixParcialValido.ok).toBe(true);
      if (pixParcialValido.ok) {
        expect(pixParcialValido.pix.amountCents).toBe(50000);
      }

      // Rotação revoga o token anterior e ativa o novo
      const rotated = await db.createOrReuseClientPortal({
        token: 'PortalTokenCliA002',
        ledgerId,
        clienteId: 'cli_a',
        requirePhoneLast4: false,
        userId: admin.id,
        rotate: true,
      });
      expect(rotated.reused).toBe(false);
      const oldCtx = await db.getClientPortalContext('PortalTokenCliA001');
      expect(oldCtx.portal.status).toBe('revoked');

      await db.close();
    } finally {
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('extrai auditoria operacional determinística e restringe metas/sócios sem editWhatsappConfig', () => {
    const base = {
      ...createInitialAppData(),
      clientes: [
        { id: 'c1', nome: 'Luciana', telefone: '11999991111', criadoEm: '2026-12-01T10:00:00.000Z' },
      ],
      emprestimos: [
        {
          id: 'e1',
          clienteId: 'c1',
          diaVencimento: 10,
          valorEmprestado: 500000,
          juroMensalValor: 100000,
          taxaMensalPercent: 20,
          dataInicio: '2026-12-01',
          status: 'ativo',
          pagamentosJuros: [],
          movimentosCapital: [
            {
              id: 'm-ini',
              tipo: 'inicial',
              data: '2026-12-01',
              valorMovimento: 500000,
              capitalAntes: 0,
              capitalDepois: 500000,
              juroMensalAntes: 0,
              juroMensalDepois: 100000,
            },
          ],
        },
      ],
    };

    const next = {
      ...base,
      metaMensalLucroCents: 300000,
      sociosAtivos: true,
      socios: [
        {
          id: 'soc-1',
          nome: 'Raimundo',
          capitalAportadoCents: 500000,
          ativo: true,
          criadoEm: '2026-12-01T00:00:00.000Z',
        },
      ],
      movimentosCaixa: [
        {
          id: 'cx-1',
          tipo: 'entrada',
          categoria: 'reforco_caixa',
          data: '2026-12-16',
          valorCents: 50000,
          descricao: 'Reforço de troco',
          criadoEm: '2026-12-16T10:00:00.000Z',
        },
      ],
      emprestimos: [
        {
          ...base.emprestimos[0],
          pagamentosJuros: [
            {
              id: 'pg-1',
              competencia: '2026-12',
              valorPago: 100000,
              dataPagamento: '2026-12-16',
              formaPagamento: 'Pix',
              codigoComprovante: 'e123 456 pix',
            },
          ],
        },
      ],
    };

    const checked = validateCaixaFacilData(next);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.data.emprestimos[0].pagamentosJuros[0].codigoComprovante).toBe('E123456PIX');

    // Operador padrão ('user') sem editWhatsappConfig não altera meta/sócios
    expect(validateStateMutationByPermissions(base, { ...base, metaMensalLucroCents: 300000 }, 'user').ok).toBe(false);
    expect(validateStateMutationByPermissions(base, { ...base, metaMensalLucroCents: 300000 }, 'manager').ok).toBe(true);

    const events = extractOperationalAuditEvents(base, checked.data, {
      ledgerId: 'cad-1',
      ledgerName: 'Caderneta Principal',
    });
    const actions = events.map((e) => e.action);
    expect(actions).toContain('PAYMENT_RECEIVED');
    expect(actions).toContain('MANUAL_CASH_ADDED');
    expect(actions).toContain('FINANCIAL_CONFIG_UPDATED');

    const pgEvent = events.find((e) => e.action === 'PAYMENT_RECEIVED');
    expect(pgEvent?.details.codigoComprovante).toBe('E123456PIX');
    expect(pgEvent?.details.clienteNome).toBe('Luciana');
  });

  it('valida magic bytes anti-XSS, persiste documentos com SHA-256 e valida CPF no estado', async () => {
    expect(detectDocumentMimeType(Buffer.from('<svg onload="alert(1)"></svg>'))).toBeNull();
    expect(detectDocumentMimeType(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    const pdfBuf = Buffer.from('%PDF-1.4\n%MockPDFContent\n');
    expect(detectDocumentMimeType(pdfBuf)).toBe('application/pdf');
    const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(detectDocumentMimeType(jpgBuf)).toBe('image/jpeg');
    expect(sanitizeDocumentFilename('../termo<script>.pdf', 'application/pdf')).toBe('.._termo_script_.pdf');

    const invalidCpfData = {
      ...createInitialAppData(),
      clientes: [{ id: 'c1', nome: 'Teste', cpf: '111.111.111-11', telefone: '11999991111', criadoEm: '2026-12-01T10:00:00.000Z' }],
    };
    expect(validateCaixaFacilData(invalidCpfData).ok).toBe(false);

    const validCpfData = {
      ...createInitialAppData(),
      clientes: [{ id: 'c1', nome: 'Teste', cpf: '529.982.247-25', telefone: '11999991111', criadoEm: '2026-12-01T10:00:00.000Z' }],
    };
    const checked = validateCaixaFacilData(validCpfData);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.data.clientes[0].cpf).toBe('52998224725');
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixafacil-docs-test-'));
    const origDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const db = createDatabase({ rootDir: tmpDir });
      await db.init();
      const admin = await db.createInitialUser('admin', await hashSecret('SenhaForte123!'), createInitialAppData());
      const ledgerId = await db.getDefaultLedgerIdForUser(admin);
      const hash = sha256Hex(pdfBuf);

      const saved = await db.saveLoanDocument({
        id: 'doc-teste-001',
        ledgerId,
        emprestimoId: 'emp-1',
        clienteId: 'cli-1',
        docType: 'termo_assinado',
        filename: 'termo_assinado.pdf',
        mimeType: 'application/pdf',
        buffer: pdfBuf,
        sha256: hash,
        userId: admin.id,
      });
      expect(saved.sha256).toBe(hash);
      expect(saved.byteSize).toBe(pdfBuf.length);

      const list = await db.listLoanDocuments({ ledgerId, emprestimoId: 'emp-1' });
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe('doc-teste-001');

      const fileRes = await db.getLoanDocumentFile({ ledgerId, documentId: 'doc-teste-001' });
      expect(fileRes?.buffer.equals(pdfBuf)).toBe(true);

      const deleted = await db.deleteLoanDocument({ ledgerId, documentId: 'doc-teste-001' });
      expect(deleted?.id).toBe('doc-teste-001');
      expect(await db.getLoanDocumentFile({ ledgerId, documentId: 'doc-teste-001' })).toBeNull();
      await db.close();
    } finally {
      if (origDbUrl !== undefined) process.env.DATABASE_URL = origDbUrl;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
