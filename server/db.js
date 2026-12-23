import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  isValidRole,
  isValidUserStatus,
  resolveEffectivePermissions,
  sanitizeCustomPermissions,
} from '../shared/permissions.mjs';
import { hashSecret } from './auth.js';
import { createLocalStore } from './localStore.js';

const { Pool } = pg;

export function createInitialAppData() {
  return {
    version: 1,
    reservaCaixaLivre: 0,
    whatsappTemplateLembrete:
      'Olá, [Nome]! Tudo bem? Passando para lembrar do vencimento do mês (dia [Dia]) no valor de [Juro]. Qualquer dúvida estou à disposição.',
    whatsappTemplateRecibo:
      'Olá, [Nome]! Confirmando o recebimento de [Juro] referente a [Mês/Ano]. Muito obrigado!',
    clientes: [],
    emprestimos: [],
  };
}

function createPgPool(connectionString) {
  const caCert = (process.env.DATABASE_CA_CERT ?? '').trim();
  const explicitSsl =
    Boolean(caCert) ||
    process.env.DATABASE_SSL === 'true' ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('ssl=true');

  let ssl = false;
  if (explicitSsl) {
    const allowSelfSigned = process.env.DATABASE_SSL_ALLOW_SELF_SIGNED === 'true';
    ssl = caCert
      ? { rejectUnauthorized: !allowSelfSigned, ca: caCert }
      : { rejectUnauthorized: !allowSelfSigned };
  }

  return new Pool({
    connectionString,
    ssl,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

function normalizeUserRecord(u) {
  if (!u) return null;
  const role = isValidRole(u.role) ? u.role : 'user';
  const status = isValidUserStatus(u.status) ? u.status : 'active';
  const customPermissions = sanitizeCustomPermissions(u.permissions);
  const effectivePermissions = resolveEffectivePermissions(role, customPermissions);

  return {
    ...u,
    display_name: typeof u.display_name === 'string' && u.display_name.trim() ? u.display_name.trim() : null,
    role,
    status,
    session_version: u.session_version ?? 1,
    pin_hash: u.pin_hash ?? null,
    permissions: customPermissions,
    effectivePermissions,
    created_at: u.created_at ? new Date(u.created_at).toISOString() : new Date().toISOString(),
    last_login_at: u.last_login_at ? new Date(u.last_login_at).toISOString() : null,
  };
}

function toPublicUserItem(u, ledgerLinks = []) {
  const norm = normalizeUserRecord(u);
  const ledgerIds = ledgerLinks.map((l) => l.ledger_id);
  const defaultLink = ledgerLinks.find((l) => l.is_default) ?? ledgerLinks[0] ?? null;

  return {
    id: norm.id,
    username: norm.username,
    displayName: norm.display_name,
    role: norm.role,
    status: norm.status,
    permissions: norm.effectivePermissions,
    customPermissions: norm.permissions,
    hasPin: Boolean(norm.pin_hash),
    ledgerIds,
    defaultLedgerId: defaultLink?.ledger_id ?? null,
    createdAt: norm.created_at,
    lastLoginAt: norm.last_login_at,
  };
}

function slugifyLedgerId(name) {
  const ascii = String(name ?? 'caderneta')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const base = ascii || 'carteira';
  return `cad-${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export function createDatabase({ rootDir }) {
  const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
  const dataDir = (process.env.DATA_DIR ?? '').trim() || path.join(rootDir, 'data');
  const localFile = path.join(dataDir, 'caixafacil-db.json');

  const mode = databaseUrl ? 'postgres' : 'local-file';
  let pool = null;
  let sessionSecret = (process.env.APP_SECRET ?? '').trim();
  let setupToken = (process.env.SETUP_TOKEN ?? '').trim();

  const { ensureDataDir, readLocalStore, writeLocalStore, resetCache: resetLocalCache } = createLocalStore({
    dataDir,
    localFile,
  });

  async function initPostgres() {
    pool = createPgPool(databaseUrl);
    await pool.query('SELECT 1');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cf_users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        status TEXT NOT NULL DEFAULT 'active',
        permissions JSONB,
        session_version INTEGER NOT NULL DEFAULT 1,
        pin_hash TEXT,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS display_name TEXT;
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS permissions JSONB;
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS pin_hash TEXT;
      ALTER TABLE cf_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
      UPDATE cf_users
         SET role = 'admin', status = 'active'
       WHERE id = (SELECT MIN(id) FROM cf_users)
         AND NOT EXISTS (SELECT 1 FROM cf_users WHERE role = 'admin');
      CREATE TABLE IF NOT EXISTS cf_state (
        user_id INTEGER PRIMARY KEY REFERENCES cf_users(id) ON DELETE CASCADE,
        data JSONB NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS cf_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cf_audit_log (
        id SERIAL PRIMARY KEY,
        actor_id INTEGER,
        actor_username TEXT NOT NULL,
        action TEXT NOT NULL,
        target_username TEXT NOT NULL,
        details JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS cf_ledgers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        owner_user_id INTEGER REFERENCES cf_users(id) ON DELETE SET NULL,
        data JSONB NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        archived BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS cf_user_ledgers (
        user_id INTEGER NOT NULL REFERENCES cf_users(id) ON DELETE CASCADE,
        ledger_id TEXT NOT NULL REFERENCES cf_ledgers(id) ON DELETE CASCADE,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        PRIMARY KEY (user_id, ledger_id)
      );
      CREATE TABLE IF NOT EXISTS cf_receipts (
        code TEXT PRIMARY KEY,
        ledger_id TEXT NOT NULL REFERENCES cf_ledgers(id) ON DELETE CASCADE,
        payment_ref_key TEXT NOT NULL,
        payload JSONB NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_by INTEGER REFERENCES cf_users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_cf_receipts_ledger_ref
        ON cf_receipts (ledger_id, payment_ref_key, status);
      CREATE TABLE IF NOT EXISTS cf_client_portals (
        token TEXT PRIMARY KEY,
        ledger_id TEXT NOT NULL REFERENCES cf_ledgers(id) ON DELETE CASCADE,
        cliente_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        require_phone_last4 BOOLEAN NOT NULL DEFAULT TRUE,
        created_by INTEGER REFERENCES cf_users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        revoked_at TIMESTAMPTZ,
        last_accessed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_cf_client_portals_lookup
        ON cf_client_portals (ledger_id, cliente_id, status);
      CREATE TABLE IF NOT EXISTS cf_loan_documents (
        id TEXT PRIMARY KEY,
        ledger_id TEXT NOT NULL REFERENCES cf_ledgers(id) ON DELETE CASCADE,
        emprestimo_id TEXT NOT NULL,
        cliente_id TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        content BYTEA NOT NULL,
        uploaded_by_user_id INTEGER REFERENCES cf_users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_cf_loan_documents_loan
        ON cf_loan_documents (ledger_id, emprestimo_id, created_at DESC);
    `);

    if (!sessionSecret) {
      const { rows } = await pool.query(`SELECT value FROM cf_meta WHERE key = 'session_secret'`);
      if (rows[0]?.value) {
        sessionSecret = rows[0].value;
      } else {
        sessionSecret = crypto.randomBytes(32).toString('hex');
        await pool.query(
          `INSERT INTO cf_meta (key, value) VALUES ('session_secret', $1) ON CONFLICT (key) DO NOTHING`,
          [sessionSecret],
        );
        const recheck = await pool.query(`SELECT value FROM cf_meta WHERE key = 'session_secret'`);
        sessionSecret = recheck.rows[0]?.value ?? sessionSecret;
      }
    }
  }

  async function initLocal() {
    resetLocalCache();
    ensureDataDir();
    const store = readLocalStore();
    let dirty = false;
    if (store.users.length > 0 && !store.users.some((u) => u.role === 'admin')) {
      store.users[0].role = 'admin';
      store.users[0].status = store.users[0].status ?? 'active';
      dirty = true;
    }
    if (!sessionSecret) {
      if (store.meta.session_secret) {
        sessionSecret = store.meta.session_secret;
      } else {
        sessionSecret = crypto.randomBytes(32).toString('hex');
        store.meta.session_secret = sessionSecret;
        dirty = true;
      }
    }
    if (dirty) {
      writeLocalStore(store);
    }
  }

  async function ensureEnvAdminUser(cleanUser, passwordHash) {
    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('LOCK TABLE cf_users IN EXCLUSIVE MODE');

        const existingRes = await client.query(
          'SELECT id, username, role, status FROM cf_users WHERE LOWER(username) = $1 LIMIT 1',
          [cleanUser],
        );

        let adminId = existingRes.rows[0]?.id ?? null;
        if (!adminId) {
          const ins = await client.query(
            "INSERT INTO cf_users (username, password_hash, role, status, session_version) VALUES ($1, $2, 'admin', 'active', 1) RETURNING id",
            [cleanUser, passwordHash],
          );
          adminId = ins.rows[0].id;
        } else if (existingRes.rows[0].role !== 'admin' || existingRes.rows[0].status !== 'active') {
          await client.query("UPDATE cf_users SET role = 'admin', status = 'active' WHERE id = $1", [adminId]);
        }

        await client.query("UPDATE cf_users SET role = 'user' WHERE id <> $1 AND role = 'admin'", [adminId]);

        const adminState = await client.query('SELECT user_id FROM cf_state WHERE user_id = $1 LIMIT 1', [adminId]);
        if (!adminState.rows[0]) {
          const prevState = await client.query(
            'SELECT user_id FROM cf_state WHERE user_id <> $1 ORDER BY updated_at DESC, user_id ASC LIMIT 1',
            [adminId],
          );
          if (prevState.rows[0]) {
            await client.query('UPDATE cf_state SET user_id = $1 WHERE user_id = $2', [
              adminId,
              prevState.rows[0].user_id,
            ]);
          } else {
            await client.query('INSERT INTO cf_state (user_id, data, revision) VALUES ($1, $2::jsonb, 1)', [
              adminId,
              JSON.stringify(createInitialAppData()),
            ]);
          }
        }

        await client.query('COMMIT');
        return adminId;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    let admin = store.users.find((u) => u.username.toLowerCase() === cleanUser);
    if (!admin) {
      const nextId = store.users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
      admin = {
        id: nextId,
        username: cleanUser,
        display_name: null,
        password_hash: passwordHash,
        role: 'admin',
        status: 'active',
        permissions: null,
        session_version: 1,
        pin_hash: null,
        last_login_at: null,
        created_at: new Date().toISOString(),
      };
      store.users.push(admin);
    } else {
      admin.role = 'admin';
      admin.status = 'active';
    }

    for (const u of store.users) {
      if (u.id !== admin.id && u.role === 'admin') {
        u.role = 'user';
      }
    }

    const adminKey = String(admin.id);
    if (!store.states[adminKey]) {
      const oldStateKey = Object.keys(store.states).find((k) => k !== adminKey);
      if (oldStateKey) {
        store.states[adminKey] = store.states[oldStateKey];
        delete store.states[oldStateKey];
      } else {
        store.states[adminKey] = {
          data: createInitialAppData(),
          revision: 1,
          updated_at: new Date().toISOString(),
        };
      }
    }

    writeLocalStore(store);
    return admin.id;
  }

  async function seedEnvUsersIfNeeded() {
    const envUser = (process.env.ADMIN_USER ?? '').trim().toLowerCase();
    const envPass = (process.env.ADMIN_PASSWORD ?? '').trim();
    if (envUser && envPass) {
      const alreadyHas = await hasAnyUser();
      if (!alreadyHas) {
        await createInitialUser(envUser, await hashSecret(envPass), createInitialAppData());
      } else {
        await ensureEnvAdminUser(envUser, await hashSecret(envPass));
      }
    }

    const opUser = (process.env.OPERATOR_USER ?? '').trim().toLowerCase();
    const opPass = (process.env.OPERATOR_PASSWORD ?? '').trim();
    if (opUser && opPass) {
      const exists = await findUserByUsername(opUser);
      if (!exists) {
        await createOperatorUser(opUser, await hashSecret(opPass));
      }
    }
  }

  /**
   * Migra dados legados de cf_state para cf_ledgers sem perder nenhum registro.
   */
  async function ensureMigratedLedgers() {
    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('LOCK TABLE cf_ledgers IN EXCLUSIVE MODE');

        const usersRes = await client.query('SELECT id, username, display_name, role FROM cf_users ORDER BY id ASC');
        if (usersRes.rows.length === 0) {
          await client.query('COMMIT');
          return;
        }

        const ledgerCountRes = await client.query('SELECT COUNT(*)::int AS total FROM cf_ledgers');
        if ((ledgerCountRes.rows[0]?.total ?? 0) === 0) {
          const stateRes = await client.query(
            'SELECT data, revision FROM cf_state ORDER BY updated_at DESC, user_id ASC LIMIT 1',
          );
          const legacyData = stateRes.rows[0]?.data ?? createInitialAppData();
          const legacyRev = stateRes.rows[0]?.revision ?? 1;

          const raimundoUser = usersRes.rows.find((u) => u.username.toLowerCase() === 'raimundo');
          const nonAdminUser = usersRes.rows.find((u) => u.role !== 'admin');
          const owner = raimundoUser ?? nonAdminUser ?? usersRes.rows[0];
          const ledgerId = raimundoUser ? 'cad-raimundo' : 'cad-principal';
          const ledgerName = raimundoUser
            ? `Caderneta de ${raimundoUser.display_name || 'Raimundo'}`
            : 'Caderneta Principal';

          await client.query(
            'INSERT INTO cf_ledgers (id, name, owner_user_id, data, revision) VALUES ($1, $2, $3, $4::jsonb, $5)',
            [ledgerId, ledgerName, owner.id, JSON.stringify(legacyData), legacyRev],
          );

          for (const u of usersRes.rows) {
            if (u.role !== 'admin' || u.id === owner.id) {
              await client.query(
                'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, TRUE) ON CONFLICT DO NOTHING',
                [u.id, ledgerId],
              );
            }
          }
        }

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return;
    }

    const store = readLocalStore();
    if (store.users.length === 0 || store.ledgers.length > 0) {
      return;
    }

    const stateKeys = Object.keys(store.states);
    const firstState = stateKeys.length > 0 ? store.states[stateKeys[0]] : null;
    const legacyData = firstState?.data ?? createInitialAppData();
    const legacyRev = firstState?.revision ?? 1;

    const raimundoUser = store.users.find((u) => u.username.toLowerCase() === 'raimundo');
    const nonAdminUser = store.users.find((u) => u.role !== 'admin');
    const owner = raimundoUser ?? nonAdminUser ?? store.users[0];
    const ledgerId = raimundoUser ? 'cad-raimundo' : 'cad-principal';
    const ledgerName = raimundoUser
      ? `Caderneta de ${raimundoUser.display_name || 'Raimundo'}`
      : 'Caderneta Principal';
    const now = new Date().toISOString();

    store.ledgers.push({
      id: ledgerId,
      name: ledgerName,
      owner_user_id: owner.id,
      data: legacyData,
      revision: legacyRev,
      archived: false,
      created_at: now,
      updated_at: now,
    });

    for (const u of store.users) {
      if (u.role !== 'admin' || u.id === owner.id) {
        store.user_ledgers.push({
          user_id: u.id,
          ledger_id: ledgerId,
          is_default: true,
        });
      }
    }

    writeLocalStore(store);
  }

  async function init() {
    if (mode === 'postgres') {
      await initPostgres();
    } else {
      await initLocal();
    }
    await seedEnvUsersIfNeeded();
    await ensureMigratedLedgers();

    const hasUser = await hasAnyUser();
    if (!hasUser && !setupToken) {
      setupToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      console.log(`[CaixaFacil] Código de Primeiro Acesso (use na tela inicial): ${setupToken}`);
    }
  }

  async function hasAnyUser() {
    if (mode === 'postgres') {
      const { rows } = await pool.query('SELECT COUNT(*)::int AS total FROM cf_users');
      return (rows[0]?.total ?? 0) > 0;
    }
    return readLocalStore().users.length > 0;
  }

  async function findUserByUsername(username) {
    const clean = username.trim().toLowerCase();
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT id, username, display_name, password_hash, role, status, permissions, session_version, pin_hash, last_login_at, created_at FROM cf_users WHERE LOWER(username) = $1 LIMIT 1',
        [clean],
      );
      return normalizeUserRecord(rows[0] ?? null);
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.username.toLowerCase() === clean);
    return normalizeUserRecord(user ?? null);
  }

  async function findUserById(id) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT id, username, display_name, password_hash, role, status, permissions, session_version, pin_hash, last_login_at, created_at FROM cf_users WHERE id = $1 LIMIT 1',
        [id],
      );
      return normalizeUserRecord(rows[0] ?? null);
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.id === id);
    return normalizeUserRecord(user ?? null);
  }

  async function listUsers() {
    if (mode === 'postgres') {
      const [usersRes, linksRes] = await Promise.all([
        pool.query(
          "SELECT id, username, display_name, role, status, permissions, pin_hash, last_login_at, created_at FROM cf_users ORDER BY (role = 'admin') DESC, id ASC",
        ),
        pool.query('SELECT user_id, ledger_id, is_default FROM cf_user_ledgers'),
      ]);
      const linksByUser = new Map();
      for (const link of linksRes.rows) {
        if (!linksByUser.has(link.user_id)) linksByUser.set(link.user_id, []);
        linksByUser.get(link.user_id).push(link);
      }
      return usersRes.rows.map((r) => toPublicUserItem(r, linksByUser.get(r.id) ?? []));
    }

    const store = readLocalStore();
    return [...store.users]
      .sort((a, b) => {
        const aAdmin = a.role === 'admin' ? 0 : 1;
        const bAdmin = b.role === 'admin' ? 0 : 1;
        return aAdmin !== bAdmin ? aAdmin - bAdmin : a.id - b.id;
      })
      .map((u) =>
        toPublicUserItem(
          u,
          store.user_ledgers.filter((l) => l.user_id === u.id),
        ),
      );
  }

  async function listAllLedgers({ includeArchived = true } = {}) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT l.id, l.name, l.owner_user_id, l.revision, l.archived, l.created_at, l.updated_at,
                u.username AS owner_username, u.display_name AS owner_display_name
           FROM cf_ledgers l
           LEFT JOIN cf_users u ON u.id = l.owner_user_id
          ${includeArchived ? '' : 'WHERE l.archived = FALSE'}
          ORDER BY l.archived ASC, l.created_at ASC, l.id ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        ownerUserId: r.owner_user_id ?? null,
        ownerUsername: r.owner_username ?? null,
        ownerDisplayName: r.owner_display_name ?? null,
        revision: r.revision,
        archived: Boolean(r.archived),
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));
    }

    const store = readLocalStore();
    const userById = new Map(store.users.map((u) => [u.id, u]));
    return store.ledgers
      .filter((l) => includeArchived || !l.archived)
      .sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)))
      .map((l) => {
        const owner = l.owner_user_id ? userById.get(l.owner_user_id) : null;
        return {
          id: l.id,
          name: l.name,
          ownerUserId: l.owner_user_id ?? null,
          ownerUsername: owner?.username ?? null,
          ownerDisplayName: owner?.display_name ?? null,
          revision: l.revision ?? 1,
          archived: Boolean(l.archived),
          createdAt: l.created_at,
          updatedAt: l.updated_at,
        };
      });
  }

  async function listUserLedgers(user) {
    if (!user) return [];
    const allActive = await listAllLedgers({ includeArchived: false });
    if (user.role === 'admin') {
      let defaultId = allActive[0]?.id ?? null;
      if (mode === 'postgres') {
        const { rows } = await pool.query(
          'SELECT ledger_id FROM cf_user_ledgers WHERE user_id = $1 AND is_default = TRUE LIMIT 1',
          [user.id],
        );
        if (rows[0] && allActive.some((l) => l.id === rows[0].ledger_id)) {
          defaultId = rows[0].ledger_id;
        }
      } else {
        const store = readLocalStore();
        const def = store.user_ledgers.find((ul) => ul.user_id === user.id && ul.is_default);
        if (def && allActive.some((l) => l.id === def.ledger_id)) {
          defaultId = def.ledger_id;
        }
      }
      return allActive.map((l) => ({ ...l, isDefault: l.id === defaultId }));
    }

    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT ledger_id, is_default FROM cf_user_ledgers WHERE user_id = $1',
        [user.id],
      );
      const linkMap = new Map(rows.map((r) => [r.ledger_id, Boolean(r.is_default)]));
      return allActive
        .filter((l) => linkMap.has(l.id))
        .map((l) => ({ ...l, isDefault: Boolean(linkMap.get(l.id)) }));
    }

    const store = readLocalStore();
    const linkMap = new Map(
      store.user_ledgers.filter((ul) => ul.user_id === user.id).map((ul) => [ul.ledger_id, Boolean(ul.is_default)]),
    );
    return allActive
      .filter((l) => linkMap.has(l.id))
      .map((l) => ({ ...l, isDefault: Boolean(linkMap.get(l.id)) }));
  }

  async function userCanAccessLedger(user, ledgerId) {
    if (!user || !ledgerId) return false;
    if (user.role === 'admin') {
      if (mode === 'postgres') {
        const { rows } = await pool.query('SELECT id FROM cf_ledgers WHERE id = $1 LIMIT 1', [ledgerId]);
        return Boolean(rows[0]);
      }
      return readLocalStore().ledgers.some((l) => l.id === ledgerId);
    }

    const accessible = await listUserLedgers(user);
    return accessible.some((l) => l.id === ledgerId);
  }

  async function getDefaultLedgerIdForUser(user) {
    const accessible = await listUserLedgers(user);
    if (accessible.length === 0) return null;
    const def = accessible.find((l) => l.isDefault) ?? accessible[0];
    return def.id;
  }

  async function resolvePrimaryLedgerId() {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT id FROM cf_ledgers ORDER BY archived ASC, created_at ASC, id ASC LIMIT 1',
      );
      return rows[0]?.id ?? null;
    }
    const store = readLocalStore();
    const first = store.ledgers.find((l) => !l.archived) ?? store.ledgers[0];
    return first?.id ?? null;
  }

  async function createInitialUser(username, passwordHash, initialData) {
    const cleanUser = username.trim().toLowerCase();
    const initialLedgerId = cleanUser === 'raimundo' ? 'cad-raimundo' : 'cad-principal';
    const initialLedgerName = cleanUser === 'raimundo' ? 'Caderneta de Raimundo' : 'Caderneta Principal';

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('LOCK TABLE cf_users IN EXCLUSIVE MODE');
        const countRes = await client.query('SELECT COUNT(*)::int AS total FROM cf_users');
        if ((countRes.rows[0]?.total ?? 0) > 0) {
          throw new Error('ALREADY_INITIALIZED');
        }
        const userRes = await client.query(
          "INSERT INTO cf_users (username, password_hash, role, status, session_version) VALUES ($1, $2, 'admin', 'active', 1) RETURNING id, username, display_name, role, status, permissions, session_version, pin_hash, last_login_at, created_at",
          [cleanUser, passwordHash],
        );
        const user = userRes.rows[0];
        await client.query('INSERT INTO cf_state (user_id, data, revision) VALUES ($1, $2::jsonb, 1)', [
          user.id,
          JSON.stringify(initialData),
        ]);
        await client.query(
          'INSERT INTO cf_ledgers (id, name, owner_user_id, data, revision) VALUES ($1, $2, $3, $4::jsonb, 1) ON CONFLICT (id) DO NOTHING',
          [initialLedgerId, initialLedgerName, user.id, JSON.stringify(initialData)],
        );
        await client.query(
          'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, TRUE) ON CONFLICT DO NOTHING',
          [user.id, initialLedgerId],
        );
        await client.query('COMMIT');
        return normalizeUserRecord(user);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    if (store.users.length > 0) {
      throw new Error('ALREADY_INITIALIZED');
    }
    const now = new Date().toISOString();
    const user = {
      id: 1,
      username: cleanUser,
      display_name: null,
      password_hash: passwordHash,
      role: 'admin',
      status: 'active',
      permissions: null,
      session_version: 1,
      pin_hash: null,
      last_login_at: null,
      created_at: now,
    };
    store.users.push(user);
    store.states['1'] = {
      data: initialData,
      revision: 1,
      updated_at: now,
    };
    if (store.ledgers.length === 0) {
      store.ledgers.push({
        id: initialLedgerId,
        name: initialLedgerName,
        owner_user_id: 1,
        data: initialData,
        revision: 1,
        archived: false,
        created_at: now,
        updated_at: now,
      });
      store.user_ledgers.push({
        user_id: 1,
        ledger_id: initialLedgerId,
        is_default: true,
      });
    }
    writeLocalStore(store);
    return normalizeUserRecord(user);
  }

  async function setUserLedgers(userId, ledgerIds, defaultLedgerId = null) {
    const uniqueIds = [...new Set((ledgerIds ?? []).filter((id) => typeof id === 'string' && id.trim()))];
    const resolvedDefault = defaultLedgerId && uniqueIds.includes(defaultLedgerId) ? defaultLedgerId : uniqueIds[0] ?? null;

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM cf_user_ledgers WHERE user_id = $1', [userId]);
        for (const lid of uniqueIds) {
          await client.query(
            'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [userId, lid, lid === resolvedDefault],
          );
        }
        await client.query('COMMIT');
        return;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const validLedgerSet = new Set(store.ledgers.map((l) => l.id));
    store.user_ledgers = store.user_ledgers.filter((ul) => ul.user_id !== userId);
    for (const lid of uniqueIds) {
      if (validLedgerSet.has(lid)) {
        store.user_ledgers.push({
          user_id: userId,
          ledger_id: lid,
          is_default: lid === resolvedDefault,
        });
      }
    }
    writeLocalStore(store);
  }

  async function createLedger({ name, ownerUserId = null, initialData = createInitialAppData() }) {
    const cleanName = String(name ?? '').trim().slice(0, 80);
    if (!cleanName) throw new Error('INVALID_LEDGER_NAME');
    const id = slugifyLedgerId(cleanName);

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          'INSERT INTO cf_ledgers (id, name, owner_user_id, data, revision) VALUES ($1, $2, $3, $4::jsonb, 1) RETURNING id, name, owner_user_id, revision, archived, created_at, updated_at',
          [id, cleanName, ownerUserId, JSON.stringify(initialData)],
        );
        if (ownerUserId) {
          const existingLinks = await client.query('SELECT ledger_id FROM cf_user_ledgers WHERE user_id = $1', [
            ownerUserId,
          ]);
          await client.query(
            'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [ownerUserId, id, existingLinks.rows.length === 0],
          );
        }
        await client.query('COMMIT');
        const r = rows[0];
        return {
          id: r.id,
          name: r.name,
          ownerUserId: r.owner_user_id ?? null,
          revision: r.revision,
          archived: Boolean(r.archived),
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString(),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const now = new Date().toISOString();
    const ledger = {
      id,
      name: cleanName,
      owner_user_id: ownerUserId,
      data: initialData,
      revision: 1,
      archived: false,
      created_at: now,
      updated_at: now,
    };
    store.ledgers.push(ledger);
    if (ownerUserId) {
      const hasDefault = store.user_ledgers.some((ul) => ul.user_id === ownerUserId && ul.is_default);
      store.user_ledgers.push({
        user_id: ownerUserId,
        ledger_id: id,
        is_default: !hasDefault,
      });
    }
    writeLocalStore(store);
    return {
      id,
      name: cleanName,
      ownerUserId,
      revision: 1,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  async function updateLedger(ledgerId, { name, ownerUserId, archived }) {
    const all = await listAllLedgers({ includeArchived: true });
    const target = all.find((l) => l.id === ledgerId);
    if (!target) throw new Error('LEDGER_NOT_FOUND');

    const nextName = name === undefined ? target.name : String(name).trim().slice(0, 80);
    if (!nextName) throw new Error('INVALID_LEDGER_NAME');
    const nextOwner = ownerUserId === undefined ? target.ownerUserId : ownerUserId;
    const nextArchived = archived === undefined ? target.archived : Boolean(archived);

    if (nextArchived && !target.archived) {
      const activeOthers = all.filter((l) => !l.archived && l.id !== ledgerId);
      if (activeOthers.length === 0) {
        throw new Error('LAST_ACTIVE_LEDGER_PROTECTED');
      }
    }

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'UPDATE cf_ledgers SET name = $1, owner_user_id = $2, archived = $3, updated_at = NOW() WHERE id = $4',
          [nextName, nextOwner, nextArchived, ledgerId],
        );
        if (nextOwner) {
          const links = await client.query('SELECT ledger_id FROM cf_user_ledgers WHERE user_id = $1', [nextOwner]);
          await client.query(
            'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [nextOwner, ledgerId, links.rows.length === 0],
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      const refreshed = await listAllLedgers({ includeArchived: true });
      return refreshed.find((l) => l.id === ledgerId);
    }

    const store = readLocalStore();
    const item = store.ledgers.find((l) => l.id === ledgerId);
    if (!item) throw new Error('LEDGER_NOT_FOUND');
    item.name = nextName;
    item.owner_user_id = nextOwner;
    item.archived = nextArchived;
    item.updated_at = new Date().toISOString();
    if (nextOwner && !store.user_ledgers.some((ul) => ul.user_id === nextOwner && ul.ledger_id === ledgerId)) {
      const hasAny = store.user_ledgers.some((ul) => ul.user_id === nextOwner);
      store.user_ledgers.push({ user_id: nextOwner, ledger_id: ledgerId, is_default: !hasAny });
    }
    writeLocalStore(store);
    const refreshed = await listAllLedgers({ includeArchived: true });
    return refreshed.find((l) => l.id === ledgerId);
  }

  async function deleteLedger(ledgerId) {
    const all = await listAllLedgers({ includeArchived: true });
    const target = all.find((l) => l.id === ledgerId);
    if (!target) throw new Error('LEDGER_NOT_FOUND');
    if (all.length <= 1) {
      throw new Error('LAST_LEDGER_PROTECTED');
    }

    if (mode === 'postgres') {
      await pool.query('DELETE FROM cf_ledgers WHERE id = $1', [ledgerId]);
      return target;
    }

    const store = readLocalStore();
    store.ledgers = store.ledgers.filter((l) => l.id !== ledgerId);
    store.user_ledgers = store.user_ledgers.filter((ul) => ul.ledger_id !== ledgerId);
    writeLocalStore(store);
    return target;
  }

  async function createUser({
    username,
    displayName = null,
    passwordHash,
    role = 'user',
    permissions = null,
    ledgerIds = null,
    defaultLedgerId = null,
    createPersonalLedger = false,
  }) {
    const cleanUser = username.trim().toLowerCase();
    const safeRole = isValidRole(role) ? role : 'user';
    const cleanDisplayName = typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 60) : null;
    const cleanPerms = safeRole === 'admin' ? null : sanitizeCustomPermissions(permissions);

    let createdUser;
    if (mode === 'postgres') {
      const existing = await findUserByUsername(cleanUser);
      if (existing) {
        throw new Error('USER_EXISTS');
      }
      const { rows } = await pool.query(
        "INSERT INTO cf_users (username, display_name, password_hash, role, status, permissions, session_version) VALUES ($1, $2, $3, $4, 'active', $5::jsonb, 1) RETURNING id, username, display_name, role, status, permissions, pin_hash, last_login_at, created_at",
        [cleanUser, cleanDisplayName, passwordHash, safeRole, cleanPerms ? JSON.stringify(cleanPerms) : null],
      );
      createdUser = toPublicUserItem(rows[0], []);
    } else {
      const store = readLocalStore();
      if (store.users.some((u) => u.username.toLowerCase() === cleanUser)) {
        throw new Error('USER_EXISTS');
      }
      const nextId = store.users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
      const user = {
        id: nextId,
        username: cleanUser,
        display_name: cleanDisplayName,
        password_hash: passwordHash,
        role: safeRole,
        status: 'active',
        permissions: cleanPerms,
        session_version: 1,
        pin_hash: null,
        last_login_at: null,
        created_at: new Date().toISOString(),
      };
      store.users.push(user);
      writeLocalStore(store);
      createdUser = toPublicUserItem(user, []);
    }

    const assignedIds = Array.isArray(ledgerIds) ? [...ledgerIds] : [];
    let resolvedDefault = defaultLedgerId;

    if (createPersonalLedger) {
      const label = cleanDisplayName || cleanUser.charAt(0).toUpperCase() + cleanUser.slice(1);
      const personal = await createLedger({
        name: `Caderneta de ${label}`,
        ownerUserId: createdUser.id,
      });
      assignedIds.push(personal.id);
      if (!resolvedDefault) resolvedDefault = personal.id;
    }

    if (assignedIds.length > 0) {
      await setUserLedgers(createdUser.id, assignedIds, resolvedDefault);
    }

    const refreshedUsers = await listUsers();
    return refreshedUsers.find((u) => u.id === createdUser.id) ?? createdUser;
  }

  async function createOperatorUser(username, passwordHash) {
    return createUser({ username, passwordHash, role: 'user' });
  }

  async function updateUserAccess(
    targetId,
    { actorId, displayName, role, status, permissions, ledgerIds, defaultLedgerId },
  ) {
    const target = await findUserById(targetId);
    if (!target) throw new Error('NOT_FOUND');

    const beforeUsers = await listUsers();
    const beforePublic = beforeUsers.find((u) => u.id === targetId);

    const nextDisplayName =
      displayName === undefined
        ? target.display_name
        : typeof displayName === 'string' && displayName.trim()
          ? displayName.trim().slice(0, 60)
          : null;
    const nextRole = role === undefined ? target.role : isValidRole(role) ? role : target.role;
    const nextStatus = status === undefined ? target.status : isValidUserStatus(status) ? status : target.status;
    const nextPerms =
      nextRole === 'admin'
        ? null
        : permissions === undefined
          ? target.permissions
          : sanitizeCustomPermissions(permissions);

    if (actorId && target.id === actorId) {
      if (nextStatus === 'suspended') {
        throw new Error('CANNOT_SUSPEND_SELF');
      }
      if (target.role === 'admin' && nextRole !== 'admin') {
        throw new Error('CANNOT_DEMOTE_SELF');
      }
    }

    const activeAdmins = beforeUsers.filter((u) => u.role === 'admin' && u.status === 'active');
    const isTargetActiveAdmin = target.role === 'admin' && target.status === 'active';
    const remainsActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
    if (isTargetActiveAdmin && !remainsActiveAdmin && activeAdmins.length <= 1) {
      throw new Error('LAST_ADMIN_PROTECTED');
    }

    const ledgersChanged =
      Array.isArray(ledgerIds) &&
      (JSON.stringify([...ledgerIds].sort()) !== JSON.stringify([...(beforePublic?.ledgerIds ?? [])].sort()) ||
        (defaultLedgerId !== undefined && defaultLedgerId !== beforePublic?.defaultLedgerId));

    const accessChanged =
      nextRole !== target.role ||
      nextStatus !== target.status ||
      JSON.stringify(nextPerms) !== JSON.stringify(target.permissions) ||
      ledgersChanged;

    if (mode === 'postgres') {
      await pool.query(
        `UPDATE cf_users
            SET display_name = $1,
                role = $2,
                status = $3,
                permissions = $4::jsonb,
                session_version = CASE WHEN $5 THEN session_version + 1 ELSE session_version END
          WHERE id = $6`,
        [
          nextDisplayName,
          nextRole,
          nextStatus,
          nextPerms ? JSON.stringify(nextPerms) : null,
          accessChanged,
          targetId,
        ],
      );
    } else {
      const store = readLocalStore();
      const u = store.users.find((x) => x.id === targetId);
      if (!u) throw new Error('NOT_FOUND');
      u.display_name = nextDisplayName;
      u.role = nextRole;
      u.status = nextStatus;
      u.permissions = nextPerms;
      if (accessChanged) {
        u.session_version = (u.session_version ?? 1) + 1;
      }
      writeLocalStore(store);
    }

    if (Array.isArray(ledgerIds)) {
      await setUserLedgers(targetId, ledgerIds, defaultLedgerId);
    }

    const afterUsers = await listUsers();
    const afterPublic = afterUsers.find((u) => u.id === targetId);
    return { before: beforePublic, after: afterPublic };
  }

  async function deleteUserByAdmin(targetUserId, actorId) {
    if (actorId && targetUserId === actorId) {
      throw new Error('CANNOT_DELETE_SELF');
    }
    const target = await findUserById(targetUserId);
    if (!target) throw new Error('NOT_FOUND');

    const allUsers = await listUsers();
    const otherActiveAdmins = allUsers.filter(
      (u) => u.id !== targetUserId && u.role === 'admin' && u.status === 'active',
    );
    if (target.role === 'admin' && otherActiveAdmins.length === 0) {
      throw new Error('LAST_ADMIN_PROTECTED');
    }

    const fallbackRecipient =
      otherActiveAdmins[0] ?? allUsers.find((u) => u.id !== targetUserId) ?? null;

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const targetState = await client.query('SELECT user_id FROM cf_state WHERE user_id = $1 LIMIT 1', [
          targetUserId,
        ]);
        if (targetState.rows[0] && fallbackRecipient) {
          const recipientState = await client.query('SELECT user_id FROM cf_state WHERE user_id = $1 LIMIT 1', [
            fallbackRecipient.id,
          ]);
          if (!recipientState.rows[0]) {
            await client.query('UPDATE cf_state SET user_id = $1 WHERE user_id = $2', [
              fallbackRecipient.id,
              targetUserId,
            ]);
          }
        }
        await client.query('DELETE FROM cf_users WHERE id = $1', [targetUserId]);
        await client.query('COMMIT');
        return toPublicUserItem(target, []);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const targetKey = String(targetUserId);
    if (store.states[targetKey] && fallbackRecipient) {
      const recipientKey = String(fallbackRecipient.id);
      if (!store.states[recipientKey]) {
        store.states[recipientKey] = store.states[targetKey];
      }
      delete store.states[targetKey];
    }
    for (const l of store.ledgers) {
      if (l.owner_user_id === targetUserId) {
        l.owner_user_id = null;
      }
    }
    store.user_ledgers = store.user_ledgers.filter((ul) => ul.user_id !== targetUserId);
    store.users = store.users.filter((u) => u.id !== targetUserId);
    writeLocalStore(store);
    return toPublicUserItem(target, []);
  }

  async function deleteOperatorUser(targetUserId) {
    const target = await findUserById(targetUserId);
    if (!target) throw new Error('NOT_FOUND');
    if (target.role === 'admin') throw new Error('CANNOT_DELETE_ADMIN');
    await deleteUserByAdmin(targetUserId, null);
  }

  async function recordLogin(userId) {
    if (mode === 'postgres') {
      await pool.query('UPDATE cf_users SET last_login_at = NOW() WHERE id = $1', [userId]);
      return;
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.id === userId);
    if (user) {
      user.last_login_at = new Date().toISOString();
      writeLocalStore(store);
    }
  }

  async function bumpSessionVersion(userId) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'UPDATE cf_users SET session_version = session_version + 1 WHERE id = $1 RETURNING session_version',
        [userId],
      );
      return rows[0]?.session_version ?? 1;
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return 1;
    user.session_version = (user.session_version ?? 1) + 1;
    writeLocalStore(store);
    return user.session_version;
  }

  async function updateUserPassword(userId, newPasswordHash) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'UPDATE cf_users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2 RETURNING session_version',
        [newPasswordHash, userId],
      );
      return rows[0]?.session_version ?? 1;
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return 1;
    user.password_hash = newPasswordHash;
    user.session_version = (user.session_version ?? 1) + 1;
    writeLocalStore(store);
    return user.session_version;
  }

  async function updateUserPinHash(userId, newPinHash) {
    if (mode === 'postgres') {
      await pool.query('UPDATE cf_users SET pin_hash = $1 WHERE id = $2', [newPinHash, userId]);
      return;
    }
    const store = readLocalStore();
    const user = store.users.find((u) => u.id === userId);
    if (user) {
      user.pin_hash = newPinHash;
      writeLocalStore(store);
    }
  }

  async function addAuditLog({ actorId, actorUsername, action, targetUsername, details = null }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'INSERT INTO cf_audit_log (actor_id, actor_username, action, target_username, details) VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id, actor_id, actor_username, action, target_username, details, created_at',
        [actorId ?? null, actorUsername, action, targetUsername, details ? JSON.stringify(details) : null],
      );
      const r = rows[0];
      return {
        id: r.id,
        actorUsername: r.actor_username,
        action: r.action,
        targetUsername: r.target_username,
        details: r.details ?? null,
        createdAt: new Date(r.created_at).toISOString(),
      };
    }

    const store = readLocalStore();
    const nextId = store.audit_logs.reduce((m, l) => Math.max(m, l.id), 0) + 1;
    const entry = {
      id: nextId,
      actor_id: actorId ?? null,
      actor_username: actorUsername,
      action,
      target_username: targetUsername,
      details,
      created_at: new Date().toISOString(),
    };
    store.audit_logs.unshift(entry);
    if (store.audit_logs.length > 400) {
      store.audit_logs = store.audit_logs.slice(0, 400);
    }
    writeLocalStore(store);
    return {
      id: entry.id,
      actorUsername: entry.actor_username,
      action: entry.action,
      targetUsername: entry.target_username,
      details: entry.details ?? null,
      createdAt: entry.created_at,
    };
  }

  async function listAuditLogs(limit = 200) {
    const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 400);
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT id, actor_username, action, target_username, details, created_at FROM cf_audit_log ORDER BY id DESC LIMIT $1',
        [safeLimit],
      );
      return rows.map((r) => ({
        id: r.id,
        actorUsername: r.actor_username,
        action: r.action,
        targetUsername: r.target_username,
        details: r.details ?? null,
        createdAt: new Date(r.created_at).toISOString(),
      }));
    }

    const store = readLocalStore();
    return store.audit_logs.slice(0, safeLimit).map((r) => ({
      id: r.id,
      actorUsername: r.actor_username,
      action: r.action,
      targetUsername: r.target_username,
      details: r.details ?? null,
      createdAt: r.created_at,
    }));
  }

  async function getLedgerState(ledgerId) {
    const targetId = ledgerId || (await resolvePrimaryLedgerId());
    if (!targetId) {
      return {
        ledgerId: 'cad-principal',
        ledgerName: 'Caderneta Principal',
        archived: false,
        data: createInitialAppData(),
        revision: 1,
        updatedAt: new Date().toISOString(),
      };
    }

    if (mode === 'postgres') {
      const { rows } = await pool.query(
        'SELECT id, name, archived, data, revision, updated_at FROM cf_ledgers WHERE id = $1 LIMIT 1',
        [targetId],
      );
      if (!rows[0]) throw new Error('LEDGER_NOT_FOUND');
      return {
        ledgerId: rows[0].id,
        ledgerName: rows[0].name,
        archived: Boolean(rows[0].archived),
        data: rows[0].data,
        revision: rows[0].revision,
        updatedAt: new Date(rows[0].updated_at).toISOString(),
      };
    }

    const store = readLocalStore();
    const ledger = store.ledgers.find((l) => l.id === targetId);
    if (!ledger) throw new Error('LEDGER_NOT_FOUND');
    return {
      ledgerId: ledger.id,
      ledgerName: ledger.name,
      archived: Boolean(ledger.archived),
      data: ledger.data,
      revision: ledger.revision ?? 1,
      updatedAt: ledger.updated_at,
    };
  }

  async function saveLedgerState(ledgerId, nextData, { expectedRevision } = {}) {
    const targetId = ledgerId || (await resolvePrimaryLedgerId());
    if (!targetId) throw new Error('LEDGER_NOT_FOUND');

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const curRes = await client.query(
          'SELECT revision FROM cf_ledgers WHERE id = $1 FOR UPDATE',
          [targetId],
        );
        if (!curRes.rows[0]) {
          throw new Error('LEDGER_NOT_FOUND');
        }
        const currentRev = curRes.rows[0].revision;
        if (
          expectedRevision !== undefined &&
          expectedRevision !== null &&
          Number.isFinite(expectedRevision) &&
          currentRev !== expectedRevision
        ) {
          const err = new Error('REVISION_CONFLICT');
          err.currentRevision = currentRev;
          throw err;
        }
        const upd = await client.query(
          'UPDATE cf_ledgers SET data = $1::jsonb, revision = revision + 1, updated_at = NOW() WHERE id = $2 RETURNING revision, updated_at',
          [JSON.stringify(nextData), targetId],
        );
        await client.query('COMMIT');
        return {
          ledgerId: targetId,
          revision: upd.rows[0].revision,
          updatedAt: new Date(upd.rows[0].updated_at).toISOString(),
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const ledger = store.ledgers.find((l) => l.id === targetId);
    if (!ledger) throw new Error('LEDGER_NOT_FOUND');
    const currentRev = ledger.revision ?? 1;
    if (
      expectedRevision !== undefined &&
      expectedRevision !== null &&
      Number.isFinite(expectedRevision) &&
      currentRev !== expectedRevision
    ) {
      const err = new Error('REVISION_CONFLICT');
      err.currentRevision = currentRev;
      throw err;
    }
    const now = new Date().toISOString();
    ledger.data = nextData;
    ledger.revision = currentRev + 1;
    ledger.updated_at = now;
    writeLocalStore(store);
    return {
      ledgerId: targetId,
      revision: ledger.revision,
      updatedAt: now,
    };
  }

  async function transferContractBetweenLedgers({ sourceLedgerId, targetLedgerId, emprestimoId }) {
    if (!sourceLedgerId || !targetLedgerId || sourceLedgerId === targetLedgerId) {
      throw new Error('INVALID_TRANSFER_TARGET');
    }

    const applyTransfer = (srcData, dstData) => {
      const srcClientes = Array.isArray(srcData.clientes) ? [...srcData.clientes] : [];
      const srcEmps = Array.isArray(srcData.emprestimos) ? [...srcData.emprestimos] : [];
      const dstClientes = Array.isArray(dstData.clientes) ? [...dstData.clientes] : [];
      const dstEmps = Array.isArray(dstData.emprestimos) ? [...dstData.emprestimos] : [];

      const empIdx = srcEmps.findIndex((e) => e.id === emprestimoId);
      if (empIdx < 0) throw new Error('CONTRACT_NOT_FOUND');
      const emp = srcEmps[empIdx];
      const cli = srcClientes.find((c) => c.id === emp.clienteId);
      if (!cli) throw new Error('CLIENT_NOT_FOUND');

      srcEmps.splice(empIdx, 1);
      const clientStillUsedInSource = srcEmps.some((e) => e.clienteId === cli.id);
      const nextSrcClientes = clientStillUsedInSource ? srcClientes : srcClientes.filter((c) => c.id !== cli.id);

      const nextDstClientes = dstClientes.some((c) => c.id === cli.id) ? dstClientes : [...dstClientes, cli];
      const nextDstEmps = dstEmps.some((e) => e.id === emp.id) ? dstEmps : [...dstEmps, emp];

      return {
        clienteNome: cli.nome,
        nextSrcData: { ...srcData, clientes: nextSrcClientes, emprestimos: srcEmps },
        nextDstData: { ...dstData, clientes: nextDstClientes, emprestimos: nextDstEmps },
      };
    };

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ordered = [sourceLedgerId, targetLedgerId].sort();
        await client.query('SELECT id FROM cf_ledgers WHERE id = ANY($1::text[]) FOR UPDATE', [ordered]);

        const srcRes = await client.query('SELECT id, name, data FROM cf_ledgers WHERE id = $1 LIMIT 1', [
          sourceLedgerId,
        ]);
        const dstRes = await client.query('SELECT id, name, data FROM cf_ledgers WHERE id = $1 LIMIT 1', [
          targetLedgerId,
        ]);
        if (!srcRes.rows[0] || !dstRes.rows[0]) throw new Error('LEDGER_NOT_FOUND');

        const { clienteNome, nextSrcData, nextDstData } = applyTransfer(srcRes.rows[0].data, dstRes.rows[0].data);

        await client.query(
          'UPDATE cf_ledgers SET data = $1::jsonb, revision = revision + 1, updated_at = NOW() WHERE id = $2',
          [JSON.stringify(nextSrcData), sourceLedgerId],
        );
        await client.query(
          'UPDATE cf_ledgers SET data = $1::jsonb, revision = revision + 1, updated_at = NOW() WHERE id = $2',
          [JSON.stringify(nextDstData), targetLedgerId],
        );
        await client.query('COMMIT');
        return {
          clienteNome,
          sourceName: srcRes.rows[0].name,
          targetName: dstRes.rows[0].name,
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const src = store.ledgers.find((l) => l.id === sourceLedgerId);
    const dst = store.ledgers.find((l) => l.id === targetLedgerId);
    if (!src || !dst) throw new Error('LEDGER_NOT_FOUND');

    const { clienteNome, nextSrcData, nextDstData } = applyTransfer(src.data, dst.data);
    const now = new Date().toISOString();
    src.data = nextSrcData;
    src.revision = (src.revision ?? 1) + 1;
    src.updated_at = now;
    dst.data = nextDstData;
    dst.revision = (dst.revision ?? 1) + 1;
    dst.updated_at = now;
    writeLocalStore(store);
    return {
      clienteNome,
      sourceName: src.name,
      targetName: dst.name,
    };
  }

  async function getAllLedgersWithData() {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT l.id, l.name, l.owner_user_id, l.data, l.revision, l.archived, l.created_at, l.updated_at,
                u.username AS owner_username, u.display_name AS owner_display_name
           FROM cf_ledgers l
           LEFT JOIN cf_users u ON u.id = l.owner_user_id
          ORDER BY l.archived ASC, l.created_at ASC, l.id ASC`,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        ownerUserId: r.owner_user_id ?? null,
        ownerUsername: r.owner_username ?? null,
        ownerDisplayName: r.owner_display_name ?? null,
        data: r.data,
        revision: r.revision,
        archived: Boolean(r.archived),
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));
    }

    const store = readLocalStore();
    const userById = new Map(store.users.map((u) => [u.id, u]));
    return store.ledgers.map((l) => {
      const owner = l.owner_user_id ? userById.get(l.owner_user_id) : null;
      return {
        id: l.id,
        name: l.name,
        ownerUserId: l.owner_user_id ?? null,
        ownerUsername: owner?.username ?? null,
        ownerDisplayName: owner?.display_name ?? null,
        data: l.data,
        revision: l.revision ?? 1,
        archived: Boolean(l.archived),
        createdAt: l.created_at,
        updatedAt: l.updated_at,
      };
    });
  }

  async function restoreAllLedgersBackup(backupV2) {
    const users = await listUsers();
    const userByUsername = new Map(users.map((u) => [u.username.toLowerCase(), u]));

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('LOCK TABLE cf_ledgers IN EXCLUSIVE MODE');
        await client.query('DELETE FROM cf_user_ledgers');
        await client.query('DELETE FROM cf_ledgers');

        for (const item of backupV2.ledgers) {
          const owner = item.ownerUsername ? userByUsername.get(item.ownerUsername.toLowerCase()) : null;
          await client.query(
            'INSERT INTO cf_ledgers (id, name, owner_user_id, data, revision, archived) VALUES ($1, $2, $3, $4::jsonb, 1, $5)',
            [item.id, item.name, owner?.id ?? null, JSON.stringify(item.data), Boolean(item.archived)],
          );
          if (owner) {
            await client.query(
              'INSERT INTO cf_user_ledgers (user_id, ledger_id, is_default) VALUES ($1, $2, TRUE) ON CONFLICT DO NOTHING',
              [owner.id, item.id],
            );
          }
        }
        await client.query('COMMIT');
        return;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const now = new Date().toISOString();
    store.ledgers = [];
    store.user_ledgers = [];

    for (const item of backupV2.ledgers) {
      const owner = item.ownerUsername ? userByUsername.get(item.ownerUsername.toLowerCase()) : null;
      store.ledgers.push({
        id: item.id,
        name: item.name,
        owner_user_id: owner?.id ?? null,
        data: item.data,
        revision: 1,
        archived: Boolean(item.archived),
        created_at: now,
        updated_at: now,
      });
      if (owner) {
        const hasAny = store.user_ledgers.some((ul) => ul.user_id === owner.id);
        store.user_ledgers.push({
          user_id: owner.id,
          ledger_id: item.id,
          is_default: !hasAny,
        });
      }
    }
    writeLocalStore(store);
  }

  function normalizeReceiptRow(row) {
    if (!row) return null;
    return {
      code: row.code,
      ledgerId: row.ledger_id,
      paymentRefKey: row.payment_ref_key,
      payload: row.payload,
      status: row.status === 'revoked' ? 'revoked' : 'active',
      createdBy: row.created_by ?? null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    };
  }

  async function createOrReuseReceipt({ code, ledgerId, paymentRefKey, payload, userId = null }) {
    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [ledgerId, paymentRefKey],
        );
        const existing = await client.query(
          `SELECT code, ledger_id, payment_ref_key, payload, status, created_by, created_at, revoked_at
             FROM cf_receipts
            WHERE ledger_id = $1 AND payment_ref_key = $2 AND status = 'active'
            ORDER BY created_at DESC
            LIMIT 1`,
          [ledgerId, paymentRefKey],
        );
        if (existing.rows[0]) {
          await client.query('COMMIT');
          return { receipt: normalizeReceiptRow(existing.rows[0]), reused: true };
        }
        const conflict = await client.query('SELECT code FROM cf_receipts WHERE code = $1 LIMIT 1', [code]);
        if (conflict.rows[0]) {
          throw new Error('RECEIPT_CODE_CONFLICT');
        }
        const inserted = await client.query(
          `INSERT INTO cf_receipts (code, ledger_id, payment_ref_key, payload, status, created_by)
           VALUES ($1, $2, $3, $4::jsonb, 'active', $5)
           RETURNING code, ledger_id, payment_ref_key, payload, status, created_by, created_at, revoked_at`,
          [code, ledgerId, paymentRefKey, JSON.stringify(payload), userId],
        );
        await client.query('COMMIT');
        return { receipt: normalizeReceiptRow(inserted.rows[0]), reused: false };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const existing = store.receipts.find(
      (r) => r.ledger_id === ledgerId && r.payment_ref_key === paymentRefKey && r.status === 'active',
    );
    if (existing) {
      return { receipt: normalizeReceiptRow(existing), reused: true };
    }
    if (store.receipts.some((r) => r.code === code)) {
      throw new Error('RECEIPT_CODE_CONFLICT');
    }
    const now = new Date().toISOString();
    const record = {
      code,
      ledger_id: ledgerId,
      payment_ref_key: paymentRefKey,
      payload,
      status: 'active',
      created_by: userId,
      created_at: now,
      revoked_at: null,
    };
    store.receipts.push(record);
    writeLocalStore(store);
    return { receipt: normalizeReceiptRow(record), reused: false };
  }

  async function getReceiptByCode(code) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT code, ledger_id, payment_ref_key, payload, status, created_by, created_at, revoked_at
           FROM cf_receipts
          WHERE code = $1
          LIMIT 1`,
        [code],
      );
      return normalizeReceiptRow(rows[0] ?? null);
    }
    const store = readLocalStore();
    const found = store.receipts.find((r) => r.code === code);
    return normalizeReceiptRow(found ?? null);
  }

  async function revokeReceiptsByPaymentRef({ ledgerId, paymentRefKey }) {
    if (mode === 'postgres') {
      const { rowCount } = await pool.query(
        `UPDATE cf_receipts
            SET status = 'revoked', revoked_at = NOW()
          WHERE ledger_id = $1 AND payment_ref_key = $2 AND status = 'active'`,
        [ledgerId, paymentRefKey],
      );
      return rowCount ?? 0;
    }
    const store = readLocalStore();
    const now = new Date().toISOString();
    let changed = 0;
    for (const r of store.receipts) {
      if (r.ledger_id === ledgerId && r.payment_ref_key === paymentRefKey && r.status === 'active') {
        r.status = 'revoked';
        r.revoked_at = now;
        changed += 1;
      }
    }
    if (changed > 0) {
      writeLocalStore(store);
    }
    return changed;
  }

  function normalizeClientPortalRow(row) {
    if (!row) return null;
    return {
      token: row.token,
      ledgerId: row.ledger_id,
      clienteId: row.cliente_id,
      status: row.status === 'revoked' ? 'revoked' : 'active',
      requirePhoneLast4: row.require_phone_last4 !== false,
      createdBy: row.created_by ?? null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
      lastAccessedAt: row.last_accessed_at ? new Date(row.last_accessed_at).toISOString() : null,
    };
  }

  async function createOrReuseClientPortal({
    token,
    ledgerId,
    clienteId,
    requirePhoneLast4 = true,
    userId = null,
    rotate = false,
  }) {
    const reqLast4 = requirePhoneLast4 !== false;

    if (mode === 'postgres') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [ledgerId, `portal:${clienteId}`],
        );

        if (!rotate) {
          const existing = await client.query(
            `SELECT token, ledger_id, cliente_id, status, require_phone_last4, created_by, created_at, revoked_at, last_accessed_at
               FROM cf_client_portals
              WHERE ledger_id = $1 AND cliente_id = $2 AND status = 'active'
              ORDER BY created_at DESC
              LIMIT 1`,
            [ledgerId, clienteId],
          );
          if (existing.rows[0]) {
            let row = existing.rows[0];
            if (Boolean(row.require_phone_last4) !== reqLast4) {
              const updated = await client.query(
                `UPDATE cf_client_portals
                    SET require_phone_last4 = $2
                  WHERE token = $1
                  RETURNING token, ledger_id, cliente_id, status, require_phone_last4, created_by, created_at, revoked_at, last_accessed_at`,
                [row.token, reqLast4],
              );
              row = updated.rows[0] ?? row;
            }
            await client.query('COMMIT');
            return { portal: normalizeClientPortalRow(row), reused: true };
          }
        } else {
          await client.query(
            `UPDATE cf_client_portals
                SET status = 'revoked', revoked_at = NOW()
              WHERE ledger_id = $1 AND cliente_id = $2 AND status = 'active'`,
            [ledgerId, clienteId],
          );
        }

        const conflict = await client.query('SELECT token FROM cf_client_portals WHERE token = $1 LIMIT 1', [token]);
        if (conflict.rows[0]) {
          throw new Error('PORTAL_TOKEN_CONFLICT');
        }

        const inserted = await client.query(
          `INSERT INTO cf_client_portals (token, ledger_id, cliente_id, status, require_phone_last4, created_by)
           VALUES ($1, $2, $3, 'active', $4, $5)
           RETURNING token, ledger_id, cliente_id, status, require_phone_last4, created_by, created_at, revoked_at, last_accessed_at`,
          [token, ledgerId, clienteId, reqLast4, userId],
        );
        await client.query('COMMIT');
        return { portal: normalizeClientPortalRow(inserted.rows[0]), reused: false };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const store = readLocalStore();
    const now = new Date().toISOString();
    if (!rotate) {
      const existing = store.client_portals.find(
        (p) => p.ledger_id === ledgerId && p.cliente_id === clienteId && p.status === 'active',
      );
      if (existing) {
        if (Boolean(existing.require_phone_last4 !== false) !== reqLast4) {
          existing.require_phone_last4 = reqLast4;
          writeLocalStore(store);
        }
        return { portal: normalizeClientPortalRow(existing), reused: true };
      }
    } else {
      for (const p of store.client_portals) {
        if (p.ledger_id === ledgerId && p.cliente_id === clienteId && p.status === 'active') {
          p.status = 'revoked';
          p.revoked_at = now;
        }
      }
    }

    if (store.client_portals.some((p) => p.token === token)) {
      throw new Error('PORTAL_TOKEN_CONFLICT');
    }

    const record = {
      token,
      ledger_id: ledgerId,
      cliente_id: clienteId,
      status: 'active',
      require_phone_last4: reqLast4,
      created_by: userId,
      created_at: now,
      revoked_at: null,
      last_accessed_at: null,
    };
    store.client_portals.push(record);
    writeLocalStore(store);
    return { portal: normalizeClientPortalRow(record), reused: false };
  }

  async function getActiveClientPortalForClient({ ledgerId, clienteId }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT token, ledger_id, cliente_id, status, require_phone_last4, created_by, created_at, revoked_at, last_accessed_at
           FROM cf_client_portals
          WHERE ledger_id = $1 AND cliente_id = $2 AND status = 'active'
          ORDER BY created_at DESC
          LIMIT 1`,
        [ledgerId, clienteId],
      );
      return normalizeClientPortalRow(rows[0] ?? null);
    }
    const store = readLocalStore();
    const found = store.client_portals.find(
      (p) => p.ledger_id === ledgerId && p.cliente_id === clienteId && p.status === 'active',
    );
    return normalizeClientPortalRow(found ?? null);
  }

  async function revokeClientPortal({ ledgerId, clienteId }) {
    if (mode === 'postgres') {
      const { rowCount } = await pool.query(
        `UPDATE cf_client_portals
            SET status = 'revoked', revoked_at = NOW()
          WHERE ledger_id = $1 AND cliente_id = $2 AND status = 'active'`,
        [ledgerId, clienteId],
      );
      return rowCount ?? 0;
    }
    const store = readLocalStore();
    const now = new Date().toISOString();
    let changed = 0;
    for (const p of store.client_portals) {
      if (p.ledger_id === ledgerId && p.cliente_id === clienteId && p.status === 'active') {
        p.status = 'revoked';
        p.revoked_at = now;
        changed += 1;
      }
    }
    if (changed > 0) {
      writeLocalStore(store);
    }
    return changed;
  }

  async function getClientPortalContext(token, { touchAccess = false } = {}) {
    let portalRow = null;
    let ledgerRow = null;
    let receiptRows = [];

    if (mode === 'postgres') {
      const pRes = await pool.query(
        `SELECT token, ledger_id, cliente_id, status, require_phone_last4, created_by, created_at, revoked_at, last_accessed_at
           FROM cf_client_portals
          WHERE token = $1
          LIMIT 1`,
        [token],
      );
      portalRow = pRes.rows[0] ?? null;
      if (!portalRow) return null;

      const lRes = await pool.query(
        `SELECT id, name, archived, data
           FROM cf_ledgers
          WHERE id = $1
          LIMIT 1`,
        [portalRow.ledger_id],
      );
      ledgerRow = lRes.rows[0] ?? null;
      if (!ledgerRow) return null;

      const portal = normalizeClientPortalRow(portalRow);
      const data = ledgerRow.data ?? {};
      const clientes = Array.isArray(data.clientes) ? data.clientes : [];
      const cliente = clientes.find((c) => c.id === portal.clienteId) ?? null;
      if (!cliente) {
        return { portal, missingClient: true };
      }
      const emprestimos = (Array.isArray(data.emprestimos) ? data.emprestimos : []).filter(
        (e) => e.clienteId === cliente.id,
      );

      if (emprestimos.length > 0 && portal.status === 'active') {
        const refPrefixes = emprestimos.map((e) => `emp:${e.id}:%`);
        const rRes = await pool.query(
          `SELECT code, payment_ref_key
             FROM cf_receipts
            WHERE ledger_id = $1 AND status = 'active' AND payment_ref_key LIKE ANY($2)`,
          [portal.ledgerId, refPrefixes],
        );
        receiptRows = rRes.rows;
      }

      if (touchAccess && portal.status === 'active') {
        const now = new Date();
        await pool.query('UPDATE cf_client_portals SET last_accessed_at = $2 WHERE token = $1', [token, now]);
        portal.lastAccessedAt = now.toISOString();
      }

      const receiptCodeByRef = {};
      for (const r of receiptRows) {
        if (r.payment_ref_key && r.code) {
          receiptCodeByRef[r.payment_ref_key] = r.code;
        }
      }

      return {
        portal,
        ledger: {
          id: ledgerRow.id,
          name: ledgerRow.name,
          archived: Boolean(ledgerRow.archived),
        },
        pixConfig: data.pixConfig ?? null,
        cliente,
        emprestimos,
        receiptCodeByRef,
      };
    }

    const store = readLocalStore();
    portalRow = store.client_portals.find((p) => p.token === token) ?? null;
    if (!portalRow) return null;
    ledgerRow = store.ledgers.find((l) => l.id === portalRow.ledger_id) ?? null;
    if (!ledgerRow) return null;

    if (touchAccess && portalRow.status === 'active') {
      portalRow.last_accessed_at = new Date().toISOString();
      writeLocalStore(store);
    }

    const portal = normalizeClientPortalRow(portalRow);
    const data = ledgerRow.data ?? {};
    const clientes = Array.isArray(data.clientes) ? data.clientes : [];
    const cliente = clientes.find((c) => c.id === portal.clienteId) ?? null;
    if (!cliente) {
      return { portal, missingClient: true };
    }
    const emprestimos = (Array.isArray(data.emprestimos) ? data.emprestimos : []).filter(
      (e) => e.clienteId === cliente.id,
    );
    const prefixes = emprestimos.map((e) => `emp:${e.id}:`);
    const receiptCodeByRef = {};
    for (const r of store.receipts) {
      if (
        r.ledger_id === portal.ledgerId &&
        r.status === 'active' &&
        prefixes.some((pref) => String(r.payment_ref_key ?? '').startsWith(pref))
      ) {
        receiptCodeByRef[r.payment_ref_key] = r.code;
      }
    }

    return {
      portal,
      ledger: {
        id: ledgerRow.id,
        name: ledgerRow.name,
        archived: Boolean(ledgerRow.archived),
      },
      pixConfig: data.pixConfig ?? null,
      cliente,
      emprestimos,
      receiptCodeByRef,
    };
  }

  function normalizeLoanDocumentMeta(row) {
    if (!row) return null;
    return {
      id: row.id,
      ledgerId: row.ledger_id,
      emprestimoId: row.emprestimo_id,
      clienteId: row.cliente_id,
      docType: row.doc_type,
      filename: row.filename,
      mimeType: row.mime_type,
      byteSize: Number(row.byte_size ?? 0),
      sha256: row.sha256,
      uploadedByUserId: row.uploaded_by_user_id ?? null,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ''),
    };
  }

  function getLocalDocumentsDir() {
    return path.join(dataDir, 'documents');
  }

  async function saveLoanDocument({
    id,
    ledgerId,
    emprestimoId,
    clienteId,
    docType,
    filename,
    mimeType,
    buffer,
    sha256,
    userId,
  }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `INSERT INTO cf_loan_documents
          (id, ledger_id, emprestimo_id, cliente_id, doc_type, filename, mime_type, byte_size, sha256, content, uploaded_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, ledger_id, emprestimo_id, cliente_id, doc_type, filename, mime_type, byte_size, sha256, uploaded_by_user_id, created_at`,
        [id, ledgerId, emprestimoId, clienteId, docType, filename, mimeType, buffer.length, sha256, buffer, userId ?? null],
      );
      return normalizeLoanDocumentMeta(rows[0]);
    }

    ensureDataDir();
    const docsDir = getLocalDocumentsDir();
    fs.mkdirSync(docsDir, { recursive: true, mode: 0o700 });
    const filePath = path.join(docsDir, `${id}.bin`);
    fs.writeFileSync(filePath, buffer, { mode: 0o600 });

    const store = readLocalStore();
    const record = {
      id,
      ledger_id: ledgerId,
      emprestimo_id: emprestimoId,
      cliente_id: clienteId,
      doc_type: docType,
      filename,
      mime_type: mimeType,
      byte_size: buffer.length,
      sha256,
      uploaded_by_user_id: userId ?? null,
      created_at: new Date().toISOString(),
    };
    store.loan_documents.push(record);
    writeLocalStore(store);
    return normalizeLoanDocumentMeta(record);
  }

  async function listLoanDocuments({ ledgerId, emprestimoId }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT id, ledger_id, emprestimo_id, cliente_id, doc_type, filename, mime_type, byte_size, sha256, uploaded_by_user_id, created_at
           FROM cf_loan_documents
          WHERE ledger_id = $1 AND emprestimo_id = $2
          ORDER BY created_at DESC`,
        [ledgerId, emprestimoId],
      );
      return rows.map(normalizeLoanDocumentMeta);
    }

    const store = readLocalStore();
    return store.loan_documents
      .filter((d) => d.ledger_id === ledgerId && d.emprestimo_id === emprestimoId)
      .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
      .map(normalizeLoanDocumentMeta);
  }

  async function getLoanDocumentFile({ ledgerId, documentId }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `SELECT id, ledger_id, emprestimo_id, cliente_id, doc_type, filename, mime_type, byte_size, sha256, content, uploaded_by_user_id, created_at
           FROM cf_loan_documents
          WHERE ledger_id = $1 AND id = $2
          LIMIT 1`,
        [ledgerId, documentId],
      );
      if (!rows[0]) return null;
      return {
        meta: normalizeLoanDocumentMeta(rows[0]),
        buffer: Buffer.isBuffer(rows[0].content) ? rows[0].content : Buffer.from(rows[0].content),
      };
    }

    const store = readLocalStore();
    const record = store.loan_documents.find((d) => d.ledger_id === ledgerId && d.id === documentId);
    if (!record) return null;
    const filePath = path.join(getLocalDocumentsDir(), `${record.id}.bin`);
    if (!fs.existsSync(filePath)) return null;
    return {
      meta: normalizeLoanDocumentMeta(record),
      buffer: fs.readFileSync(filePath),
    };
  }

  async function deleteLoanDocument({ ledgerId, documentId }) {
    if (mode === 'postgres') {
      const { rows } = await pool.query(
        `DELETE FROM cf_loan_documents
          WHERE ledger_id = $1 AND id = $2
          RETURNING id, ledger_id, emprestimo_id, cliente_id, doc_type, filename, mime_type, byte_size, sha256, uploaded_by_user_id, created_at`,
        [ledgerId, documentId],
      );
      return normalizeLoanDocumentMeta(rows[0] ?? null);
    }

    const store = readLocalStore();
    const idx = store.loan_documents.findIndex((d) => d.ledger_id === ledgerId && d.id === documentId);
    if (idx < 0) return null;
    const [removed] = store.loan_documents.splice(idx, 1);
    writeLocalStore(store);
    const filePath = path.join(getLocalDocumentsDir(), `${removed.id}.bin`);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignora erro de limpeza de arquivo local
    }
    return normalizeLoanDocumentMeta(removed);
  }

  async function getSharedState(ledgerId = null) {
    return getLedgerState(ledgerId);
  }

  async function saveSharedState(nextData, ledgerId = null, opts = {}) {
    return saveLedgerState(ledgerId, nextData, opts);
  }

  return {
    init,
    getStorageMode: () => mode,
    getSessionSecret: () => sessionSecret,
    getSetupToken: () => setupToken,
    hasAnyUser,
    findUserByUsername,
    findUserById,
    listUsers,
    listAllLedgers,
    listUserLedgers,
    userCanAccessLedger,
    getDefaultLedgerIdForUser,
    createInitialUser,
    createLedger,
    updateLedger,
    deleteLedger,
    setUserLedgers,
    transferContractBetweenLedgers,
    getAllLedgersWithData,
    restoreAllLedgersBackup,
    createUser,
    createOperatorUser,
    updateUserAccess,
    deleteUserByAdmin,
    deleteOperatorUser,
    recordLogin,
    bumpSessionVersion,
    updateUserPassword,
    updateUserPinHash,
    addAuditLog,
    listAuditLogs,
    getLedgerState,
    saveLedgerState,
    createOrReuseReceipt,
    getReceiptByCode,
    revokeReceiptsByPaymentRef,
    createOrReuseClientPortal,
    getActiveClientPortalForClient,
    revokeClientPortal,
    getClientPortalContext,
    saveLoanDocument,
    listLoanDocuments,
    getLoanDocumentFile,
    deleteLoanDocument,
    getState: getSharedState,
    saveState: saveSharedState,
    close: async () => {
      if (pool) await pool.end();
    },
  };
}
