import type {
  CustomPermissions,
  UserPermissions,
  UserRole,
  UserStatus,
} from '../../shared/permissions.mjs';
import type { LedgerMonthSummary } from '../../shared/ledgerSummary.mjs';
import type { CaixaFacilData, FullBackupV2, LoanDocumentRecord, LoanDocumentType } from './types';

export type { CustomPermissions, PermissionKey, UserPermissions, UserRole, UserStatus } from '../../shared/permissions.mjs';
export type { LedgerMonthSummary } from '../../shared/ledgerSummary.mjs';
export type StorageMode = 'postgres' | 'local-file' | 'browser-local';

export interface LedgerItem {
  id: string;
  name: string;
  ownerUserId: number | null;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
  revision: number;
  archived: boolean;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerClientPreview {
  id: string;
  nome: string;
  telefone: string;
  ativo: boolean;
}

export interface LedgerSummaryItem {
  id: string;
  name: string;
  ownerUserId: number | null;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
  archived: boolean;
  revision: number;
  updatedAt: string;
  summary: LedgerMonthSummary;
  clientsPreview: LedgerClientPreview[];
}

export interface LedgerOverviewTotals extends LedgerMonthSummary {
  ledgersAtivas: number;
}

export interface LedgerSummaryResponse {
  competencia: string;
  hojeISO: string;
  ledgers: LedgerSummaryItem[];
  totals: LedgerOverviewTotals;
}

export interface ApiError extends Error {
  status?: number;
  currentRevision?: number | null;
  ledgerId?: string;
}

export interface SessionResponse {
  authenticated: boolean;
  needsSetup: boolean;
  username: string | null;
  displayName: string | null;
  role: UserRole | null;
  status: UserStatus | null;
  permissions: UserPermissions | null;
  hasPin: boolean;
  pinLocked: boolean;
  ledgers: LedgerItem[];
  defaultLedgerId: string | null;
  storageMode: StorageMode;
}

export interface StateResponse {
  ledgerId: string;
  ledgerName: string;
  archived: boolean;
  data: Partial<CaixaFacilData>;
  revision: number;
  updatedAt: string;
  storageMode: StorageMode;
}

export interface AdminUserItem {
  id: number;
  username: string;
  displayName: string | null;
  role: UserRole;
  status: UserStatus;
  permissions: UserPermissions;
  customPermissions: CustomPermissions;
  hasPin: boolean;
  ledgerIds?: string[];
  defaultLedgerId?: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuditLogItem {
  id: number;
  actorUsername: string;
  action: string;
  targetUsername: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const text = await res.text();
  let parsed: unknown = null;
  let isValidJson = false;
  if (text) {
    try {
      parsed = JSON.parse(text);
      isValidJson = true;
    } catch {
      isValidJson = false;
    }
  } else {
    parsed = {};
    isValidJson = true;
  }

  if (!res.ok) {
    const errMsg =
      isValidJson &&
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Erro HTTP ${res.status} ao comunicar com o servidor.`;
    const err = new Error(errMsg) as ApiError;
    err.status = res.status;
    if (isValidJson && parsed && typeof parsed === 'object') {
      const p = parsed as { currentRevision?: unknown; ledgerId?: unknown };
      if (typeof p.currentRevision === 'number') {
        err.currentRevision = p.currentRevision;
      }
      if (typeof p.ledgerId === 'string') {
        err.ledgerId = p.ledgerId;
      }
    }
    throw err;
  }

  if (!isValidJson) {
    throw new Error('BACKEND_UNAVAILABLE');
  }

  return parsed as T;
}

export async function fetchSession(): Promise<SessionResponse | null> {
  try {
    return await requestJson<SessionResponse>('/api/auth/session', { method: 'GET' });
  } catch (err) {
    if (
      import.meta.env.VITE_STATIC_LOCAL_MODE === 'true' &&
      err instanceof Error &&
      err.message === 'BACKEND_UNAVAILABLE'
    ) {
      return null;
    }
    throw err;
  }
}

export function setupInitialAccount(params: {
  setupCode: string;
  username: string;
  password: string;
  initialData?: CaixaFacilData;
}) {
  return requestJson<{
    ok: boolean;
    username: string;
    displayName: string | null;
    role: UserRole;
    status: UserStatus;
    permissions: UserPermissions;
    hasPin: boolean;
    pinLocked: boolean;
    ledgers: LedgerItem[];
    defaultLedgerId: string | null;
    storageMode: StorageMode;
  }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function loginAccount(params: { username: string; password: string }) {
  return requestJson<{
    ok: boolean;
    username: string;
    displayName: string | null;
    role: UserRole;
    status: UserStatus;
    permissions: UserPermissions;
    hasPin: boolean;
    pinLocked: boolean;
    ledgers: LedgerItem[];
    defaultLedgerId: string | null;
    storageMode: StorageMode;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function logoutAccount() {
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export function changeAccountPassword(params: { currentPassword: string; newPassword: string }) {
  return requestJson<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function lockWithPinOnServer() {
  return requestJson<{ ok: boolean; pinLocked: boolean }>('/api/auth/pin/lock', { method: 'POST' });
}

export function verifyPinOnServer(pin: string) {
  return requestJson<{ ok: boolean; pinLocked: boolean }>('/api/auth/pin/verify', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export function setPinOnServer(pin: string) {
  return requestJson<{ ok: boolean; hasPin: boolean }>('/api/auth/pin/set', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export function removePinOnServer() {
  return requestJson<{ ok: boolean; hasPin: boolean }>('/api/auth/pin/remove', { method: 'POST' });
}

export function fetchCloudState(ledgerId?: string | null) {
  const qs = ledgerId ? `?ledgerId=${encodeURIComponent(ledgerId)}` : '';
  return requestJson<StateResponse>(`/api/state${qs}`, { method: 'GET' });
}

export function saveCloudState(
  data: CaixaFacilData,
  options?: { ledgerId?: string | null; expectedRevision?: number },
) {
  const qs = options?.ledgerId ? `?ledgerId=${encodeURIComponent(options.ledgerId)}` : '';
  return requestJson<{
    ok: boolean;
    ledgerId: string;
    revision: number;
    updatedAt: string;
    storageMode: StorageMode;
  }>(`/api/state${qs}`, {
    method: 'PUT',
    body: JSON.stringify({
      data,
      ledgerId: options?.ledgerId ?? undefined,
      expectedRevision: options?.expectedRevision,
    }),
  });
}

export function fetchAdminUsers() {
  return requestJson<{ users: AdminUserItem[]; currentUserId: number }>('/api/admin/users', { method: 'GET' });
}

export function createAdminUser(params: {
  username: string;
  displayName?: string | null;
  password: string;
  role: UserRole;
  permissions?: CustomPermissions;
  ledgerIds?: string[];
  defaultLedgerId?: string | null;
  createPersonalLedger?: boolean;
}) {
  return requestJson<{ ok: boolean; user: AdminUserItem }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function updateAdminUser(
  userId: number,
  params: {
    displayName?: string | null;
    role?: UserRole;
    status?: UserStatus;
    permissions?: CustomPermissions;
    ledgerIds?: string[];
    defaultLedgerId?: string | null;
  },
) {
  return requestJson<{ ok: boolean; user: AdminUserItem }>(`/api/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
}

export function resetAdminUserPassword(userId: number, password: string) {
  return requestJson<{ ok: boolean }>(`/api/admin/users/${userId}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function clearAdminUserPin(userId: number) {
  return requestJson<{ ok: boolean }>(`/api/admin/users/${userId}/clear-pin`, { method: 'POST' });
}

export function revokeAdminUserSessions(userId: number) {
  return requestJson<{ ok: boolean }>(`/api/admin/users/${userId}/revoke-sessions`, { method: 'POST' });
}

export function deleteAdminUser(userId: number) {
  return requestJson<{ ok: boolean }>(`/api/admin/users/${userId}`, { method: 'DELETE' });
}

export function fetchAdminAuditLogs() {
  return requestJson<{ logs: AuditLogItem[] }>('/api/admin/audit', { method: 'GET' });
}

export function replaceStateAsAdmin(data: CaixaFacilData, ledgerId?: string | null) {
  const qs = ledgerId ? `?ledgerId=${encodeURIComponent(ledgerId)}` : '';
  return requestJson<{
    ok: boolean;
    ledgerId: string;
    revision: number;
    updatedAt: string;
    storageMode: StorageMode;
  }>(`/api/admin/state/replace${qs}`, {
    method: 'POST',
    body: JSON.stringify({ data, ledgerId: ledgerId ?? undefined }),
  });
}

export function fetchAdminLedgers(includeArchived = true) {
  return requestJson<{ ledgers: LedgerItem[] }>(
    `/api/admin/ledgers?includeArchived=${includeArchived ? 'true' : 'false'}`,
    { method: 'GET' },
  );
}

export function fetchAdminLedgersSummary(params: {
  competencia: string;
  hoje?: string;
  includeArchived?: boolean;
}) {
  const search = new URLSearchParams({ competencia: params.competencia });
  if (params.hoje) search.set('hoje', params.hoje);
  if (params.includeArchived) search.set('includeArchived', 'true');
  return requestJson<LedgerSummaryResponse>(`/api/admin/ledgers/summary?${search.toString()}`, {
    method: 'GET',
  });
}

export function createAdminLedger(params: {
  name: string;
  ownerUserId?: number | null;
  initialData?: CaixaFacilData;
}) {
  return requestJson<{ ok: boolean; ledger: LedgerItem }>('/api/admin/ledgers', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function updateAdminLedger(
  ledgerId: string,
  params: {
    name?: string;
    ownerUserId?: number | null;
    archived?: boolean;
  },
) {
  return requestJson<{ ok: boolean; ledger: LedgerItem }>(
    `/api/admin/ledgers/${encodeURIComponent(ledgerId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(params),
    },
  );
}

export function deleteAdminLedger(ledgerId: string) {
  return requestJson<{ ok: boolean }>(`/api/admin/ledgers/${encodeURIComponent(ledgerId)}`, {
    method: 'DELETE',
  });
}

export function transferContractBetweenLedgers(
  sourceLedgerId: string,
  params: { targetLedgerId: string; emprestimoId: string },
) {
  return requestJson<{ ok: boolean; clienteNome: string; sourceName: string; targetName: string }>(
    `/api/admin/ledgers/${encodeURIComponent(sourceLedgerId)}/transfer-contract`,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
  );
}

export function fetchFullBackupV2() {
  return requestJson<FullBackupV2>('/api/admin/backup/full', { method: 'GET' });
}

export function restoreFullBackupV2(backup: FullBackupV2) {
  return requestJson<{
    ok: boolean;
    restoredCount: number;
    ledgers: LedgerItem[];
    storageMode: StorageMode;
  }>('/api/admin/backup/full', {
    method: 'POST',
    body: JSON.stringify(backup),
  });
}

export interface CloudReceiptRecord {
  code: string;
  ledgerId: string;
  paymentRefKey: string;
  status: 'active' | 'revoked';
  createdAt: string;
  revokedAt: string | null;
}

export function createCloudReceipt(params: {
  code: string;
  ledgerId?: string | null;
  paymentRefKey: string;
  payload: {
    id: string;
    tipo: string;
    ledgerName?: string;
    clienteNome: string;
    valorPagoCents: number;
    saldoRestanteCents?: number;
    competenciaLabel?: string;
    dataPagamentoISO: string;
    formaPagamento: string;
  };
}) {
  return requestJson<{ ok: boolean; receipt: CloudReceiptRecord; reused: boolean }>('/api/receipts', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function revokeCloudReceipt(params: {
  ledgerId?: string | null;
  paymentRefKey: string;
}) {
  return requestJson<{ ok: boolean; revokedCount: number }>('/api/receipts/revoke', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export interface ClientPortalRecord {
  token: string;
  ledgerId: string;
  clienteId: string;
  status: 'active' | 'revoked';
  requirePhoneLast4: boolean;
  createdAt: string;
  revokedAt: string | null;
  lastAccessedAt: string | null;
}

export function getClientPortalStatus(ledgerId: string | null | undefined, clienteId: string) {
  const qs = new URLSearchParams({ clienteId });
  if (ledgerId) qs.set('ledgerId', ledgerId);
  return requestJson<{ ok: boolean; portal: ClientPortalRecord | null }>(
    `/api/client-portals?${qs.toString()}`,
    { method: 'GET' },
  );
}

export function ensureClientPortal(params: {
  ledgerId?: string | null;
  clienteId: string;
  token?: string;
  requirePhoneLast4?: boolean;
  rotate?: boolean;
}) {
  return requestJson<{ ok: boolean; portal: ClientPortalRecord; reused: boolean }>('/api/client-portals', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function revokeClientPortal(params: {
  ledgerId?: string | null;
  clienteId: string;
}) {
  return requestJson<{ ok: boolean; revokedCount: number }>('/api/client-portals/revoke', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function listLoanDocuments(ledgerId: string | null | undefined, emprestimoId: string) {
  const qs = new URLSearchParams({ emprestimoId });
  if (ledgerId) qs.set('ledgerId', ledgerId);
  return requestJson<{ ok: boolean; documents: LoanDocumentRecord[] }>(`/api/documents?${qs.toString()}`, {
    method: 'GET',
  });
}

export function uploadLoanDocument(params: {
  ledgerId?: string | null;
  emprestimoId: string;
  clienteId: string;
  docType: LoanDocumentType;
  filename: string;
  contentBase64: string;
}) {
  return requestJson<{ ok: boolean; document: LoanDocumentRecord }>('/api/documents', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function deleteLoanDocument(ledgerId: string | null | undefined, documentId: string) {
  const qs = new URLSearchParams();
  if (ledgerId) qs.set('ledgerId', ledgerId);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestJson<{ ok: boolean; removed: LoanDocumentRecord }>(
    `/api/documents/${encodeURIComponent(documentId)}${suffix}`,
    { method: 'DELETE' },
  );
}

export function buildLoanDocumentFileUrl(
  documentId: string,
  ledgerId?: string | null,
  download = false,
): string {
  const qs = new URLSearchParams();
  if (ledgerId) qs.set('ledgerId', ledgerId);
  if (download) qs.set('download', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return `/api/documents/${encodeURIComponent(documentId)}/file${suffix}`;
}
