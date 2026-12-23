import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function emptyStore() {
  return {
    users: [],
    states: {},
    meta: {},
    audit_logs: [],
    ledgers: [],
    user_ledgers: [],
    receipts: [],
    client_portals: [],
    loan_documents: [],
  };
}

function normalizeStore(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return emptyStore();
  }
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    states: parsed.states && typeof parsed.states === 'object' ? parsed.states : {},
    meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
    audit_logs: Array.isArray(parsed.audit_logs) ? parsed.audit_logs : [],
    ledgers: Array.isArray(parsed.ledgers) ? parsed.ledgers : [],
    user_ledgers: Array.isArray(parsed.user_ledgers) ? parsed.user_ledgers : [],
    receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
    client_portals: Array.isArray(parsed.client_portals) ? parsed.client_portals : [],
    loan_documents: Array.isArray(parsed.loan_documents) ? parsed.loan_documents : [],
  };
}

/**
 * Gerencia leitura em cache (invalidação por mtimeMs/ctimeMs/size) e gravação atômica
 * do armazenamento JSON local quando DATABASE_URL não está configurado.
 */
export function createLocalStore({ dataDir, localFile }) {
  let cachedStore = null;
  let cachedStamp = null;

  function resetCache() {
    cachedStore = null;
    cachedStamp = null;
  }

  function ensureDataDir() {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    fs.accessSync(dataDir, fs.constants.W_OK);
  }

  function readLocalStore() {
    let stat;
    try {
      stat = fs.statSync(localFile);
    } catch {
      resetCache();
      return emptyStore();
    }

    const stamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
    if (cachedStore && cachedStamp === stamp) {
      return structuredClone(cachedStore);
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(localFile, 'utf8'));
      const normalized = normalizeStore(parsed);
      cachedStore = structuredClone(normalized);
      cachedStamp = stamp;
      return normalized;
    } catch {
      resetCache();
      return emptyStore();
    }
  }

  function writeLocalStore(store) {
    ensureDataDir();
    const normalized = normalizeStore(store);
    const tmp = path.join(dataDir, `caixafacil-db.${crypto.randomBytes(6).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, localFile);

    try {
      const stat = fs.statSync(localFile);
      cachedStore = structuredClone(normalized);
      cachedStamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
    } catch {
      resetCache();
    }
  }

  return {
    ensureDataDir,
    readLocalStore,
    writeLocalStore,
    resetCache,
  };
}
