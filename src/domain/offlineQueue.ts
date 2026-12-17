import {
  aplicarAbatimentoCapital,
  aplicarAporteCapital,
  normalizeReceiptCode,
  quitarEmprestimo,
  registrarPagamentoDividaFixa,
  registrarPagamentoJuro,
} from './finance';
import { normalizeData } from './storage';
import type {
  CaixaFacilData,
  CategoriaCaixaAvulso,
  FormaPagamento,
  MovimentoCaixaAvulso,
  TipoMovimentoCaixa,
} from './types';

export interface OfflineSnapshot {
  ledgerId: string;
  ledgerName: string;
  archived: boolean;
  revision: number;
  savedAtISO: string;
  data: CaixaFacilData;
}

export type OfflineQueuedAction =
  | {
      clientMutationId: string;
      ledgerId: string;
      createdAt: string;
      type: 'receive_interest';
      payload: {
        emprestimoId: string;
        competencia: string;
        pgId: string;
        formaPagamento: FormaPagamento;
        valorPagoCents?: number;
        dataPagamento: string;
        codigoComprovante?: string;
        observacao?: string;
      };
    }
  | {
      clientMutationId: string;
      ledgerId: string;
      createdAt: string;
      type: 'capital_movement';
      payload: {
        emprestimoId: string;
        movId: string;
        subtipo: 'divida_fixa' | 'abatimento' | 'quitacao' | 'aporte';
        valorCents: number;
        novoJuroCents?: number;
        formaPagamento?: FormaPagamento;
        codigoComprovante?: string;
        data: string;
        observacao?: string;
      };
    }
  | {
      clientMutationId: string;
      ledgerId: string;
      createdAt: string;
      type: 'manual_cash';
      payload: {
        movId: string;
        tipo: TipoMovimentoCaixa;
        categoria: CategoriaCaixaAvulso;
        data: string;
        valorCents: number;
        descricao: string;
        socioId?: string;
        criadoEm: string;
      };
    };

const SNAP_PREFIX = 'caixafacil:offline:snap:v1:';
const QUEUE_PREFIX = 'caixafacil:offline:queue:v1:';
const USER_CTX_KEY = 'caixafacil:offline:userctx:v1';

export interface OfflineUserContext {
  username: string;
  displayName: string | null;
  role: 'admin' | 'manager' | 'user' | 'viewer';
  permissions: Record<string, boolean>;
  ledgers: { id: string; name: string; ownerUserId: number | null; ownerUsername: string | null; ownerDisplayName: string | null; revision: number; archived: boolean; isDefault?: boolean; createdAt: string; updatedAt: string }[];
  defaultLedgerId: string | null;
}

export function saveOfflineUserContext(ctx: OfflineUserContext): void {
  try {
    localStorage.setItem(USER_CTX_KEY, JSON.stringify(ctx));
  } catch {
    // ignore
  }
}

export function loadOfflineUserContext(): OfflineUserContext | null {
  try {
    const raw = localStorage.getItem(USER_CTX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineUserContext>;
    if (!parsed || typeof parsed.username !== 'string' || !parsed.username) return null;
    return parsed as OfflineUserContext;
  } catch {
    return null;
  }
}

function getSnapKey(username: string, ledgerId: string): string {
  return `${SNAP_PREFIX}${username}:${ledgerId}`;
}

function getQueueKey(username: string, ledgerId: string): string {
  return `${QUEUE_PREFIX}${username}:${ledgerId}`;
}

export function saveOfflineSnapshot(username: string, snap: OfflineSnapshot): void {
  try {
    localStorage.setItem(getSnapKey(username, snap.ledgerId), JSON.stringify(snap));
  } catch {
    // Ignora se quota de armazenamento estiver cheia
  }
}

export function loadOfflineSnapshot(username: string, ledgerId: string): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(getSnapKey(username, ledgerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.ledgerId || !parsed.data) {
      return null;
    }
    return {
      ledgerId: String(parsed.ledgerId),
      ledgerName: typeof parsed.ledgerName === 'string' ? parsed.ledgerName : 'Caderneta',
      archived: Boolean(parsed.archived),
      revision: typeof parsed.revision === 'number' ? parsed.revision : 1,
      savedAtISO: typeof parsed.savedAtISO === 'string' ? parsed.savedAtISO : new Date().toISOString(),
      data: normalizeData(parsed.data),
    };
  } catch {
    return null;
  }
}

export function loadOfflineQueue(username: string, ledgerId: string): OfflineQueuedAction[] {
  try {
    const raw = localStorage.getItem(getQueueKey(username, ledgerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueuedAction =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.clientMutationId === 'string' &&
        typeof item.ledgerId === 'string' &&
        typeof item.type === 'string',
    );
  } catch {
    return [];
  }
}

export function saveOfflineQueue(username: string, ledgerId: string, actions: OfflineQueuedAction[]): void {
  try {
    if (actions.length === 0) {
      localStorage.removeItem(getQueueKey(username, ledgerId));
    } else {
      localStorage.setItem(getQueueKey(username, ledgerId), JSON.stringify(actions));
    }
  } catch {
    // Ignora erro de localStorage
  }
}

export function clearAllOfflineData(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(SNAP_PREFIX) || k.startsWith(QUEUE_PREFIX))) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
    }
    localStorage.removeItem(USER_CTX_KEY);
  } catch {
    // Ignora erro em ambiente sem localStorage
  }
}

export function isNetworkConnectionError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (typeof status === 'number') {
    return false;
  }
  if (err instanceof TypeError) return true;
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch')
  );
}

export type ApplyActionResult =
  | { ok: true; data: CaixaFacilData; alreadyApplied: boolean }
  | { ok: false; reason: string };

export function applyOfflineActionToData(
  currentData: CaixaFacilData,
  action: OfflineQueuedAction,
): ApplyActionResult {
  if (action.type === 'receive_interest') {
    const {
      emprestimoId,
      competencia,
      pgId,
      formaPagamento,
      valorPagoCents,
      dataPagamento,
      codigoComprovante,
      observacao,
    } = action.payload;
    const emp = currentData.emprestimos.find((e) => e.id === emprestimoId);
    if (!emp) {
      return { ok: false, reason: 'Contrato não existe mais no servidor.' };
    }
    if (emp.pagamentosJuros.some((p) => p.id === pgId)) {
      return { ok: true, data: currentData, alreadyApplied: true };
    }
    if (emp.pagamentosJuros.some((p) => p.competencia === competencia)) {
      return { ok: false, reason: `A competência ${competencia} já foi paga por outro operador.` };
    }
    const nextEmp = registrarPagamentoJuro(emp, competencia, {
      id: pgId,
      formaPagamento,
      valorPago: valorPagoCents,
      dataPagamento,
      codigoComprovante: normalizeReceiptCode(codigoComprovante),
      observacao,
    });
    return {
      ok: true,
      alreadyApplied: false,
      data: {
        ...currentData,
        emprestimos: currentData.emprestimos.map((e) => (e.id === emprestimoId ? nextEmp : e)),
      },
    };
  }

  if (action.type === 'capital_movement') {
    const {
      emprestimoId,
      movId,
      subtipo,
      valorCents,
      novoJuroCents,
      formaPagamento,
      codigoComprovante,
      data,
      observacao,
    } = action.payload;
    const emp = currentData.emprestimos.find((e) => e.id === emprestimoId);
    if (!emp) {
      return { ok: false, reason: 'Contrato não existe mais no servidor.' };
    }
    if (emp.movimentosCapital.some((m) => m.id === movId)) {
      return { ok: true, data: currentData, alreadyApplied: true };
    }
    if (emp.status === 'quitado') {
      return { ok: false, reason: 'Este contrato já foi quitado no servidor.' };
    }

    let nextEmp = emp;
    const cleanCode = normalizeReceiptCode(codigoComprovante);
    if (subtipo === 'divida_fixa') {
      nextEmp = registrarPagamentoDividaFixa(emp, {
        id: movId,
        valorPagoCents: valorCents,
        dataPagamento: data,
        formaPagamento: formaPagamento ?? 'Pix',
        codigoComprovante: cleanCode,
        observacao,
      });
    } else if (subtipo === 'abatimento') {
      nextEmp = aplicarAbatimentoCapital(emp, valorCents, {
        id: movId,
        data,
        novoJuroMensalCents: novoJuroCents,
        formaPagamento,
        codigoComprovante: cleanCode,
        observacao,
      });
    } else if (subtipo === 'quitacao') {
      nextEmp = quitarEmprestimo(emp, {
        id: movId,
        data,
        formaPagamento,
        codigoComprovante: cleanCode,
        observacao,
      });
    } else if (subtipo === 'aporte') {
      nextEmp = aplicarAporteCapital(emp, valorCents, {
        id: movId,
        data,
        novoJuroMensalCents: novoJuroCents,
        observacao,
      });
    }

    return {
      ok: true,
      alreadyApplied: false,
      data: {
        ...currentData,
        emprestimos: currentData.emprestimos.map((e) => (e.id === emprestimoId ? nextEmp : e)),
      },
    };
  }

  if (action.type === 'manual_cash') {
    const { movId, tipo, categoria, data, valorCents, descricao, socioId, criadoEm } = action.payload;
    const list = currentData.movimentosCaixa ?? [];
    if (list.some((m) => m.id === movId)) {
      return { ok: true, data: currentData, alreadyApplied: true };
    }
    const novo: MovimentoCaixaAvulso = {
      id: movId,
      tipo,
      categoria,
      data,
      valorCents,
      descricao,
      ...(socioId ? { socioId } : {}),
      criadoEm,
    };
    return {
      ok: true,
      alreadyApplied: false,
      data: {
        ...currentData,
        movimentosCaixa: [...list, novo],
      },
    };
  }

  return { ok: false, reason: 'Operação offline desconhecida.' };
}

export interface FlushQueueResult {
  syncedCount: number;
  remaining: OfflineQueuedAction[];
  conflicts: { action: OfflineQueuedAction; reason: string }[];
  pausedReason: 'auth' | 'pin' | 'network' | 'permission' | null;
  latestState?: {
    data: CaixaFacilData;
    revision: number;
  };
}

export async function flushOfflineQueue(params: {
  actions: OfflineQueuedAction[];
  fetchLatest: () => Promise<{ data: CaixaFacilData; revision: number }>;
  saveLatest: (data: CaixaFacilData, expectedRevision: number) => Promise<{ revision: number }>;
  maxConflictRetries?: number;
}): Promise<FlushQueueResult> {
  const { actions, fetchLatest, saveLatest, maxConflictRetries = 2 } = params;
  if (actions.length === 0) {
    return { syncedCount: 0, remaining: [], conflicts: [], pausedReason: null };
  }

  const remaining = [...actions];
  const conflicts: { action: OfflineQueuedAction; reason: string }[] = [];
  let syncedCount = 0;
  let latestState: { data: CaixaFacilData; revision: number } | undefined;

  while (remaining.length > 0) {
    const currentAction = remaining[0];
    let attempt = 0;
    let resolvedCurrent = false;

    while (!resolvedCurrent) {
      let fetched: { data: CaixaFacilData; revision: number };
      try {
        fetched = await fetchLatest();
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          return { syncedCount, remaining, conflicts, pausedReason: 'auth', latestState };
        }
        if (status === 423) {
          return { syncedCount, remaining, conflicts, pausedReason: 'pin', latestState };
        }
        return { syncedCount, remaining, conflicts, pausedReason: 'network', latestState };
      }

      latestState = fetched;
      const applied = applyOfflineActionToData(fetched.data, currentAction);
      if (!applied.ok) {
        conflicts.push({ action: currentAction, reason: applied.reason });
        remaining.shift();
        resolvedCurrent = true;
        break;
      }
      if (applied.alreadyApplied) {
        syncedCount += 1;
        remaining.shift();
        resolvedCurrent = true;
        break;
      }

      try {
        const saved = await saveLatest(applied.data, fetched.revision);
        latestState = { data: applied.data, revision: saved.revision };
        syncedCount += 1;
        remaining.shift();
        resolvedCurrent = true;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 409 && attempt < maxConflictRetries) {
          attempt += 1;
          continue;
        }
        if (status === 401) {
          return { syncedCount, remaining, conflicts, pausedReason: 'auth', latestState };
        }
        if (status === 423) {
          return { syncedCount, remaining, conflicts, pausedReason: 'pin', latestState };
        }
        if (status === 403 || status === 400 || status === 404) {
          const msg = err instanceof Error ? err.message : 'Operação recusada pelo servidor.';
          conflicts.push({ action: currentAction, reason: msg });
          remaining.shift();
          resolvedCurrent = true;
          break;
        }
        return { syncedCount, remaining, conflicts, pausedReason: 'network', latestState };
      }
    }
  }

  return { syncedCount, remaining, conflicts, pausedReason: null, latestState };
}
