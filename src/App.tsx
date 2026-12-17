import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
  User,
  X,
} from 'lucide-react';
import { AdminHubView } from './components/AdminHubView';
import type { AdminSectionId } from './domain/adminHelpers';
import { AuthScreen } from './components/AuthScreen';
import { BackupConfigDrawer } from './components/BackupConfigDrawer';
import { BrandLogo } from './components/BrandLogo';
import { ClientesView } from './components/ClientesView';
import { ContaDrawer } from './components/ContaDrawer';
import { DetalhesEmprestimoDrawer } from './components/DetalhesEmprestimoDrawer';
import { FinanceiroView } from './components/FinanceiroView';
import { LedgerFormDrawer } from './components/LedgerFormDrawer';
import { LedgerSwitcher } from './components/LedgerSwitcher';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileMenuSheet } from './components/MobileMenuSheet';
import { NovoEmprestimoDrawer, type NovoEmprestimoPayload } from './components/NovoEmprestimoDrawer';
import { PinLockScreen } from './components/PinLockScreen';
import { PrintCenterView } from './components/PrintCenterView';
import { QuitadosView } from './components/QuitadosView';
import { ReciboPagamentoModal } from './components/ReciboPagamentoModal';
import { StatusBadge } from './components/StatusBadge';
import {
  resolveEffectivePermissions,
  ROLE_PERMISSION_PRESETS,
} from '../shared/permissions.mjs';
import {
  createCloudReceipt,
  fetchAdminLedgers,
  fetchAdminUsers,
  fetchCloudState,
  fetchFullBackupV2,
  fetchSession,
  lockWithPinOnServer,
  logoutAccount,
  replaceStateAsAdmin,
  restoreFullBackupV2,
  revokeCloudReceipt,
  saveCloudState,
  transferContractBetweenLedgers,
  type AdminUserItem,
  type ApiError,
  type LedgerItem,
  type StorageMode,
  type UserPermissions,
  type UserRole,
} from './domain/api';
import {
  aplicarAbatimentoCapital,
  aplicarAporteCapital,
  calcularPercentualPorJuro,
  calcularResumoMes,
  estornarMovimentoDividaFixa,
  estornarPagamentoJuro,
  getCurrentCompetencia,
  getTodayISO,
  getTotalPagoDividaFixa,
  getValorOriginalDivida,
  interpolarMensagemDividaFixa,
  interpolarMensagemWhatsApp,
  isDividaFixa,
  montarAgendaMes,
  quitarEmprestimo,
  registrarPagamentoDividaFixa,
  registrarPagamentoJuro,
  renegociarContrato,
  shiftCompetencia,
} from './domain/finance';
import {
  buildWhatsAppUrl,
  formatBRL,
  formatCompetenciaLabel,
  formatDateBR,
  formatPercent,
  formatPhoneBR,
  padDia,
} from './domain/format';
import { createSampleData } from './domain/sampleData';
import {
  buildAgendaCSV,
  clearLocalBrowserData,
  createEmptyData,
  createId,
  downloadTextFile,
  loadStoredData,
  normalizeData,
  SAMPLE_FLAG_KEY,
  saveStoredData,
} from './domain/storage';
import type {
  CaixaFacilData,
  FormaPagamento,
  ModalidadeContrato,
  MovimentoCaixaAvulso,
  SocioCaderneta,
  StatusCobrancaMes,
} from './domain/types';
import {
  applyOfflineActionToData,
  clearAllOfflineData,
  flushOfflineQueue,
  isNetworkConnectionError,
  loadOfflineQueue,
  loadOfflineSnapshot,
  loadOfflineUserContext,
  saveOfflineQueue,
  saveOfflineSnapshot,
  saveOfflineUserContext,
  type OfflineQueuedAction,
} from './domain/offlineQueue';
import {
  buildPaymentRefKey,
  buildReceiptPublicUrl,
  buildReceiptText,
  generateReceiptCode,
  loadAutoOpenWhatsAppReceipt,
  saveAutoOpenWhatsAppReceipt,
  type ReceiptData,
} from './domain/receipt';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type AbaAtiva = 'agenda' | 'clientes' | 'financeiro' | 'quitados' | 'imprimir' | 'admin';
type FiltroStatus = 'todos' | 'atrasado' | 'vence_hoje' | 'a_vencer' | 'pago';
type BootPhase = 'checking' | 'auth' | 'pin_locked' | 'ready';
type SyncState = 'idle' | 'saving' | 'saved' | 'error';

const ACTIVE_LEDGER_STORAGE_KEY = 'caixafacil_active_ledger_v1';

function resolvePreferredLedgerId(userLedgers: LedgerItem[], defaultLedgerId: string | null): string | null {
  try {
    const saved = sessionStorage.getItem(ACTIVE_LEDGER_STORAGE_KEY);
    if (saved && userLedgers.some((l) => l.id === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  if (defaultLedgerId && userLedgers.some((l) => l.id === defaultLedgerId)) {
    return defaultLedgerId;
  }
  return userLedgers.find((l) => !l.archived)?.id ?? userLedgers[0]?.id ?? null;
}

interface ToastState {
  mensagem: string;
  emprestimoId?: string;
  competencia?: string;
  movimentoId?: string;
  receipt?: ReceiptData;
}

export function App() {
  const [data, setData] = useState<CaixaFacilData>(() => createEmptyData());
  const [isSampleMode, setIsSampleMode] = useState<boolean>(false);

  const [bootPhase, setBootPhase] = useState<BootPhase>('checking');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authUsername, setAuthUsername] = useState<string | null>(null);
  const [authDisplayName, setAuthDisplayName] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<UserRole | null>(null);
  const [authPermissions, setAuthPermissions] = useState<UserPermissions | null>(null);
  const [hasPin, setHasPin] = useState(false);
  const [localDraftForSetup, setLocalDraftForSetup] = useState<CaixaFacilData | undefined>(undefined);
  const [storageMode, setStorageMode] = useState<StorageMode>('postgres');
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [bootError, setBootError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [offlineSnapshotAt, setOfflineSnapshotAt] = useState<string | null>(null);
  const [offlinePendingCount, setOfflinePendingCount] = useState<number>(0);
  const [offlineFlushing, setOfflineFlushing] = useState<boolean>(false);
  const [offlineConflictMsg, setOfflineConflictMsg] = useState<string | null>(null);
  const cloudReadyRef = useRef(false);
  const skipNextCloudSaveRef = useRef(false);
  const currentRevisionRef = useRef<number | undefined>(undefined);
  const activeLedgerIdRef = useRef<string | null>(null);
  const authUsernameRef = useRef<string | null>(null);
  const offlineFlushingRef = useRef(false);

  const [ledgers, setLedgers] = useState<LedgerItem[]>([]);
  const [activeLedgerId, setActiveLedgerId] = useState<string | null>(null);
  const [activeLedgerName, setActiveLedgerName] = useState<string>('Caderneta Principal');
  const [activeLedgerArchived, setActiveLedgerArchived] = useState(false);
  const [ledgerFormOpen, setLedgerFormOpen] = useState(false);
  const [ledgerFormMode, setLedgerFormMode] = useState<'create' | 'edit'>('create');
  const [editingLedger, setEditingLedger] = useState<LedgerItem | null>(null);
  const [ledgerUsers, setLedgerUsers] = useState<AdminUserItem[]>([]);
  const [ledgersRefreshTick, setLedgersRefreshTick] = useState(0);

  const [aba, setAba] = useState<AbaAtiva>('agenda');
  const [adminSection, setAdminSection] = useState<AdminSectionId>('cadernetas');
  const [competencia, setCompetencia] = useState<string>(() => getCurrentCompetencia());
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos');
  const [ocultarValores, setOcultarValores] = useState(false);

  const [novoDrawerOpen, setNovoDrawerOpen] = useState(false);
  const [novoClientePreselect, setNovoClientePreselect] = useState<string | undefined>(undefined);
  const [detalheEmprestimoId, setDetalheEmprestimoId] = useState<string | null>(null);
  const [backupDrawerOpen, setBackupDrawerOpen] = useState(false);
  const [contaDrawerOpen, setContaDrawerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [autoOpenWhatsApp, setAutoOpenWhatsApp] = useState<boolean>(() => loadAutoOpenWhatsAppReceipt());
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [receiptCanUndo, setReceiptCanUndo] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const limparEstadoEmMemoria = () => {
    cloudReadyRef.current = false;
    currentRevisionRef.current = undefined;
    setData(createEmptyData());
    setIsSampleMode(false);
    setActiveLedgerArchived(false);
    setOfflineSnapshotAt(null);
    setOfflinePendingCount(0);
    setOfflineConflictMsg(null);
    setDetalheEmprestimoId(null);
    setNovoDrawerOpen(false);
    setBackupDrawerOpen(false);
    setContaDrawerOpen(false);
    setLedgerFormOpen(false);
    setMobileMenuOpen(false);
    setActiveReceipt(null);
    setReceiptCanUndo(false);
    setToast(null);
  };

  const syncOfflineQueueForLedger = async (targetLedgerId?: string | null) => {
    const user = authUsernameRef.current;
    const lid = targetLedgerId ?? activeLedgerIdRef.current;
    if (!user || !lid || offlineFlushingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const queue = loadOfflineQueue(user, lid);
    setOfflinePendingCount(queue.length);
    if (queue.length === 0) return;

    offlineFlushingRef.current = true;
    setOfflineFlushing(true);
    try {
      const result = await flushOfflineQueue({
        actions: queue,
        fetchLatest: async () => {
          const cloud = await fetchCloudState(lid);
          return {
            data: normalizeData(cloud.data),
            revision: cloud.revision,
          };
        },
        saveLatest: async (nextData, expectedRevision) => {
          const saved = await saveCloudState(nextData, { ledgerId: lid, expectedRevision });
          return { revision: saved.revision };
        },
      });

      saveOfflineQueue(user, lid, result.remaining);
      setOfflinePendingCount(result.remaining.length);

      if (result.latestState && activeLedgerIdRef.current === lid) {
        const normalizedLatest = normalizeData(result.latestState.data);
        let merged = normalizedLatest;
        for (const pending of result.remaining) {
          const applied = applyOfflineActionToData(merged, pending);
          if (applied.ok) merged = applied.data;
        }
        skipNextCloudSaveRef.current = true;
        currentRevisionRef.current = result.latestState.revision;
        setData(merged);
        saveOfflineSnapshot(user, {
          ledgerId: lid,
          ledgerName: activeLedgerName,
          archived: activeLedgerArchived,
          revision: result.latestState.revision,
          savedAtISO: new Date().toISOString(),
          data: normalizedLatest,
        });
      }

      if (result.conflicts.length > 0) {
        setOfflineConflictMsg(
          result.conflicts.map((c) => c.reason).join(' | '),
        );
      }

      if (result.pausedReason === 'auth') {
        clearAllOfflineData();
        limparEstadoEmMemoria();
        authUsernameRef.current = null;
        setAuthUsername(null);
        setBootPhase('auth');
        return;
      }
      if (result.pausedReason === 'pin') {
        limparEstadoEmMemoria();
        setBootPhase('pin_locked');
        return;
      }
      if (result.pausedReason === 'network') {
        setIsOnline(false);
        setSyncState('error');
        return;
      }

      setIsOnline(true);
      setOfflineSnapshotAt(null);
      if (result.remaining.length === 0) {
        setSyncState('saved');
      }
      if (result.syncedCount > 0) {
        setToast({
          mensagem: `${result.syncedCount} operação(ões) offline sincronizada(s) com o servidor.`,
        });
      }
    } finally {
      offlineFlushingRef.current = false;
      setOfflineFlushing(false);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (bootPhase === 'ready' && storageMode !== 'browser-local') {
        void syncOfflineQueueForLedger(activeLedgerIdRef.current);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [bootPhase, storageMode]);

  const carregarEstadoNuvem = async (targetLedgerId?: string | null, usernameOverride?: string | null) => {
    const requested = targetLedgerId ?? activeLedgerIdRef.current ?? undefined;
    const currentUser = usernameOverride ?? authUsernameRef.current;
    let cloud;
    try {
      cloud = await fetchCloudState(requested);
    } catch (err) {
      const status = (err as ApiError)?.status;
      if (requested && (status === 403 || status === 404)) {
        cloud = await fetchCloudState();
      } else if (isNetworkConnectionError(err) && currentUser && requested) {
        const snap = loadOfflineSnapshot(currentUser, requested);
        if (snap) {
          const queue = loadOfflineQueue(currentUser, snap.ledgerId);
          let viewData = snap.data;
          for (const pending of queue) {
            const res = applyOfflineActionToData(viewData, pending);
            if (res.ok) viewData = res.data;
          }
          setIsOnline(false);
          setOfflineSnapshotAt(snap.savedAtISO);
          setOfflinePendingCount(queue.length);
          skipNextCloudSaveRef.current = true;
          cloudReadyRef.current = true;
          currentRevisionRef.current = snap.revision;
          activeLedgerIdRef.current = snap.ledgerId;
          setActiveLedgerId(snap.ledgerId);
          setActiveLedgerName(snap.ledgerName);
          setActiveLedgerArchived(snap.archived);
          setData(viewData);
          setSyncState('error');
          setBootPhase('ready');
          return;
        }
        throw err;
      } else {
        throw err;
      }
    }
    const normalized = normalizeData(cloud.data);
    clearLocalBrowserData();
    setIsOnline(true);
    setOfflineSnapshotAt(null);
    if (currentUser) {
      saveOfflineSnapshot(currentUser, {
        ledgerId: cloud.ledgerId,
        ledgerName: cloud.ledgerName,
        archived: Boolean(cloud.archived),
        revision: cloud.revision,
        savedAtISO: new Date().toISOString(),
        data: normalized,
      });
    }
    const pendingQueue = currentUser ? loadOfflineQueue(currentUser, cloud.ledgerId) : [];
    setOfflinePendingCount(pendingQueue.length);
    let viewData = normalized;
    for (const pending of pendingQueue) {
      const res = applyOfflineActionToData(viewData, pending);
      if (res.ok) viewData = res.data;
    }
    skipNextCloudSaveRef.current = true;
    cloudReadyRef.current = true;
    currentRevisionRef.current = cloud.revision;
    activeLedgerIdRef.current = cloud.ledgerId;
    setActiveLedgerId(cloud.ledgerId);
    setActiveLedgerName(cloud.ledgerName);
    setActiveLedgerArchived(Boolean(cloud.archived));
    try {
      sessionStorage.setItem(ACTIVE_LEDGER_STORAGE_KEY, cloud.ledgerId);
    } catch {
      // ignore
    }
    setStorageMode(cloud.storageMode);
    setData(viewData);
    setSyncState(pendingQueue.length > 0 ? 'error' : 'saved');
    setBootPhase('ready');
    if (pendingQueue.length > 0) {
      void syncOfflineQueueForLedger(cloud.ledgerId);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await fetchSession();
        if (!active) return;
        if (!session) {
          // Somente quando VITE_STATIC_LOCAL_MODE === 'true'
          setStorageMode('browser-local');
          setData(loadStoredData());
          setIsSampleMode(localStorage.getItem(SAMPLE_FLAG_KEY) === 'true');
          setBootPhase('ready');
          return;
        }
        setStorageMode(session.storageMode);
        setNeedsSetup(session.needsSetup);
        setHasPin(session.hasPin);

        if (session.authenticated && session.username) {
          const sessionLedgers = session.ledgers ?? [];
          const preferredLedgerId = resolvePreferredLedgerId(sessionLedgers, session.defaultLedgerId ?? null);
          const resolvedRole = session.role ?? 'user';
          const resolvedPerms = session.permissions ?? resolveEffectivePermissions(resolvedRole);
          setLedgers(sessionLedgers);
          activeLedgerIdRef.current = preferredLedgerId;
          setActiveLedgerId(preferredLedgerId);
          authUsernameRef.current = session.username;
          setAuthUsername(session.username);
          setAuthDisplayName(session.displayName ?? null);
          setAuthRole(resolvedRole);
          setAuthPermissions(resolvedPerms);
          if (session.pinLocked) {
            clearLocalBrowserData();
            clearAllOfflineData();
            limparEstadoEmMemoria();
            setBootPhase('pin_locked');
          } else {
            saveOfflineUserContext({
              username: session.username,
              displayName: session.displayName ?? null,
              role: resolvedRole,
              permissions: resolvedPerms as unknown as Record<string, boolean>,
              ledgers: sessionLedgers,
              defaultLedgerId: session.defaultLedgerId ?? null,
            });
            await carregarEstadoNuvem(preferredLedgerId, session.username);
          }
        } else {
          clearAllOfflineData();
          if (session.needsSetup) {
            const draft = loadStoredData();
            setLocalDraftForSetup(draft.emprestimos.length > 0 ? draft : undefined);
          } else {
            clearLocalBrowserData();
            setLocalDraftForSetup(undefined);
          }
          limparEstadoEmMemoria();
          authUsernameRef.current = null;
          setAuthUsername(null);
          setAuthDisplayName(null);
          setAuthRole(null);
          setAuthPermissions(null);
          setBootPhase('auth');
        }
      } catch (err) {
        if (!active) return;
        const status = (err as Error & { status?: number })?.status;
        if (status === 423) {
          clearAllOfflineData();
          limparEstadoEmMemoria();
          setBootPhase('pin_locked');
          return;
        }
        if (status === 401) {
          clearLocalBrowserData();
          clearAllOfflineData();
          limparEstadoEmMemoria();
          authUsernameRef.current = null;
          setAuthUsername(null);
          setBootPhase('auth');
          return;
        }
        if (isNetworkConnectionError(err)) {
          const cachedCtx = loadOfflineUserContext();
          const preferred = cachedCtx
            ? resolvePreferredLedgerId(cachedCtx.ledgers, cachedCtx.defaultLedgerId)
            : null;
          if (cachedCtx && preferred) {
            const snap = loadOfflineSnapshot(cachedCtx.username, preferred);
            if (snap) {
              const queue = loadOfflineQueue(cachedCtx.username, snap.ledgerId);
              let viewData = snap.data;
              for (const pending of queue) {
                const res = applyOfflineActionToData(viewData, pending);
                if (res.ok) viewData = res.data;
              }
              setIsOnline(false);
              setLedgers(cachedCtx.ledgers);
              authUsernameRef.current = cachedCtx.username;
              setAuthUsername(cachedCtx.username);
              setAuthDisplayName(cachedCtx.displayName);
              setAuthRole(cachedCtx.role);
              setAuthPermissions(resolveEffectivePermissions(cachedCtx.role, cachedCtx.permissions));
              setOfflineSnapshotAt(snap.savedAtISO);
              setOfflinePendingCount(queue.length);
              skipNextCloudSaveRef.current = true;
              cloudReadyRef.current = true;
              currentRevisionRef.current = snap.revision;
              activeLedgerIdRef.current = snap.ledgerId;
              setActiveLedgerId(snap.ledgerId);
              setActiveLedgerName(snap.ledgerName);
              setActiveLedgerArchived(snap.archived);
              setData(viewData);
              setSyncState('error');
              setBootPhase('ready');
              return;
            }
          }
        }
        limparEstadoEmMemoria();
        authUsernameRef.current = null;
        setAuthUsername(null);
        setBootError(err instanceof Error ? err.message : 'Erro ao conectar ao servidor.');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (storageMode === 'browser-local') {
      saveStoredData(data);
      return;
    }

    if (!cloudReadyRef.current || !authUsername || bootPhase !== 'ready' || activeLedgerArchived) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }

    const targetLedgerId = activeLedgerIdRef.current;
    const currentQueue = targetLedgerId ? loadOfflineQueue(authUsername, targetLedgerId) : [];
    if (!isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false) || currentQueue.length > 0) {
      setSyncState('error');
      return;
    }

    setSyncState('saving');
    const timer = setTimeout(async () => {
      try {
        const saved = await saveCloudState(data, {
          ledgerId: targetLedgerId,
          expectedRevision: currentRevisionRef.current,
        });
        if (activeLedgerIdRef.current === saved.ledgerId) {
          currentRevisionRef.current = saved.revision;
          setSyncState('saved');
          setIsOnline(true);
          saveOfflineSnapshot(authUsername, {
            ledgerId: saved.ledgerId,
            ledgerName: activeLedgerName,
            archived: activeLedgerArchived,
            revision: saved.revision,
            savedAtISO: new Date().toISOString(),
            data,
          });
        }
      } catch (err) {
        const apiErr = err as ApiError;
        const status = apiErr?.status;
        if (status === 423) {
          clearAllOfflineData();
          limparEstadoEmMemoria();
          setBootPhase('pin_locked');
          return;
        }
        if (status === 401) {
          clearLocalBrowserData();
          clearAllOfflineData();
          limparEstadoEmMemoria();
          authUsernameRef.current = null;
          setAuthUsername(null);
          setAuthDisplayName(null);
          setAuthRole(null);
          setAuthPermissions(null);
          setLedgers([]);
          setActiveLedgerId(null);
          activeLedgerIdRef.current = null;
          setBootPhase('auth');
          return;
        }
        if (status === 409) {
          setSyncState('error');
          setToast({
            mensagem: 'Esta caderneta foi atualizada em outro dispositivo. Recarregando dados mais recentes.',
          });
          void carregarEstadoNuvem(targetLedgerId).catch(() => {});
          return;
        }
        if (status === 403) {
          setSyncState('error');
          setToast({ mensagem: err instanceof Error ? err.message : 'Sem permissão para esta alteração.' });
          void carregarEstadoNuvem(targetLedgerId).catch(() => {});
          return;
        }
        if (isNetworkConnectionError(err)) {
          setIsOnline(false);
        }
        setSyncState('error');
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [data, authUsername, storageMode, bootPhase, activeLedgerArchived, isOnline, offlinePendingCount]);

  useEffect(() => {
    if (storageMode === 'browser-local' || bootPhase !== 'ready' || !authUsername) return;
    const checkRemoteRevision = async () => {
      if (document.visibilityState === 'hidden') return;
      const lid = activeLedgerIdRef.current;
      if (!lid || !cloudReadyRef.current) return;
      try {
        const cloud = await fetchCloudState(lid);
        if (
          activeLedgerIdRef.current === lid &&
          typeof cloud.revision === 'number' &&
          currentRevisionRef.current !== undefined &&
          cloud.revision !== currentRevisionRef.current
        ) {
          skipNextCloudSaveRef.current = true;
          currentRevisionRef.current = cloud.revision;
          setActiveLedgerName(cloud.ledgerName);
          setActiveLedgerArchived(Boolean(cloud.archived));
          setData(normalizeData(cloud.data));
          setSyncState('saved');
        }
      } catch {
        // Ignora falha silenciosa de sincronização ao focar
      }
    };
    document.addEventListener('visibilitychange', checkRemoteRevision);
    window.addEventListener('focus', checkRemoteRevision);
    return () => {
      document.removeEventListener('visibilitychange', checkRemoteRevision);
      window.removeEventListener('focus', checkRemoteRevision);
    };
  }, [storageMode, bootPhase, authUsername]);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.receipt ? 7500 : 5000;
    const timer = setTimeout(() => setToast(null), duration);
    return () => clearTimeout(timer);
  }, [toast]);

  const hojeISO = getTodayISO();
  const mesAtual = getCurrentCompetencia();

  const linhasMes = useMemo(
    () => montarAgendaMes(data.emprestimos, data.clientes, competencia, hojeISO),
    [data.emprestimos, data.clientes, competencia, hojeISO],
  );

  const resumoMes = useMemo(() => calcularResumoMes(linhasMes), [linhasMes]);

  const linhasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const termoDigitos = busca.replace(/\D/g, '');

    return linhasMes.filter((l) => {
      if (filtroStatus !== 'todos' && l.statusMes !== filtroStatus) {
        return false;
      }
      if (!termo) return true;
      const bateNome = l.cliente.nome.toLowerCase().includes(termo);
      const bateRef = (l.cliente.referencia ?? '').toLowerCase().includes(termo);
      const bateTel = termoDigitos.length >= 2 && l.cliente.telefone.includes(termoDigitos);
      return bateNome || bateRef || bateTel;
    });
  }, [linhasMes, busca, filtroStatus]);

  const totalFiltradoCapital = useMemo(
    () => linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.valorEmprestado, 0),
    [linhasFiltradas],
  );
  const totalFiltradoJuro = useMemo(
    () => linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.juroMensalValor, 0),
    [linhasFiltradas],
  );

  const detalheLinha = useMemo(() => {
    if (!detalheEmprestimoId) return null;
    const emp = data.emprestimos.find((e) => e.id === detalheEmprestimoId);
    if (!emp) return null;
    const cli = data.clientes.find((c) => c.id === emp.clienteId);
    if (!cli) return null;
    const naAgenda = linhasMes.find((l) => l.emprestimo.id === emp.id);
    return {
      emprestimo: emp,
      cliente: cli,
      statusMes: (naAgenda?.statusMes ?? (emp.status === 'quitado' ? 'quitado' : 'a_vencer')) as StatusCobrancaMes,
      diasAtraso: naAgenda?.diasAtraso ?? 0,
      pagamentoMes: naAgenda?.pagamentoMes,
    };
  }, [detalheEmprestimoId, data.emprestimos, data.clientes, linhasMes]);

  if (bootError) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: 'var(--p-bg)' }}>
        <div className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6" style={{ borderColor: 'var(--p-danger-border)' }}>
          <h1 className="text-lg font-bold" style={{ color: 'var(--p-danger-ink)' }}>
            Não foi possível conectar ao banco de dados
          </h1>
          <p className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
            {bootError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 w-full rounded-xl px-4 py-2 text-sm font-semibold"
            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
          >
            Tentar Novamente
          </button>
        </div>
      </main>
    );
  }

  if (bootPhase === 'checking') {
    return (
      <main className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: 'var(--p-bg)' }}>
        <div className="w-full max-w-sm space-y-3 rounded-2xl border bg-white p-6" style={{ borderColor: 'var(--p-border)' }}>
          <div className="h-6 w-36 animate-pulse rounded bg-[#ebf0ee]" />
          <div className="h-4 w-56 animate-pulse rounded bg-[#ebf0ee]" />
          <div className="h-10 w-full animate-pulse rounded-lg bg-[#ebf0ee]" />
        </div>
      </main>
    );
  }

  const handleLogoutTotal = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logoutAccount().catch(() => {});
      clearLocalBrowserData();
      clearAllOfflineData();
      try {
        sessionStorage.removeItem(ACTIVE_LEDGER_STORAGE_KEY);
      } catch {
        // ignore
      }
      limparEstadoEmMemoria();
      setLedgers([]);
      setActiveLedgerId(null);
      activeLedgerIdRef.current = null;
      authUsernameRef.current = null;
      setActiveLedgerName('Caderneta Principal');
      setAuthUsername(null);
      setAuthDisplayName(null);
      setAuthRole(null);
      setAuthPermissions(null);
      setHasPin(false);
      setAba('agenda');
      setBootPhase('auth');
    } finally {
      setLoggingOut(false);
    }
  };

  const handleLockWithPin = async () => {
    try {
      await lockWithPinOnServer();
      clearAllOfflineData();
      limparEstadoEmMemoria();
      setBootPhase('pin_locked');
    } catch {
      await handleLogoutTotal();
    }
  };

  if (bootPhase === 'auth') {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        storageMode={storageMode}
        localDraftCount={localDraftForSetup?.emprestimos.length ?? 0}
        localDraftData={localDraftForSetup}
        onAuthenticated={async (payload) => {
          const preferred = resolvePreferredLedgerId(payload.ledgers, payload.defaultLedgerId);
          setLedgers(payload.ledgers);
          activeLedgerIdRef.current = preferred;
          setActiveLedgerId(preferred);
          authUsernameRef.current = payload.username;
          setAuthUsername(payload.username);
          setAuthDisplayName(payload.displayName);
          setAuthRole(payload.role);
          setAuthPermissions(payload.permissions);
          setStorageMode(payload.storageMode);
          setNeedsSetup(false);
          setHasPin(payload.hasPin);
          setLocalDraftForSetup(undefined);
          clearLocalBrowserData();
          saveOfflineUserContext({
            username: payload.username,
            displayName: payload.displayName,
            role: payload.role,
            permissions: payload.permissions as unknown as Record<string, boolean>,
            ledgers: payload.ledgers,
            defaultLedgerId: payload.defaultLedgerId,
          });
          setAba('agenda');
          await carregarEstadoNuvem(preferred, payload.username);
        }}
      />
    );
  }

  if (bootPhase === 'pin_locked') {
    return (
      <PinLockScreen
        onUnlock={async () => {
          await carregarEstadoNuvem();
        }}
        onSessionRevoked={() => {
          clearLocalBrowserData();
          limparEstadoEmMemoria();
          setAuthUsername(null);
          setAuthDisplayName(null);
          setAuthRole(null);
          setAuthPermissions(null);
          setBootPhase('auth');
        }}
        onLogout={handleLogoutTotal}
      />
    );
  }

  const handleCriarEmprestimo = (payload: NovoEmprestimoPayload) => {
    let clienteId = payload.clienteExistenteId;
    const nextClientes = [...data.clientes];

    if (clienteId) {
      const idx = nextClientes.findIndex((c) => c.id === clienteId);
      if (idx >= 0) {
        nextClientes[idx] = {
          ...nextClientes[idx],
          nome: payload.nome,
          referencia: payload.referencia || nextClientes[idx].referencia,
          telefone: payload.telefone || nextClientes[idx].telefone,
        };
      }
    } else {
      clienteId = createId('cli');
      nextClientes.push({
        id: clienteId,
        nome: payload.nome,
        referencia: payload.referencia || undefined,
        telefone: payload.telefone,
        criadoEm: new Date().toISOString(),
      });
    }

    const isFixa = payload.modalidade === 'divida_fixa';
    const novoEmprestimo = {
      id: createId('emp'),
      clienteId,
      modalidade: payload.modalidade,
      diaVencimento: payload.diaVencimento,
      valorEmprestado: payload.valorEmprestadoCents,
      ...(isFixa ? { valorOriginalDivida: payload.valorEmprestadoCents } : {}),
      juroMensalValor: isFixa ? 0 : payload.juroMensalCents,
      taxaMensalPercent: isFixa ? 0 : payload.taxaMensalPercent,
      dataInicio: payload.dataInicio,
      ...(isFixa && payload.dataVencimentoCombinada
        ? { dataVencimentoCombinada: payload.dataVencimentoCombinada }
        : {}),
      ...(payload.multaAtrasoCents ? { multaAtrasoCents: payload.multaAtrasoCents } : {}),
      ...(payload.juroDiarioAtrasoPercent ? { juroDiarioAtrasoPercent: payload.juroDiarioAtrasoPercent } : {}),
      status: 'ativo' as const,
      observacoes: payload.observacoes || undefined,
      pagamentosJuros: [],
      movimentosCapital: [
        {
          id: createId('mov'),
          tipo: 'inicial' as const,
          data: payload.dataInicio,
          valorMovimento: payload.valorEmprestadoCents,
          capitalAntes: 0,
          capitalDepois: payload.valorEmprestadoCents,
          juroMensalAntes: 0,
          juroMensalDepois: isFixa ? 0 : payload.juroMensalCents,
          observacao: payload.observacoes || undefined,
        },
      ],
    };

    setData((prev) => ({
      ...prev,
      clientes: nextClientes,
      emprestimos: [...prev.emprestimos, novoEmprestimo],
    }));
    setNovoDrawerOpen(false);
    setNovoClientePreselect(undefined);
    setAba('agenda');
    setToast({
      mensagem: isFixa ? `Dívida de ${payload.nome} cadastrada.` : `Empréstimo de ${payload.nome} cadastrado.`,
    });
  };

  const handleToggleAutoOpenWhatsApp = (next: boolean) => {
    setAutoOpenWhatsApp(next);
    saveAutoOpenWhatsAppReceipt(next);
  };

  const tryAutoOpenWhatsAppSync = (receipt: ReceiptData) => {
    if (!autoOpenWhatsApp) return;
    const url = buildWhatsAppUrl(
      receipt.clienteTelefone,
      buildReceiptText(receipt, data.whatsappTemplateRecibo),
    );
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const prepareAndPersistReceipt = (base: ReceiptData): ReceiptData => {
    const paymentRefKey =
      base.paymentRefKey ||
      buildPaymentRefKey({
        emprestimoId: base.emprestimoId ?? base.id,
        competencia: base.competencia,
        movimentoId: base.movimentoId,
      });

    if (storageMode === 'browser-local' || !activeLedgerIdRef.current) {
      return { ...base, paymentRefKey };
    }

    const receiptCode = base.receiptCode || generateReceiptCode();
    const receiptUrl = base.receiptUrl || buildReceiptPublicUrl(receiptCode);
    const enriched: ReceiptData = {
      ...base,
      receiptCode,
      receiptUrl,
      paymentRefKey,
    };

    const ledgerId = activeLedgerIdRef.current;
    void createCloudReceipt({
      code: receiptCode,
      ledgerId,
      paymentRefKey,
      payload: {
        id: base.id,
        tipo: base.tipo,
        ledgerName: base.ledgerName,
        clienteNome: base.clienteNome,
        valorPagoCents: base.valorPagoCents,
        saldoRestanteCents: base.saldoRestanteCents,
        competenciaLabel: base.competenciaLabel,
        dataPagamentoISO: base.dataPagamentoISO,
        formaPagamento: base.formaPagamento,
      },
    })
      .then((res) => {
        if (res.receipt?.code && res.receipt.code !== receiptCode) {
          const canonicalCode = res.receipt.code;
          const canonicalUrl = buildReceiptPublicUrl(canonicalCode);
          setActiveReceipt((prev) =>
            prev && prev.paymentRefKey === paymentRefKey
              ? { ...prev, receiptCode: canonicalCode, receiptUrl: canonicalUrl }
              : prev,
          );
          setToast((prev) =>
            prev && prev.receipt?.paymentRefKey === paymentRefKey
              ? {
                  ...prev,
                  receipt: { ...prev.receipt, receiptCode: canonicalCode, receiptUrl: canonicalUrl },
                }
              : prev,
          );
        }
      })
      .catch(() => {
        // Falha silenciosa em rede; o link já foi gerado e será recriado na reemissão se necessário
      });

    return enriched;
  };

  const enqueueIfOffline = (action: OfflineQueuedAction): boolean => {
    if (storageMode === 'browser-local') return false;
    const offlineNow =
      !isOnline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      syncState === 'error';
    if (!offlineNow) return false;
    const user = authUsernameRef.current;
    const lid = activeLedgerIdRef.current;
    if (!user || !lid) return false;
    const existing = loadOfflineQueue(user, lid);
    const updated = [...existing, action];
    saveOfflineQueue(user, lid, updated);
    setOfflinePendingCount(updated.length);
    return true;
  };

  const handleReceberJuro = (
    emprestimoId: string,
    comp: string,
    forma: FormaPagamento = 'Pix',
    valorPagoCents?: number,
    dataPgto?: string,
    codigoComprovante?: string,
  ) => {
    const empAlvo = data.emprestimos.find((e) => e.id === emprestimoId);
    const cliAlvo = empAlvo ? data.clientes.find((c) => c.id === empAlvo.clienteId) : undefined;
    const pgId = createId('pg');
    const dataFinal = dataPgto ?? getTodayISO();
    const valorFinal = valorPagoCents ?? empAlvo?.juroMensalValor ?? 0;

    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((emp) =>
        emp.id === emprestimoId
          ? registrarPagamentoJuro(emp, comp, {
              id: pgId,
              formaPagamento: forma,
              valorPago: valorPagoCents,
              dataPagamento: dataFinal,
              codigoComprovante,
            })
          : emp,
      ),
    }));

    const queuedOffline =
      activeLedgerIdRef.current &&
      enqueueIfOffline({
        clientMutationId: createId('mut'),
        ledgerId: activeLedgerIdRef.current,
        createdAt: new Date().toISOString(),
        type: 'receive_interest',
        payload: {
          emprestimoId,
          competencia: comp,
          pgId,
          formaPagamento: forma,
          valorPagoCents,
          dataPagamento: dataFinal,
          codigoComprovante,
        },
      });

    if (empAlvo && cliAlvo) {
      if (queuedOffline) {
        setToast({
          mensagem: `Baixa salva offline para ${cliAlvo.nome}. Será sincronizada ao reconectar.`,
        });
        return;
      }
      const receipt = prepareAndPersistReceipt({
        id: pgId,
        tipo: 'juro_mensal',
        ledgerName: storageMode !== 'browser-local' ? activeLedgerName : undefined,
        emprestimoId,
        competencia: comp,
        clienteNome: cliAlvo.nome,
        clienteTelefone: cliAlvo.telefone,
        valorPagoCents: valorFinal,
        diaVencimento: empAlvo.diaVencimento,
        competenciaLabel: formatCompetenciaLabel(comp),
        dataPagamentoISO: dataFinal,
        formaPagamento: forma,
      });
      tryAutoOpenWhatsAppSync(receipt);

      if (autoOpenWhatsApp || detalheEmprestimoId === emprestimoId) {
        setReceiptCanUndo(true);
        setActiveReceipt(receipt);
      } else {
        setToast({
          mensagem: `Juro de ${cliAlvo.nome} marcado como pago.`,
          emprestimoId,
          competencia: comp,
          receipt,
        });
      }
    }
  };

  const handleEstornarJuro = (emprestimoId: string, comp: string) => {
    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((emp) => (emp.id === emprestimoId ? estornarPagamentoJuro(emp, comp) : emp)),
    }));
    if (storageMode !== 'browser-local' && activeLedgerIdRef.current) {
      void revokeCloudReceipt({
        ledgerId: activeLedgerIdRef.current,
        paymentRefKey: buildPaymentRefKey({ emprestimoId, competencia: comp }),
      }).catch(() => {});
    }
    setToast({ mensagem: 'Pagamento desfeito.' });
  };

  const handleReceberDividaFixa = (
    emprestimoId: string,
    valorPagoCents: number,
    forma: FormaPagamento,
    dataPgto: string,
    obs: string,
    codigoComprovante?: string,
  ) => {
    const empAlvo = data.emprestimos.find((e) => e.id === emprestimoId);
    const cliAlvo = empAlvo ? data.clientes.find((c) => c.id === empAlvo.clienteId) : undefined;
    if (!empAlvo || !isDividaFixa(empAlvo) || valorPagoCents <= 0) return;

    const movId = createId('mov');
    const pagoEfetivo = Math.min(empAlvo.valorEmprestado, Math.round(valorPagoCents));
    const quitouTotal = pagoEfetivo >= empAlvo.valorEmprestado;
    const saldoRestante = Math.max(0, empAlvo.valorEmprestado - pagoEfetivo);

    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((emp) =>
        emp.id === emprestimoId
          ? registrarPagamentoDividaFixa(emp, {
              id: movId,
              valorPagoCents,
              dataPagamento: dataPgto,
              formaPagamento: forma,
              codigoComprovante,
              observacao: obs || undefined,
            })
          : emp,
      ),
    }));

    const queuedOffline =
      activeLedgerIdRef.current &&
      enqueueIfOffline({
        clientMutationId: createId('mut'),
        ledgerId: activeLedgerIdRef.current,
        createdAt: new Date().toISOString(),
        type: 'capital_movement',
        payload: {
          emprestimoId,
          movId,
          subtipo: 'divida_fixa',
          valorCents: valorPagoCents,
          formaPagamento: forma,
          codigoComprovante,
          data: dataPgto,
          observacao: obs || undefined,
        },
      });

    if (quitouTotal) {
      setDetalheEmprestimoId(null);
    }

    if (cliAlvo) {
      if (queuedOffline) {
        setToast({
          mensagem: `Pagamento de ${formatBRL(pagoEfetivo)} salvo offline para ${cliAlvo.nome}. Será enviado ao reconectar.`,
        });
        return;
      }
      const receipt = prepareAndPersistReceipt({
        id: movId,
        tipo: quitouTotal ? 'divida_quitada' : 'divida_parcial',
        ledgerName: storageMode !== 'browser-local' ? activeLedgerName : undefined,
        emprestimoId,
        movimentoId: movId,
        clienteNome: cliAlvo.nome,
        clienteTelefone: cliAlvo.telefone,
        valorPagoCents: pagoEfetivo,
        saldoRestanteCents: saldoRestante,
        dataPagamentoISO: dataPgto,
        formaPagamento: forma,
      });
      tryAutoOpenWhatsAppSync(receipt);
      setReceiptCanUndo(true);
      setActiveReceipt(receipt);
      setToast({
        mensagem: quitouTotal
          ? `Dívida de ${cliAlvo.nome} quitada integralmente!`
          : `Pagamento de ${formatBRL(pagoEfetivo)} registrado para ${cliAlvo.nome}.`,
        emprestimoId,
        movimentoId: movId,
        receipt,
      });
    }
  };

  const handleEstornarMovimentoDividaFixa = (emprestimoId: string, movimentoId: string) => {
    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((emp) =>
        emp.id === emprestimoId ? estornarMovimentoDividaFixa(emp, movimentoId) : emp,
      ),
    }));
    if (storageMode !== 'browser-local' && activeLedgerIdRef.current) {
      void revokeCloudReceipt({
        ledgerId: activeLedgerIdRef.current,
        paymentRefKey: buildPaymentRefKey({ emprestimoId, movimentoId }),
      }).catch(() => {});
    }
    setToast({ mensagem: 'Pagamento da dívida desfeito.' });
  };

  const handleAtualizarCadastro = (payload: {
    clienteId: string;
    emprestimoId: string;
    nome: string;
    referencia: string;
    telefone: string;
    diaVencimento: number;
    juroMensalCents: number;
    dataVencimentoCombinada?: string;
    multaAtrasoCents?: number;
    juroDiarioAtrasoPercent?: number;
    observacoes: string;
  }) => {
    setData((prev) => ({
      ...prev,
      clientes: prev.clientes.map((c) =>
        c.id === payload.clienteId
          ? { ...c, nome: payload.nome, referencia: payload.referencia || undefined, telefone: payload.telefone }
          : c,
      ),
      emprestimos: prev.emprestimos.map((e) => {
        if (e.id !== payload.emprestimoId) return e;
        const baseFees = {
          multaAtrasoCents: payload.multaAtrasoCents,
          juroDiarioAtrasoPercent: payload.juroDiarioAtrasoPercent,
        };
        if (isDividaFixa(e)) {
          return {
            ...e,
            ...baseFees,
            diaVencimento: payload.diaVencimento,
            dataVencimentoCombinada: payload.dataVencimentoCombinada,
            juroMensalValor: 0,
            taxaMensalPercent: 0,
            observacoes: payload.observacoes || undefined,
          };
        }
        return {
          ...e,
          ...baseFees,
          diaVencimento: payload.diaVencimento,
          juroMensalValor: payload.juroMensalCents,
          taxaMensalPercent: calcularPercentualPorJuro(e.valorEmprestado, payload.juroMensalCents),
          observacoes: payload.observacoes || undefined,
        };
      }),
    }));
  };

  const handleRenegociarContrato = (payload: {
    emprestimoId: string;
    novaModalidade: ModalidadeContrato;
    novoValorPrincipalCents: number;
    diaVencimento: number;
    novoJuroMensalCents: number;
    dataRenegociacao: string;
    dataVencimentoCombinada?: string;
    observacao: string;
  }) => {
    const atual = data.emprestimos.find((e) => e.id === payload.emprestimoId);
    if (!atual || atual.status !== 'ativo') return;
    const novoContratoId = createId('emp');
    const { contratoAnteriorAtualizado, novoContrato } = renegociarContrato(atual, {
      novoContratoId,
      movFechamentoId: createId('mov'),
      movAberturaId: createId('mov'),
      novaModalidade: payload.novaModalidade,
      novoValorPrincipalCents: payload.novoValorPrincipalCents,
      diaVencimento: payload.diaVencimento,
      novoJuroMensalCents: payload.novoJuroMensalCents,
      dataRenegociacao: payload.dataRenegociacao,
      dataVencimentoCombinada: payload.dataVencimentoCombinada,
      observacao: payload.observacao,
    });
    setData((prev) => ({
      ...prev,
      emprestimos: [...prev.emprestimos.map((e) => (e.id === atual.id ? contratoAnteriorAtualizado : e)), novoContrato],
    }));
    setDetalheEmprestimoId(novoContratoId);
    setToast({ mensagem: 'Contrato renegociado! Novo acordo criado com histórico vinculado.' });
  };

  const handleAdicionarMovimentoCaixa = (payload: Omit<MovimentoCaixaAvulso, 'id' | 'criadoEm'>) => {
    const movId = createId('cx');
    const criadoEm = new Date().toISOString();
    const novo: MovimentoCaixaAvulso = {
      ...payload,
      id: movId,
      criadoEm,
    };
    setData((prev) => ({
      ...prev,
      movimentosCaixa: [...(prev.movimentosCaixa ?? []), novo],
    }));
    const queuedOffline =
      activeLedgerIdRef.current &&
      enqueueIfOffline({
        clientMutationId: createId('mut'),
        ledgerId: activeLedgerIdRef.current,
        createdAt: criadoEm,
        type: 'manual_cash',
        payload: {
          movId,
          tipo: payload.tipo,
          categoria: payload.categoria,
          data: payload.data,
          valorCents: payload.valorCents,
          descricao: payload.descricao,
          socioId: payload.socioId,
          criadoEm,
        },
      });
    setToast({
      mensagem: queuedOffline
        ? 'Lançamento salvo offline. Será enviado ao reconectar.'
        : 'Lançamento registrado no fluxo de caixa.',
    });
  };

  const handleAtualizarMetaMensal = (metaCents: number) => {
    setData((prev) => ({
      ...prev,
      metaMensalLucroCents: metaCents > 0 ? metaCents : undefined,
    }));
    setToast({
      mensagem: metaCents > 0 ? 'Meta mensal atualizada com sucesso.' : 'Meta mensal removida.',
    });
  };

  const handleAtualizarSociosConfig = (sociosAtivos: boolean, socios: SocioCaderneta[]) => {
    setData((prev) => ({
      ...prev,
      sociosAtivos,
      socios,
    }));
    setToast({
      mensagem: sociosAtivos ? 'Configuração de sócios atualizada.' : 'Bloco de sócios ocultado.',
    });
  };

  const handleRemoverMovimentoCaixa = (id: string) => {
    setData((prev) => ({
      ...prev,
      movimentosCaixa: (prev.movimentosCaixa ?? []).filter((m) => m.id !== id),
    }));
    setToast({ mensagem: 'Lançamento manual removido do caixa.' });
  };

  const handleAporte = (
    emprestimoId: string,
    valorAporteCents: number,
    novoJuroCents: number | undefined,
    dataISO: string,
    obs: string,
  ) => {
    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((e) =>
        e.id === emprestimoId
          ? aplicarAporteCapital(e, valorAporteCents, {
              id: createId('mov'),
              data: dataISO,
              novoJuroMensalCents: novoJuroCents,
              observacao: obs || undefined,
            })
          : e,
      ),
    }));
    setToast({ mensagem: 'Valor somado ao empréstimo com sucesso.' });
  };

  const handleAbater = (
    emprestimoId: string,
    valorAbatidoCents: number,
    novoJuroCents: number | undefined,
    dataISO: string,
    obs: string,
  ) => {
    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((e) =>
        e.id === emprestimoId
          ? aplicarAbatimentoCapital(e, valorAbatidoCents, {
              id: createId('mov'),
              data: dataISO,
              novoJuroMensalCents: novoJuroCents,
              observacao: obs || undefined,
            })
          : e,
      ),
    }));
    setToast({ mensagem: 'Abatimento registrado.' });
  };

  const handleQuitar = (emprestimoId: string, dataISO: string, obs: string) => {
    const empAlvo = data.emprestimos.find((e) => e.id === emprestimoId);
    const cliAlvo = empAlvo ? data.clientes.find((c) => c.id === empAlvo.clienteId) : undefined;
    const movId = createId('mov');

    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.map((e) =>
        e.id === emprestimoId ? quitarEmprestimo(e, { id: movId, data: dataISO, observacao: obs }) : e,
      ),
    }));
    setDetalheEmprestimoId(null);

    if (empAlvo && cliAlvo) {
      const receipt = prepareAndPersistReceipt({
        id: movId,
        tipo: isDividaFixa(empAlvo) ? 'divida_quitada' : 'emprestimo_quitado',
        ledgerName: storageMode !== 'browser-local' ? activeLedgerName : undefined,
        emprestimoId,
        movimentoId: movId,
        clienteNome: cliAlvo.nome,
        clienteTelefone: cliAlvo.telefone,
        valorPagoCents: empAlvo.valorEmprestado,
        saldoRestanteCents: 0,
        dataPagamentoISO: dataISO,
        formaPagamento: 'Pix',
      });
      tryAutoOpenWhatsAppSync(receipt);
      setReceiptCanUndo(false);
      setActiveReceipt(receipt);
      setToast({
        mensagem: 'Empréstimo quitado e movido para o histórico.',
        receipt,
      });
    } else {
      setToast({ mensagem: 'Empréstimo quitado e movido para o histórico.' });
    }
  };

  const handleExcluir = (emprestimoId: string) => {
    setData((prev) => ({
      ...prev,
      emprestimos: prev.emprestimos.filter((e) => e.id !== emprestimoId),
    }));
    setDetalheEmprestimoId(null);
    setToast({ mensagem: 'Contrato removido.' });
  };

  const handleExportBackup = () => {
    const agora = new Date().toISOString();
    const updated = { ...data, ultimoBackupEm: agora };
    setData(updated);
    downloadTextFile(`caixafacil-backup-${agora.slice(0, 10)}.json`, JSON.stringify(updated, null, 2), 'application/json');
    setToast({ mensagem: 'Backup salvo com sucesso.' });
  };

  const handleExportCSV = () => {
    const csv = buildAgendaCSV(linhasMes, competencia);
    downloadTextFile(`caixafacil-${competencia}.csv`, csv, 'text/csv;charset=utf-8');
    setToast({ mensagem: 'Planilha CSV baixada.' });
  };

  const isAdmin = authRole === 'admin' || storageMode === 'browser-local';
  const rawPermissions: UserPermissions = isAdmin
    ? ROLE_PERMISSION_PRESETS.admin
    : (authPermissions ?? resolveEffectivePermissions(authRole));
  const effectivePermissions: UserPermissions = activeLedgerArchived
    ? {
        ...rawPermissions,
        createLoan: false,
        receiveInterest: false,
        reverseInterest: false,
        editCapital: false,
        deleteRecords: false,
        editWhatsappConfig: false,
      }
    : rawPermissions;
  const ocultarValoresEfetivo = !effectivePermissions.viewTotals || ocultarValores;
  const canOpenBackupDrawer =
    isAdmin || effectivePermissions.manageBackups || effectivePermissions.editWhatsappConfig;

  const handleCarregarExemplo = async () => {
    if (!isAdmin) return;
    const sample = createSampleData();
    if (storageMode === 'browser-local') {
      localStorage.setItem(SAMPLE_FLAG_KEY, 'true');
    } else {
      const saved = await replaceStateAsAdmin(sample, activeLedgerId);
      currentRevisionRef.current = saved.revision;
      skipNextCloudSaveRef.current = true;
    }
    setIsSampleMode(true);
    setData(sample);
    setCompetencia(getCurrentCompetencia());
    setSyncState('saved');
    setLedgersRefreshTick((t) => t + 1);
    setToast({ mensagem: 'Exemplo da agenda carregado para você testar.' });
  };

  const handleLimparTudo = async () => {
    if (!isAdmin) return;
    const empty = createEmptyData();
    if (storageMode === 'browser-local') {
      localStorage.removeItem(SAMPLE_FLAG_KEY);
    } else {
      const saved = await replaceStateAsAdmin(empty, activeLedgerId);
      currentRevisionRef.current = saved.revision;
      skipNextCloudSaveRef.current = true;
    }
    setIsSampleMode(false);
    setData(empty);
    setSyncState('saved');
    setLedgersRefreshTick((t) => t + 1);
    setToast({ mensagem: 'Dados apagados. Tudo pronto para começar do zero.' });
  };

  const refreshLedgersList = async () => {
    if (storageMode === 'browser-local') return [];
    if (isAdmin) {
      const res = await fetchAdminLedgers(true);
      setLedgers(res.ledgers);
      setLedgersRefreshTick((t) => t + 1);
      return res.ledgers;
    }
    const sess = await fetchSession();
    if (sess?.ledgers) {
      setLedgers(sess.ledgers);
      return sess.ledgers;
    }
    return [];
  };

  const openAdminSection = (section: AdminSectionId) => {
    setAdminSection(section);
    setAba('admin');
  };

  const handleSelectLedger = async (ledgerId: string, initialSearchTerm?: string) => {
    setDetalheEmprestimoId(null);
    setNovoDrawerOpen(false);
    try {
      await carregarEstadoNuvem(ledgerId);
      setBusca(initialSearchTerm ?? '');
      if (initialSearchTerm || (aba === 'admin' && adminSection === 'cadernetas')) {
        setAba(initialSearchTerm ? 'clientes' : 'agenda');
      }
    } catch (err) {
      setToast({
        mensagem: err instanceof Error ? err.message : 'Não foi possível abrir a caderneta selecionada.',
      });
    }
  };

  const handleOpenLedgerForm = async (
    mode: 'create' | 'edit',
    ledger: LedgerItem | null = null,
    preloadedUsers?: AdminUserItem[],
  ) => {
    setLedgerFormMode(mode);
    setEditingLedger(ledger);
    if (preloadedUsers) {
      setLedgerUsers(preloadedUsers);
    } else if (isAdmin && storageMode !== 'browser-local') {
      try {
        const res = await fetchAdminUsers();
        setLedgerUsers(res.users);
      } catch {
        // segue sem travar abertura
      }
    }
    setLedgerFormOpen(true);
  };

  const handleTransferContract = async (emprestimoId: string, targetLedgerId: string) => {
    if (!activeLedgerId) return;
    try {
      const res = await transferContractBetweenLedgers(activeLedgerId, {
        targetLedgerId,
        emprestimoId,
      });
      setDetalheEmprestimoId(null);
      await carregarEstadoNuvem(activeLedgerId);
      setLedgersRefreshTick((t) => t + 1);
      setToast({
        mensagem: `Contrato de ${res.clienteNome} transferido para "${res.targetName}".`,
      });
    } catch (err) {
      setToast({
        mensagem: err instanceof Error ? err.message : 'Não foi possível transferir o contrato.',
      });
    }
  };

  const compLabel = formatCompetenciaLabel(competencia);
  const qtdAtivos = data.emprestimos.filter((e) => e.status === 'ativo').length;
  const qtdQuitados = data.emprestimos.filter((e) => e.status === 'quitado').length;

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--p-bg)', color: 'var(--p-ink-strong)' }}>
      {/* Barra superior operacional */}
      <header
        className="no-print sticky top-0 z-30 border-b bg-white"
        style={{ borderColor: 'var(--p-border)' }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Logo e nome */}
          <div className="flex items-center gap-2.5">
            <BrandLogo
              variant="full"
              size="md"
              subtitle={
                authUsername
                  ? syncState === 'saving'
                    ? 'Salvando no banco...'
                    : syncState === 'error'
                      ? 'Erro ao salvar no banco'
                      : storageMode === 'postgres'
                        ? 'PostgreSQL conectado'
                        : 'Servidor conectado'
                  : 'Controle de Empréstimos'
              }
            />
            {authUsername && (
              <span
                title={
                  syncState === 'error'
                    ? 'Erro ao salvar no banco'
                    : syncState === 'saving'
                      ? 'Salvando...'
                      : 'Sincronizado com o banco'
                }
                className="hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium lg:inline-flex"
                style={{
                  borderColor: syncState === 'error' ? 'var(--p-danger-border)' : 'var(--p-border)',
                  backgroundColor: syncState === 'error' ? 'var(--p-danger-bg)' : 'var(--p-bg)',
                  color: syncState === 'error' ? 'var(--p-danger-ink)' : 'var(--p-muted)',
                }}
              >
                {syncState === 'error' || !isOnline || offlinePendingCount > 0 ? <CloudOff className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
                {offlineFlushing
                  ? 'Sincronizando...'
                  : offlinePendingCount > 0
                    ? `Offline (${offlinePendingCount})`
                    : syncState === 'saving'
                      ? 'Salvando'
                      : syncState === 'error' || !isOnline
                        ? 'Sem conexão'
                        : 'Salvo'}
              </span>
            )}
          </div>

          {/* Navegador de Mês (Desktop; no mobile fica no topo rolável do conteúdo) */}
          <div
            className="hidden items-center gap-1 rounded-lg border p-1 md:flex"
            style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
          >
            <button
              type="button"
              onClick={() => setCompetencia((c) => shiftCompetencia(c, -1))}
              aria-label="Mês anterior"
              className="ui-transition inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-white"
              style={{ color: 'var(--p-ink-strong)' }}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular-nums min-w-32 px-1.5 text-center text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              {compLabel}
            </span>
            <button
              type="button"
              onClick={() => setCompetencia((c) => shiftCompetencia(c, 1))}
              aria-label="Próximo mês"
              className="ui-transition inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-white"
              style={{ color: 'var(--p-ink-strong)' }}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {competencia !== mesAtual && (
              <button
                type="button"
                onClick={() => setCompetencia(mesAtual)}
                className="ml-1 rounded-md border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
              >
                Hoje
              </button>
            )}
          </div>

          {/* Ações globais — no celular só exibe ações imediatas rotuladas (Discreto + Sair); menus secundários vão para 'Mais' */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {authUsername && hasPin && (
              <button
                type="button"
                onClick={() => void handleLockWithPin()}
                aria-label="Bloquear tela com PIN"
                title="Bloquear tela com PIN"
                className="ui-transition hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] md:inline-flex"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span className="hidden xl:inline">Bloquear</span>
              </button>
            )}

            {effectivePermissions.viewTotals && (
              <button
                type="button"
                onClick={() => setOcultarValores((v) => !v)}
                aria-label={ocultarValores ? 'Mostrar valores em reais' : 'Ocultar valores em reais (Modo Discreto)'}
                title={ocultarValores ? 'Mostrar valores' : 'Modo Discreto (ocultar valores)'}
                className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                {ocultarValores ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                <span className="md:hidden lg:inline">{ocultarValores ? 'Oculto' : 'Discreto'}</span>
              </button>
            )}

            {canOpenBackupDrawer && (
              <button
                type="button"
                onClick={() => {
                  if (isAdmin && storageMode !== 'browser-local') {
                    openAdminSection('backups');
                  } else {
                    setBackupDrawerOpen(true);
                  }
                }}
                aria-label="Abrir backup e configurações"
                title={isAdmin && storageMode !== 'browser-local' ? 'Backups e Segurança no Painel Admin' : 'Backup e mensagens'}
                className="ui-transition hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] md:inline-flex"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <Database className="h-4 w-4" aria-hidden="true" />
                <span>Backup</span>
              </button>
            )}

            {authUsername && (
              <button
                type="button"
                onClick={() => setContaDrawerOpen(true)}
                aria-label="Abrir minha conta"
                title="Minha conta e senha"
                className="ui-transition hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] md:inline-flex"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <User className="h-4 w-4" aria-hidden="true" />
                <span>Conta</span>
              </button>
            )}

            {effectivePermissions.printSheets && (
              <button
                type="button"
                onClick={() => setAba('imprimir')}
                aria-label="Imprimir tabela"
                title="Imprimir tabela A4"
                className="ui-transition hidden min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] md:inline-flex"
                style={{
                  borderColor: aba === 'imprimir' ? 'var(--p-action)' : 'var(--p-border-strong)',
                  backgroundColor: aba === 'imprimir' ? 'var(--p-surface)' : '#ffffff',
                  color: 'var(--p-ink-strong)',
                }}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Imprimir</span>
              </button>
            )}

            {effectivePermissions.createLoan && (
              <button
                type="button"
                onClick={() => {
                  setNovoClientePreselect(undefined);
                  setNovoDrawerOpen(true);
                }}
                className="ui-transition hidden min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold active:scale-[0.98] md:inline-flex"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Novo Empréstimo</span>
              </button>
            )}

            {authUsername && (
              <>
                <span
                  aria-hidden="true"
                  className="hidden h-6 w-px md:inline-block"
                  style={{ backgroundColor: 'var(--p-border)' }}
                />
                <button
                  type="button"
                  onClick={() => void handleLogoutTotal()}
                  disabled={loggingOut}
                  aria-busy={loggingOut}
                  aria-label="Sair da conta"
                  title="Sair da conta"
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold hover:border-[#fca5a5] hover:bg-[#fee2e2] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="whitespace-nowrap">{loggingOut ? 'Saindo...' : 'Sair'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Navegação de abas + Seletor de Caderneta (Desktop) */}
        <div className="mx-auto hidden max-w-6xl items-center justify-between gap-3 px-6 md:flex">
          <nav aria-label="Seções do sistema" className="flex items-center justify-start gap-1 overflow-x-auto">
            {(
              [
                { id: 'agenda' as const, label: 'Agenda do Mês', shortLabel: 'Agenda', count: linhasMes.length, visible: true },
                { id: 'clientes' as const, label: 'Clientes', shortLabel: 'Clientes', count: data.clientes.length, visible: true },
                { id: 'financeiro' as const, label: 'Financeiro', shortLabel: 'Financeiro', visible: effectivePermissions.viewTotals },
                { id: 'quitados' as const, label: 'Quitados', shortLabel: 'Quitados', count: qtdQuitados, visible: true },
                { id: 'imprimir' as const, label: 'Imprimir Folha', shortLabel: 'Imprimir', visible: effectivePermissions.printSheets },
                {
                  id: 'admin' as const,
                  label: 'Administração',
                  shortLabel: 'Admin',
                  visible: isAdmin && storageMode !== 'browser-local',
                },
              ] as { id: AbaAtiva; label: string; shortLabel: string; count?: number; visible: boolean }[]
            )
              .filter((tab) => tab.visible)
              .map((tab) => {
              const ativo = aba === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAba(tab.id)}
                  aria-current={ativo ? 'page' : undefined}
                  className="ui-transition relative inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-xs font-semibold sm:gap-2 xl:px-3.5 xl:text-sm"
                  style={{
                    borderBottomColor: ativo ? 'var(--p-action)' : 'transparent',
                    color: ativo ? 'var(--p-ink-strong)' : 'var(--p-muted)',
                  }}
                >
                  <span className="xl:hidden">{tab.shortLabel}</span>
                  <span className="hidden xl:inline">{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className="tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold sm:px-2 sm:text-xs"
                      style={{
                        backgroundColor: ativo ? 'var(--p-surface)' : 'var(--p-bg)',
                        color: ativo ? 'var(--p-ink-strong)' : 'var(--p-muted)',
                      }}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {storageMode !== 'browser-local' && ledgers.length > 0 && (
            <LedgerSwitcher
              ledgers={ledgers}
              activeLedgerId={activeLedgerId}
              isOverviewActive={aba === 'admin' && adminSection === 'cadernetas'}
              isAdmin={isAdmin}
              onSelectLedger={(lid) => void handleSelectLedger(lid)}
              onSelectOverview={() => openAdminSection('cadernetas')}
              onNewLedger={isAdmin ? () => void handleOpenLedgerForm('create', null) : undefined}
              onEditActiveLedger={isAdmin ? (l) => void handleOpenLedgerForm('edit', l) : undefined}
            />
          )}
        </div>
      </header>

      <main id="conteudo-principal" className="mx-auto max-w-6xl px-3.5 py-4 pb-36 sm:px-6 md:py-6 md:pb-8">
        {/* Botão Voltar no celular para subtelas do menu Mais */}
        {(aba === 'imprimir' || aba === 'admin' || aba === 'financeiro') && (
          <div className="no-print mb-3 md:hidden">
            <button
              type="button"
              onClick={() => setAba('agenda')}
              className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Voltar para Agenda</span>
            </button>
          </div>
        )}

        {/* Seletor de Caderneta no celular */}
        {storageMode !== 'browser-local' && ledgers.length > 0 && (
          <div className="no-print mb-3 md:hidden">
            <LedgerSwitcher
              compact
              ledgers={ledgers}
              activeLedgerId={activeLedgerId}
              isOverviewActive={aba === 'admin' && adminSection === 'cadernetas'}
              isAdmin={isAdmin}
              onSelectLedger={(lid) => void handleSelectLedger(lid)}
              onSelectOverview={() => openAdminSection('cadernetas')}
              onNewLedger={isAdmin ? () => void handleOpenLedgerForm('create', null) : undefined}
              onEditActiveLedger={isAdmin ? (l) => void handleOpenLedgerForm('edit', l) : undefined}
            />
          </div>
        )}

        {/* Barra de modo offline / sincronização pendente (Android e Desktop) */}
        {storageMode !== 'browser-local' && (!isOnline || offlinePendingCount > 0 || offlineConflictMsg) && (
          <div
            role="status"
            className="no-print mb-4 flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:text-sm"
            style={{
              backgroundColor: offlineConflictMsg ? 'var(--p-danger-bg)' : 'var(--p-warn-bg)',
              borderColor: offlineConflictMsg ? 'var(--p-danger-border)' : 'var(--p-warn-border)',
              color: offlineConflictMsg ? 'var(--p-danger-ink)' : 'var(--p-warn-ink)',
            }}
          >
            <div>
              {offlineConflictMsg ? (
                <span>
                  <strong>Atenção na sincronização offline:</strong> {offlineConflictMsg}
                </span>
              ) : !isOnline ? (
                <span>
                  <strong>Sem internet:</strong>{' '}
                  {offlineSnapshotAt
                    ? `exibindo dados salvos localmente. `
                    : 'suas alterações ficarão na fila do aparelho. '}
                  {offlinePendingCount > 0 && `${offlinePendingCount} pendência(s) aguardando sinal.`}
                </span>
              ) : (
                <span>
                  <strong>{offlinePendingCount} alteração(ões) feita(s) offline</strong> aguardando envio para o servidor.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {offlineConflictMsg && (
                <button
                  type="button"
                  onClick={() => setOfflineConflictMsg(null)}
                  className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                  style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                >
                  Entendi
                </button>
              )}
              {isOnline && offlinePendingCount > 0 && (
                <button
                  type="button"
                  disabled={offlineFlushing}
                  onClick={() => void syncOfflineQueueForLedger(activeLedgerIdRef.current)}
                  className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold disabled:opacity-50"
                  style={{ borderColor: 'var(--p-warn-border)', color: 'var(--p-ink-strong)' }}
                >
                  {offlineFlushing ? 'Sincronizando...' : 'Sincronizar agora'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Aviso de caderneta arquivada */}
        {activeLedgerArchived && aba !== 'admin' && (
          <div
            className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs sm:text-sm"
            style={{
              backgroundColor: 'var(--p-warn-bg)',
              borderColor: 'var(--p-warn-border)',
              color: 'var(--p-warn-ink)',
            }}
          >
            <span>
              <strong>Caderneta arquivada ({activeLedgerName}):</strong> aberta apenas para consulta. Novas edições estão bloqueadas.
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  const current = ledgers.find((l) => l.id === activeLedgerId) ?? null;
                  if (current) void handleOpenLedgerForm('edit', current);
                }}
                className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                style={{ borderColor: 'var(--p-warn-border)', color: 'var(--p-ink-strong)' }}
              >
                Reativar / Configurar
              </button>
            )}
          </div>
        )}

        {/* Navegador de Mês no celular (rolável com o conteúdo para não prender altura fixa) */}
        {(aba === 'agenda' || aba === 'imprimir' || aba === 'financeiro' || (aba === 'admin' && adminSection === 'cadernetas')) && (
          <div
            className="no-print mb-3.5 flex items-center justify-between gap-1 rounded-xl border bg-white p-1 md:hidden"
            style={{ borderColor: 'var(--p-border)' }}
          >
            <button
              type="button"
              onClick={() => setCompetencia((c) => shiftCompetencia(c, -1))}
              aria-label="Mês anterior (celular)"
              className="ui-transition inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-[#ebf0ee]"
              style={{ color: 'var(--p-ink-strong)' }}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="tabular-nums text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                {compLabel}
              </span>
              {competencia !== mesAtual && (
                <button
                  type="button"
                  onClick={() => setCompetencia(mesAtual)}
                  className="rounded-md border px-2.5 py-1 text-xs font-semibold"
                  style={{ borderColor: 'var(--p-border-strong)', backgroundColor: 'var(--p-surface)', color: 'var(--p-ink)' }}
                >
                  Hoje
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCompetencia((c) => shiftCompetencia(c, 1))}
              aria-label="Próximo mês (celular)"
              className="ui-transition inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-[#ebf0ee]"
              style={{ color: 'var(--p-ink-strong)' }}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
        {/* Banner de modo exemplo (exclusivo admin) */}
        {isSampleMode && isAdmin && (
          <div
            className="no-print mb-5 flex flex-col justify-between gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center"
            style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}
          >
            <p className="text-xs sm:text-sm" style={{ color: 'var(--p-ink-strong)' }}>
              <strong>Modo de exemplo ativo:</strong> estes registros são apenas ilustrativos para você testar como funciona.
            </p>
            <button
              type="button"
              onClick={() => void handleLimparTudo()}
              className="ui-transition inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-[#fee2e2]"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              Limpar Exemplo e Começar do Zero
            </button>
          </div>
        )}

        {aba === 'agenda' && (
          <div className="space-y-5">
            {/* Faixa de totais (grade 2x2 compacta no celular, 4 colunas no desktop) */}
            <section aria-label="Resumo financeiro do mês" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
              <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
                <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
                  Total emprestado
                </span>
                <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
                  {formatBRL(resumoMes.totalEmprestadoAtivo, ocultarValoresEfetivo)}
                </p>
                <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
                  {qtdAtivos} {qtdAtivos === 1 ? 'ativo' : 'ativos'}
                  {data.reservaCaixaLivre > 0
                    ? ` • Caixa: ${formatBRL(data.reservaCaixaLivre, ocultarValoresEfetivo)}`
                    : ''}
                </p>
              </div>

              <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
                <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
                  Juros previstos
                </span>
                <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
                  {formatBRL(resumoMes.totalJurosPrevistos, ocultarValoresEfetivo)}
                </p>
                <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
                  {compLabel}
                </p>
              </div>

              <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
                <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
                  Já recebido
                </span>
                <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
                  {formatBRL(resumoMes.totalJurosRecebidos, ocultarValoresEfetivo)}
                </p>
                <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
                  {resumoMes.quantidadePagos} de {linhasMes.length} pagos
                </p>
              </div>

              <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
                <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
                  Falta receber
                </span>
                <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
                  {formatBRL(resumoMes.totalJurosFaltaReceber, ocultarValoresEfetivo)}
                </p>
                <p
                  className="tabular-nums mt-0.5 text-[11px] font-medium md:mt-1 md:text-xs"
                  style={{ color: resumoMes.quantidadeAtrasados > 0 ? 'var(--p-danger-ink)' : 'var(--p-muted)' }}
                >
                  {resumoMes.quantidadeAtrasados > 0
                    ? `${resumoMes.quantidadeAtrasados} atrasado(s)`
                    : resumoMes.quantidadeVenceHoje > 0
                      ? `${resumoMes.quantidadeVenceHoje} vence hoje`
                      : 'Nenhum atrasado'}
                </p>
              </div>
            </section>

            {/* Estado inicial quando não há nenhum empréstimo */}
            {data.emprestimos.length === 0 ? (
              <section
                className="rounded-2xl border bg-white px-6 py-12 text-center"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <h1 className="text-xl font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                  Sua caderneta digital está pronta para usar
                </h1>
                <p className="mx-auto mt-2 max-w-lg text-sm" style={{ color: 'var(--p-muted)' }}>
                  Anote quem pegou emprestado, o número de telefone, o dia do vencimento e o juro por mês. O CaixaFácil soma tudo sozinho e avisa quem vence hoje.
                </p>
                <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                  {effectivePermissions.createLoan && (
                    <button
                      type="button"
                      onClick={() => {
                        setNovoClientePreselect(undefined);
                        setNovoDrawerOpen(true);
                      }}
                      className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold sm:w-auto"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      <Plus className="h-4 w-4" />
                      Cadastrar Primeiro Empréstimo
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleCarregarExemplo()}
                      className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white px-5 py-2.5 text-sm font-semibold hover:bg-[#ebf0ee] sm:w-auto"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      Carregar Exemplo da Agenda (Para Testar)
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <>
                {/* Barra de busca e filtros */}
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                  <div
                    className="no-scrollbar order-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:order-1 lg:flex-wrap lg:overflow-visible lg:pb-0"
                    role="group"
                    aria-label="Filtrar por situação"
                  >
                    {[
                      { id: 'todos' as const, label: 'Todos', count: linhasMes.length },
                      { id: 'atrasado' as const, label: 'Atrasados', count: linhasMes.filter((l) => l.statusMes === 'atrasado').length },
                      { id: 'vence_hoje' as const, label: 'Vence hoje', count: linhasMes.filter((l) => l.statusMes === 'vence_hoje').length },
                      { id: 'a_vencer' as const, label: 'A vencer', count: linhasMes.filter((l) => l.statusMes === 'a_vencer').length },
                      { id: 'pago' as const, label: 'Pagos', count: linhasMes.filter((l) => l.statusMes === 'pago').length },
                    ].map((f) => {
                      const ativo = filtroStatus === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFiltroStatus(f.id)}
                          className="ui-transition tabular-nums inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: ativo ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: ativo ? 'var(--p-action)' : '#ffffff',
                            color: ativo ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                          }}
                        >
                          <span>{f.label}</span>
                          <span className="opacity-80">({f.count})</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative order-1 w-full lg:order-2 lg:max-w-xs">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                      style={{ color: 'var(--p-muted)' }}
                    />
                    <input
                      type="search"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar nome, apelido ou telefone..."
                      aria-label="Buscar na agenda do mês"
                      className="min-h-11 w-full rounded-lg border bg-white py-2 pr-9 pl-9 text-base sm:text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    />
                    {busca && (
                      <button
                        type="button"
                        onClick={() => setBusca('')}
                        aria-label="Limpar busca"
                        className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
                        style={{ color: 'var(--p-muted)' }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Lista vazia após filtro */}
                {linhasFiltradas.length === 0 ? (
                  <div
                    className="rounded-xl border bg-white p-8 text-center"
                    style={{ borderColor: 'var(--p-border)' }}
                  >
                    <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                      Nenhum cliente encontrado com esse filtro.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBusca('');
                        setFiltroStatus('todos');
                      }}
                      className="mt-3 min-h-10 rounded-lg border px-4 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      Mostrar todos do mês
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Tabela Desktop */}
                    <div
                      className="hidden overflow-hidden rounded-xl border bg-white md:block"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}>
                              <th className="w-16 px-4 py-3 text-center font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Dia
                              </th>
                              <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Cliente
                              </th>
                              <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Telefone / WhatsApp
                              </th>
                              <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Emprestado
                              </th>
                              <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Juro / Mês
                              </th>
                              <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Situação
                              </th>
                              <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                Ações
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {linhasFiltradas.map((linha) => {
                              const { emprestimo, cliente, statusMes, diasAtraso, pagamentoMes } = linha;
                              const fixa = isDividaFixa(emprestimo);
                              const valorOriginal = fixa ? getValorOriginalDivida(emprestimo) : emprestimo.valorEmprestado;
                              const totalPago = fixa ? getTotalPagoDividaFixa(emprestimo) : 0;
                              const msg = fixa
                                ? interpolarMensagemDividaFixa({
                                    nome: cliente.nome,
                                    restanteFormatado: formatBRL(emprestimo.valorEmprestado, false),
                                    valorPagoFormatado:
                                      emprestimo.status === 'quitado'
                                        ? formatBRL(valorOriginal, false)
                                        : undefined,
                                    dataCombinadaFormatada: emprestimo.dataVencimentoCombinada
                                      ? formatDateBR(emprestimo.dataVencimentoCombinada)
                                      : undefined,
                                    quitada: emprestimo.status === 'quitado',
                                  })
                                : interpolarMensagemWhatsApp(
                                    pagamentoMes ? data.whatsappTemplateRecibo : data.whatsappTemplateLembrete,
                                    {
                                      nome: cliente.nome,
                                      dia: emprestimo.diaVencimento,
                                      juroFormatado: formatBRL(emprestimo.juroMensalValor, false),
                                      competenciaLabel: compLabel,
                                    },
                                  );
                              const waUrl = buildWhatsAppUrl(cliente.telefone, msg);

                              return (
                                <tr
                                  key={emprestimo.id}
                                  className="ui-transition border-b last:border-b-0 hover:bg-[#f7f9f8]"
                                  style={{ borderColor: 'var(--p-border)' }}
                                >
                                  <td className="tabular-nums px-4 py-3 text-center">
                                    <span
                                      className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-sm font-bold"
                                      style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-ink-strong)' }}
                                    >
                                      {fixa
                                        ? emprestimo.dataVencimentoCombinada
                                          ? padDia(Number(emprestimo.dataVencimentoCombinada.slice(8, 10)))
                                          : 'Livre'
                                        : padDia(emprestimo.diaVencimento)}
                                    </span>
                                  </td>

                                  <td className="px-4 py-3">
                                    <button
                                      type="button"
                                      onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                      className="text-left hover:underline"
                                    >
                                      <span className="block font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                        {cliente.nome}
                                      </span>
                                      {cliente.referencia && (
                                        <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                          {cliente.referencia}
                                        </span>
                                      )}
                                    </button>
                                  </td>

                                  <td className="tabular-nums px-4 py-3">
                                    {cliente.telefone ? (
                                      <div className="flex items-center gap-2">
                                        <span className="text-sm" style={{ color: 'var(--p-ink)' }}>
                                          {formatPhoneBR(cliente.telefone)}
                                        </span>
                                        {waUrl && (
                                          <a
                                            href={waUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            title="Abrir no WhatsApp"
                                            aria-label={`Conversar no WhatsApp com ${cliente.nome}`}
                                            className="ui-transition inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-[#ebf0ee]"
                                            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                                          >
                                            <MessageCircle className="h-4 w-4" />
                                          </a>
                                        )}
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                        className="text-xs font-medium underline"
                                        style={{ color: 'var(--p-muted)' }}
                                      >
                                        + Adicionar telefone
                                      </button>
                                    )}
                                  </td>

                                  <td className="tabular-nums px-4 py-3 text-right font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                                    <div>
                                      {fixa && emprestimo.status === 'quitado'
                                        ? formatBRL(valorOriginal, ocultarValoresEfetivo)
                                        : formatBRL(emprestimo.valorEmprestado, ocultarValoresEfetivo)}
                                    </div>
                                    {fixa && totalPago > 0 && emprestimo.status === 'ativo' && (
                                      <div className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                        de {formatBRL(valorOriginal, ocultarValoresEfetivo)}
                                      </div>
                                    )}
                                  </td>

                                  <td className="tabular-nums px-4 py-3 text-right">
                                    {fixa ? (
                                      <div>
                                        <span
                                          className="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                                          style={{
                                            backgroundColor: 'var(--p-surface)',
                                            borderColor: 'var(--p-border-strong)',
                                            color: 'var(--p-ink-strong)',
                                          }}
                                        >
                                          Sem juros
                                        </span>
                                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                          {emprestimo.dataVencimentoCombinada
                                            ? formatDateBR(emprestimo.dataVencimentoCombinada)
                                            : 'Quitação direta'}
                                        </div>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                          {formatBRL(emprestimo.juroMensalValor, ocultarValoresEfetivo)}
                                        </div>
                                        <div className="text-xs" style={{ color: 'var(--p-muted)' }}>
                                          {formatPercent(emprestimo.taxaMensalPercent)}/mês
                                        </div>
                                      </>
                                    )}
                                  </td>

                                  <td className="px-4 py-3">
                                    <StatusBadge status={statusMes} diasAtraso={diasAtraso} />
                                    {pagamentoMes && (
                                      <div className="tabular-nums mt-0.5 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                        {formatDateBR(pagamentoMes.dataPagamento)} • {pagamentoMes.formaPagamento}
                                      </div>
                                    )}
                                  </td>

                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center justify-end gap-2">
                                      {fixa ? (
                                        (effectivePermissions.receiveInterest || effectivePermissions.editCapital) &&
                                        emprestimo.status === 'ativo' && (
                                          <button
                                            type="button"
                                            onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                            className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                          >
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            Quitar / Abater
                                          </button>
                                        )
                                      ) : (
                                        effectivePermissions.receiveInterest &&
                                        statusMes !== 'pago' &&
                                        emprestimo.status === 'ativo' && (
                                          <button
                                            type="button"
                                            onClick={() => handleReceberJuro(emprestimo.id, competencia)}
                                            className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                          >
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            Receber Juro
                                          </button>
                                        )
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                        className="ui-transition min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                                      >
                                        Detalhes
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}>
                              <td colSpan={3} className="px-4 py-3 text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                                Totais da lista ({linhasFiltradas.length}{' '}
                                {linhasFiltradas.length === 1 ? 'registro' : 'registros'})
                              </td>
                              <td className="tabular-nums px-4 py-3 text-right text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                                {formatBRL(totalFiltradoCapital, ocultarValoresEfetivo)}
                              </td>
                              <td className="tabular-nums px-4 py-3 text-right text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                                {formatBRL(totalFiltradoJuro, ocultarValoresEfetivo)}
                              </td>
                              <td colSpan={2} className="px-4 py-3" />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>

                    {/* Cards Mobile (390px - 767px) */}
                    <div className="space-y-3 md:hidden">
                      {linhasFiltradas.map((linha) => {
                        const { emprestimo, cliente, statusMes, diasAtraso, pagamentoMes } = linha;
                        const fixa = isDividaFixa(emprestimo);
                        const valorOriginal = fixa ? getValorOriginalDivida(emprestimo) : emprestimo.valorEmprestado;
                        const msg = fixa
                          ? interpolarMensagemDividaFixa({
                              nome: cliente.nome,
                              restanteFormatado: formatBRL(emprestimo.valorEmprestado, false),
                              valorPagoFormatado:
                                emprestimo.status === 'quitado'
                                  ? formatBRL(valorOriginal, false)
                                  : undefined,
                              dataCombinadaFormatada: emprestimo.dataVencimentoCombinada
                                ? formatDateBR(emprestimo.dataVencimentoCombinada)
                                : undefined,
                              quitada: emprestimo.status === 'quitado',
                            })
                          : interpolarMensagemWhatsApp(
                              pagamentoMes ? data.whatsappTemplateRecibo : data.whatsappTemplateLembrete,
                              {
                                nome: cliente.nome,
                                dia: emprestimo.diaVencimento,
                                juroFormatado: formatBRL(emprestimo.juroMensalValor, false),
                                competenciaLabel: compLabel,
                              },
                            );
                        const waUrl = buildWhatsAppUrl(cliente.telefone, msg);

                        return (
                          <article
                            key={emprestimo.id}
                            className="rounded-xl border bg-white p-4"
                            style={{ borderColor: 'var(--p-border-strong)' }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="tabular-nums inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold"
                                  style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-ink-strong)' }}
                                >
                                  {fixa
                                    ? emprestimo.dataVencimentoCombinada
                                      ? padDia(Number(emprestimo.dataVencimentoCombinada.slice(8, 10)))
                                      : 'Livre'
                                    : padDia(emprestimo.diaVencimento)}
                                </span>
                                <div>
                                  <h3 className="text-base font-bold leading-tight" style={{ color: 'var(--p-ink-strong)' }}>
                                    {cliente.nome}
                                  </h3>
                                  {cliente.referencia && (
                                    <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                                      {cliente.referencia}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <StatusBadge status={statusMes} diasAtraso={diasAtraso} />
                            </div>

                            <div className="mt-3 flex items-center gap-1.5 text-sm" style={{ color: 'var(--p-ink)' }}>
                              <Phone className="h-3.5 w-3.5" style={{ color: 'var(--p-muted)' }} />
                              <span className="tabular-nums">
                                {cliente.telefone ? formatPhoneBR(cliente.telefone) : 'Sem telefone'}
                              </span>
                            </div>

                            <div
                              className="tabular-nums mt-3 grid grid-cols-2 gap-2 rounded-lg border p-3"
                              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                            >
                              <div>
                                <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                  {fixa ? 'Falta quitar' : 'Emprestado'}
                                </span>
                                <strong className="text-base" style={{ color: 'var(--p-ink-strong)' }}>
                                  {fixa && emprestimo.status === 'quitado'
                                    ? formatBRL(valorOriginal, ocultarValoresEfetivo)
                                    : formatBRL(emprestimo.valorEmprestado, ocultarValoresEfetivo)}
                                </strong>
                              </div>
                              <div>
                                {fixa ? (
                                  <>
                                    <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                      Modalidade
                                    </span>
                                    <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                                      Sem juros
                                    </strong>
                                  </>
                                ) : (
                                  <>
                                    <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                      Juro/Mês ({formatPercent(emprestimo.taxaMensalPercent)})
                                    </span>
                                    <strong className="text-base" style={{ color: 'var(--p-ink-strong)' }}>
                                      {formatBRL(emprestimo.juroMensalValor, ocultarValoresEfetivo)}
                                    </strong>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-2">
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
                                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                                >
                                  <MessageCircle className="h-4 w-4" />
                                  WhatsApp
                                </a>
                              )}
                              {fixa ? (
                                (effectivePermissions.receiveInterest || effectivePermissions.editCapital) &&
                                emprestimo.status === 'ativo' && (
                                  <button
                                    type="button"
                                    onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                    className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
                                    style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    Quitar
                                  </button>
                                )
                              ) : (
                                effectivePermissions.receiveInterest &&
                                statusMes !== 'pago' &&
                                emprestimo.status === 'ativo' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReceberJuro(emprestimo.id, competencia)}
                                    className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
                                    style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    Receber
                                  </button>
                                )
                              )}
                              <button
                                type="button"
                                onClick={() => setDetalheEmprestimoId(emprestimo.id)}
                                className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold"
                                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                              >
                                Detalhes
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {aba === 'clientes' && (
          <ClientesView
            clientes={data.clientes}
            emprestimos={data.emprestimos}
            ocultarValores={ocultarValoresEfetivo}
            canCreateLoan={effectivePermissions.createLoan}
            canManagePortal={
              isAdmin ||
              effectivePermissions.receiveInterest ||
              effectivePermissions.editCapital ||
              effectivePermissions.printSheets
            }
            storageMode={storageMode}
            ledgerId={activeLedgerId}
            pixEnabled={Boolean(data.pixConfig?.enabled)}
            defaultRequireLast4={data.pixConfig?.exigirUltimos4Digitos !== false}
            onNovoParaCliente={(clienteId) => {
              setNovoClientePreselect(clienteId);
              setNovoDrawerOpen(true);
            }}
            onAbrirEmprestimo={(emprestimoId) => setDetalheEmprestimoId(emprestimoId)}
          />
        )}

        {aba === 'financeiro' && effectivePermissions.viewTotals && (
          <FinanceiroView
            data={data}
            competencia={competencia}
            ocultarValores={ocultarValoresEfetivo}
            canEditCapital={effectivePermissions.editCapital}
            canEditConfig={effectivePermissions.editWhatsappConfig}
            onAdicionarMovimentoCaixa={handleAdicionarMovimentoCaixa}
            onRemoverMovimentoCaixa={handleRemoverMovimentoCaixa}
            onAtualizarMetaMensal={handleAtualizarMetaMensal}
            onAtualizarSociosConfig={handleAtualizarSociosConfig}
            onAbrirEmprestimo={(emprestimoId) => setDetalheEmprestimoId(emprestimoId)}
          />
        )}

        {aba === 'quitados' && (
          <QuitadosView
            emprestimos={data.emprestimos}
            clientes={data.clientes}
            ocultarValores={ocultarValoresEfetivo}
            onAbrirEmprestimo={(emprestimoId) => setDetalheEmprestimoId(emprestimoId)}
          />
        )}

        {aba === 'imprimir' && effectivePermissions.printSheets && (
          <PrintCenterView
            linhasMes={linhasMes}
            competencia={competencia}
            ledgerName={storageMode !== 'browser-local' ? activeLedgerName : undefined}
            canViewTotals={effectivePermissions.viewTotals}
          />
        )}

        {aba === 'admin' && isAdmin && storageMode !== 'browser-local' && (
          <AdminHubView
            activeSection={adminSection}
            onChangeSection={setAdminSection}
            competencia={competencia}
            ocultarValores={ocultarValoresEfetivo}
            refreshKey={ledgersRefreshTick}
            data={data}
            ledgers={ledgers}
            activeLedgerId={activeLedgerId}
            activeLedgerName={activeLedgerName}
            isSampleMode={isSampleMode}
            storageMode={storageMode}
            onSelectLedger={(lid, initialTerm) => handleSelectLedger(lid, initialTerm)}
            onNewLedger={() => void handleOpenLedgerForm('create', null)}
            onEditLedger={(ledger, loadedUsers) => void handleOpenLedgerForm('edit', ledger, loadedUsers)}
            onLedgersUpdated={async () => {
              await refreshLedgersList();
            }}
            onUpdateConfig={(partial) => setData((prev) => ({ ...prev, ...partial }))}
            onExportBackup={handleExportBackup}
            onExportCSV={handleExportCSV}
            onExportFullBackup={async () => {
              const full = await fetchFullBackupV2();
              const agora = new Date().toISOString().slice(0, 10);
              downloadTextFile(
                `caixafacil-backup-completo-${agora}.json`,
                JSON.stringify(full, null, 2),
                'application/json',
              );
              setToast({ mensagem: 'Backup completo de todas as cadernetas exportado.' });
            }}
            onImportBackup={async (restored) => {
              const saved = await replaceStateAsAdmin(restored, activeLedgerId);
              currentRevisionRef.current = saved.revision;
              skipNextCloudSaveRef.current = true;
              setIsSampleMode(false);
              setData(restored);
              setSyncState('saved');
              setLedgersRefreshTick((t) => t + 1);
              setToast({ mensagem: 'Backup da caderneta restaurado com sucesso.' });
            }}
            onImportFullBackup={async (backupV2) => {
              const res = await restoreFullBackupV2(backupV2);
              setLedgers(res.ledgers);
              setLedgersRefreshTick((t) => t + 1);
              const nextId =
                res.ledgers.find((l) => l.id === activeLedgerIdRef.current)?.id ??
                res.ledgers.find((l) => !l.archived)?.id ??
                res.ledgers[0]?.id ??
                null;
              if (nextId) {
                await carregarEstadoNuvem(nextId);
              }
              setIsSampleMode(false);
              setToast({ mensagem: `Backup completo restaurado (${res.restoredCount} cadernetas).` });
            }}
            onLoadSampleData={handleCarregarExemplo}
            onClearAllData={handleLimparTudo}
            onToast={(msg) => setToast({ mensagem: msg })}
          />
        )}
      </main>

      {/* Drawers */}
      {effectivePermissions.createLoan && (
        <NovoEmprestimoDrawer
          open={novoDrawerOpen}
          clientes={data.clientes}
          emprestimos={data.emprestimos}
          initialClienteId={novoClientePreselect}
          onClose={() => {
            setNovoDrawerOpen(false);
            setNovoClientePreselect(undefined);
          }}
          onSave={handleCriarEmprestimo}
        />
      )}

      <DetalhesEmprestimoDrawer
        open={Boolean(detalheLinha)}
        emprestimo={detalheLinha?.emprestimo}
        cliente={detalheLinha?.cliente}
        competencia={competencia}
        statusMes={detalheLinha?.statusMes}
        diasAtraso={detalheLinha?.diasAtraso}
        pagamentoMes={detalheLinha?.pagamentoMes}
        templateLembrete={data.whatsappTemplateLembrete}
        templateRecibo={data.whatsappTemplateRecibo}
        ocultarValores={ocultarValoresEfetivo}
        canReceiveInterest={effectivePermissions.receiveInterest}
        canReverseInterest={effectivePermissions.reverseInterest}
        canEditCapital={effectivePermissions.editCapital}
        canDeleteRecords={effectivePermissions.deleteRecords}
        canCreateLoan={effectivePermissions.createLoan}
        isAdmin={isAdmin && storageMode !== 'browser-local'}
        todosEmprestimos={data.emprestimos}
        todosClientes={data.clientes}
        currentLedgerId={activeLedgerId}
        ledgerName={storageMode !== 'browser-local' ? activeLedgerName : undefined}
        availableLedgers={ledgers}
        storageMode={storageMode}
        pixEnabled={Boolean(data.pixConfig?.enabled)}
        defaultRequireLast4={data.pixConfig?.exigirUltimos4Digitos !== false}
        canManagePortal={
          isAdmin ||
          effectivePermissions.receiveInterest ||
          effectivePermissions.editCapital ||
          effectivePermissions.printSheets
        }
        onClose={() => setDetalheEmprestimoId(null)}
        onOpenContrato={(eid) => setDetalheEmprestimoId(eid)}
        onOpenReceipt={(r) => {
          const enriched = prepareAndPersistReceipt(r);
          setReceiptCanUndo(false);
          setActiveReceipt(enriched);
        }}
        onAtualizarCadastro={handleAtualizarCadastro}
        onRenegociarContrato={handleRenegociarContrato}
        onReceberJuro={(empId, comp, forma, valorCents, dataPg, codigoComprovante) =>
          handleReceberJuro(empId, comp, forma, valorCents, dataPg, codigoComprovante)
        }
        onEstornarJuro={handleEstornarJuro}
        onReceberDividaFixa={handleReceberDividaFixa}
        onEstornarMovimentoDividaFixa={handleEstornarMovimentoDividaFixa}
        onAporteCapital={handleAporte}
        onAbaterCapital={handleAbater}
        onQuitarEmprestimo={handleQuitar}
        onExcluirEmprestimo={handleExcluir}
        onTransferContract={handleTransferContract}
      />

      {canOpenBackupDrawer && (
        <BackupConfigDrawer
          open={backupDrawerOpen}
          data={data}
          ledgerName={storageMode !== 'browser-local' ? activeLedgerName : undefined}
          isSampleMode={isSampleMode}
          isAdmin={isAdmin}
          canManageBackups={effectivePermissions.manageBackups}
          canEditWhatsappConfig={effectivePermissions.editWhatsappConfig}
          storageMode={storageMode}
          onClose={() => setBackupDrawerOpen(false)}
          onOpenUsersPanel={() => openAdminSection('equipe')}
          onExportBackup={handleExportBackup}
          onExportCSV={handleExportCSV}
          onExportFullBackup={async () => {
            const full = await fetchFullBackupV2();
            const agora = new Date().toISOString().slice(0, 10);
            downloadTextFile(
              `caixafacil-backup-completo-${agora}.json`,
              JSON.stringify(full, null, 2),
              'application/json',
            );
            setToast({ mensagem: 'Backup completo de todas as cadernetas exportado.' });
          }}
          onImportBackup={async (restored) => {
            if (storageMode === 'browser-local') {
              localStorage.removeItem(SAMPLE_FLAG_KEY);
            } else {
              const saved = await replaceStateAsAdmin(restored, activeLedgerId);
              currentRevisionRef.current = saved.revision;
              skipNextCloudSaveRef.current = true;
            }
            setIsSampleMode(false);
            setData(restored);
            setSyncState('saved');
            setLedgersRefreshTick((t) => t + 1);
            setToast({ mensagem: 'Backup da caderneta restaurado com sucesso.' });
          }}
          onImportFullBackup={async (backupV2) => {
            const res = await restoreFullBackupV2(backupV2);
            setLedgers(res.ledgers);
            setLedgersRefreshTick((t) => t + 1);
            const nextId =
              res.ledgers.find((l) => l.id === activeLedgerIdRef.current)?.id ??
              res.ledgers.find((l) => !l.archived)?.id ??
              res.ledgers[0]?.id ??
              null;
            if (nextId) {
              await carregarEstadoNuvem(nextId);
            }
            setIsSampleMode(false);
            setBackupDrawerOpen(false);
            setToast({ mensagem: `Backup completo restaurado (${res.restoredCount} cadernetas).` });
          }}
          onUpdateConfig={(partial) => setData((prev) => ({ ...prev, ...partial }))}
          onLoadSampleData={handleCarregarExemplo}
          onClearAllData={handleLimparTudo}
        />
      )}

      {isAdmin && storageMode !== 'browser-local' && (
        <LedgerFormDrawer
          open={ledgerFormOpen}
          mode={ledgerFormMode}
          ledger={editingLedger}
          users={ledgerUsers}
          totalLedgersCount={ledgers.length}
          activeLedgersCount={ledgers.filter((l) => !l.archived).length}
          onClose={() => setLedgerFormOpen(false)}
          onSaved={async (msg, affectedLedger, deletedId) => {
            const nextLedgers = await refreshLedgersList();
            if (deletedId && activeLedgerIdRef.current === deletedId) {
              const fallbackId = nextLedgers.find((l) => !l.archived)?.id ?? nextLedgers[0]?.id ?? null;
              if (fallbackId) {
                await carregarEstadoNuvem(fallbackId);
              }
            } else if (affectedLedger && affectedLedger.id === activeLedgerIdRef.current) {
              setActiveLedgerName(affectedLedger.name);
              setActiveLedgerArchived(affectedLedger.archived);
            } else if (ledgerFormMode === 'create' && affectedLedger) {
              await carregarEstadoNuvem(affectedLedger.id);
              setAba('agenda');
            }
            setToast({ mensagem: msg });
          }}
        />
      )}

      {authUsername && (
        <ContaDrawer
          open={contaDrawerOpen}
          username={authUsername}
          displayName={authDisplayName}
          role={authRole}
          hasPin={hasPin}
          storageMode={storageMode}
          loggingOut={loggingOut}
          canInstallApp={Boolean(installPrompt)}
          autoOpenWhatsApp={autoOpenWhatsApp}
          onToggleAutoOpenWhatsApp={handleToggleAutoOpenWhatsApp}
          onInstallApp={async () => {
            if (!installPrompt) return;
            await installPrompt.prompt();
            const choice = await installPrompt.userChoice;
            if (choice.outcome === 'accepted') {
              setInstallPrompt(null);
            }
          }}
          onClose={() => setContaDrawerOpen(false)}
          onPinStateChanged={(nextHasPin) => setHasPin(nextHasPin)}
          onLockNow={hasPin ? () => void handleLockWithPin() : undefined}
          onLogout={() => void handleLogoutTotal()}
        />
      )}

      {/* Botão flutuante "+ Novo Empréstimo" confortável no polegar no celular */}
      {effectivePermissions.createLoan && ((aba === 'agenda' && data.emprestimos.length > 0) || aba === 'clientes') && (
        <button
          type="button"
          onClick={() => {
            setNovoClientePreselect(undefined);
            setNovoDrawerOpen(true);
          }}
          className="no-print ui-transition fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 inline-flex min-h-12 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-lg active:scale-[0.97] md:hidden"
          style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Novo Empréstimo</span>
        </button>
      )}

      {/* Navegação inferior estilo app Android + Folha Mais */}
      <MobileBottomNav
        aba={aba}
        menuOpen={mobileMenuOpen}
        pendentesCount={resumoMes.quantidadeAtrasados + resumoMes.quantidadeVenceHoje}
        onSelectAba={(nextAba) => {
          setMobileMenuOpen(false);
          setAba(nextAba);
        }}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

      <MobileMenuSheet
        open={mobileMenuOpen}
        authUsername={authUsername}
        authDisplayName={authDisplayName}
        authRole={authRole}
        hasPin={hasPin}
        isAdmin={isAdmin}
        storageMode={storageMode}
        canViewTotals={effectivePermissions.viewTotals}
        canPrintSheets={effectivePermissions.printSheets}
        canOpenBackupDrawer={canOpenBackupDrawer}
        loggingOut={loggingOut}
        onClose={() => setMobileMenuOpen(false)}
        onOpenFinanceiro={() => setAba('financeiro')}
        onOpenPrint={() => setAba('imprimir')}
        onOpenAdminSection={openAdminSection}
        onOpenConta={() => setContaDrawerOpen(true)}
        onOpenBackup={() => setBackupDrawerOpen(true)}
        onLockPin={() => void handleLockWithPin()}
        onLogout={() => void handleLogoutTotal()}
      />

      <ReciboPagamentoModal
        open={Boolean(activeReceipt)}
        receipt={activeReceipt}
        templateRecibo={data.whatsappTemplateRecibo}
        autoOpenWhatsApp={autoOpenWhatsApp}
        canUndo={Boolean(
          receiptCanUndo &&
            effectivePermissions.reverseInterest &&
            activeReceipt?.emprestimoId &&
            (activeReceipt?.competencia || activeReceipt?.movimentoId),
        )}
        onToggleAutoOpenWhatsApp={handleToggleAutoOpenWhatsApp}
        onUndo={() => {
          if (!activeReceipt?.emprestimoId) return;
          if (activeReceipt.movimentoId) {
            handleEstornarMovimentoDividaFixa(activeReceipt.emprestimoId, activeReceipt.movimentoId);
          } else if (activeReceipt.competencia) {
            handleEstornarJuro(activeReceipt.emprestimoId, activeReceipt.competencia);
          }
          setToast(null);
        }}
        onClose={() => setActiveReceipt(null)}
      />

      {/* Toast com atalhos de recibo WhatsApp e desfazer pagamento */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-4 z-40 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 shadow-lg md:right-4 md:bottom-4 md:left-auto"
          style={{
            backgroundColor: 'var(--p-ink-strong)',
            borderColor: 'var(--p-ink)',
            color: '#f7f9f8',
          }}
        >
          <span className="text-sm font-medium">{toast.mensagem}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {toast.receipt && (
              <button
                type="button"
                onClick={() => {
                  setReceiptCanUndo(Boolean(toast.emprestimoId && (toast.competencia || toast.movimentoId)));
                  setActiveReceipt(toast.receipt!);
                  setToast(null);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ color: 'var(--p-ink-strong)' }}
              >
                <ReceiptText className="h-3.5 w-3.5" />
                Recibo / WhatsApp
              </button>
            )}
            {effectivePermissions.reverseInterest && toast.emprestimoId && (toast.competencia || toast.movimentoId) && (
              <button
                type="button"
                onClick={() => {
                  if (toast.movimentoId) {
                    handleEstornarMovimentoDividaFixa(toast.emprestimoId!, toast.movimentoId);
                  } else if (toast.competencia) {
                    handleEstornarJuro(toast.emprestimoId!, toast.competencia);
                  }
                  setToast(null);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Desfazer
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
