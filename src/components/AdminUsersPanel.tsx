import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  countEnabledPermissions,
  PERMISSION_KEYS,
  ROLE_METADATA,
  type UserRole,
} from '../../shared/permissions.mjs';
import {
  AUDIT_ACTION_META,
  filterAuditLogs,
  formatAuditLogDetails,
  type AuditCategoryFilter,
} from '../domain/adminHelpers';
import {
  deleteAdminUser,
  fetchAdminAuditLogs,
  fetchAdminLedgers,
  fetchAdminUsers,
  updateAdminUser,
  type AdminUserItem,
  type AuditLogItem,
  type LedgerItem,
} from '../domain/api';
import { UserAccessDrawer } from './UserAccessDrawer';

interface AdminUsersPanelProps {
  onToast: (msg: string) => void;
  onLedgersUpdated?: () => Promise<void> | void;
  forcedView?: 'users' | 'audit';
}

type FilterOption = 'todos' | UserRole | 'suspended';
type SubTab = 'users' | 'audit';

function formatDateTimeBR(iso: string | null): string {
  if (!iso) return 'Nunca acessou';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getRoleBadgeStyle(role: UserRole): { bg: string; border: string; color: string } {
  switch (role) {
    case 'admin':
      return { bg: 'var(--p-action)', border: 'var(--p-action)', color: 'var(--p-action-ink)' };
    case 'manager':
      return { bg: 'var(--p-surface)', border: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' };
    case 'viewer':
      return { bg: 'var(--p-warn-bg)', border: 'var(--p-warn-border)', color: 'var(--p-warn-ink)' };
    default:
      return { bg: 'var(--p-bg)', border: 'var(--p-border)', color: 'var(--p-ink)' };
  }
}

export function AdminUsersPanel({ onToast, onLedgersUpdated, forcedView }: AdminUsersPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>(forcedView ?? 'users');
  const effectiveTab = forcedView ?? subTab;
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [ledgers, setLedgers] = useState<LedgerItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditCategory, setAuditCategory] = useState<AuditCategoryFilter>('todos');
  const [auditBusca, setAuditBusca] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FilterOption>('todos');
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      const [usersRes, auditRes, ledgersRes] = await Promise.all([
        fetchAdminUsers(),
        fetchAdminAuditLogs(),
        fetchAdminLedgers(true),
      ]);
      setUsers(usersRes.users);
      setCurrentUserId(usersRes.currentUserId);
      setAuditLogs(auditRes.logs);
      setLedgers(ledgersRes.ledgers);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao carregar painel de usuários.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const total = users.length;
    const admins = users.filter((u) => u.role === 'admin' && u.status === 'active').length;
    const ativosOperacionais = users.filter((u) => u.role !== 'admin' && u.status === 'active').length;
    const suspensos = users.filter((u) => u.status === 'suspended').length;
    return { total, admins, ativosOperacionais, suspensos };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return users.filter((u) => {
      if (filtro === 'suspended' && u.status !== 'suspended') return false;
      if (filtro !== 'todos' && filtro !== 'suspended' && u.role !== filtro) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.displayName ?? '').toLowerCase().includes(q) ||
        ROLE_METADATA[u.role].label.toLowerCase().includes(q)
      );
    });
  }, [users, busca, filtro]);

  const handleToggleSuspend = async (u: AdminUserItem) => {
    setBusyUserId(u.id);
    setConfirmDeleteId(null);
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      await updateAdminUser(u.id, { status: nextStatus });
      await loadData();
      onToast(nextStatus === 'suspended' ? `Acesso de @${u.username} suspenso.` : `Acesso de @${u.username} reativado.`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível alterar o status da conta.');
    } finally {
      setBusyUserId(null);
    }
  };

  const ledgerMap = useMemo(() => new Map(ledgers.map((l) => [l.id, l])), [ledgers]);

  const formatUserLedgersSummary = (u: AdminUserItem): string => {
    if (u.role === 'admin') return 'Todas as cadernetas';
    const ids = u.ledgerIds ?? [];
    if (ids.length === 0) return 'Sem caderneta vinculada';
    const names = ids
      .map((id) => ledgerMap.get(id)?.name ?? id)
      .filter(Boolean);
    if (names.length <= 1) return names[0];
    return `${names[0]} (+${names.length - 1})`;
  };

  const handleConfirmDelete = async (u: AdminUserItem) => {
    setBusyUserId(u.id);
    try {
      await deleteAdminUser(u.id);
      setConfirmDeleteId(null);
      await loadData();
      onToast(`Usuário @${u.username} apagado.`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível apagar o usuário.');
    } finally {
      setBusyUserId(null);
    }
  };

  const filteredAuditLogs = useMemo(
    () => filterAuditLogs(auditLogs, auditCategory, auditBusca),
    [auditLogs, auditCategory, auditBusca],
  );

  return (
    <div className="space-y-5">
      {/* Cabeçalho da seção */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight sm:text-xl" style={{ color: 'var(--p-ink-strong)' }}>
            {effectiveTab === 'audit'
              ? 'Histórico de Auditoria'
              : 'Equipe, Contas e Níveis de Acesso'}
          </h2>
          <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
            {effectiveTab === 'audit'
              ? 'Registro de criação de usuários, trocas de nível, cadernetas, transferências e backups.'
              : 'Crie contas, defina níveis e permissões individuais, vincule cadernetas ou suspenda acessos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            aria-label={effectiveTab === 'audit' ? 'Atualizar registros de auditoria' : 'Atualizar lista de usuários'}
            className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] disabled:opacity-60"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{effectiveTab === 'audit' ? 'Atualizar Registros' : 'Atualizar'}</span>
          </button>

          {effectiveTab === 'users' && (
            <button
              type="button"
              onClick={() => {
                setDrawerMode('create');
                setEditingUser(null);
                setDrawerOpen(true);
              }}
              className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold active:scale-[0.98]"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              <UserPlus className="h-4 w-4" />
              <span>Novo Usuário</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 cartões resumo apenas na visão de usuários */}
      {effectiveTab === 'users' && (
        <section aria-label="Resumo de contas" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border bg-white p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
              Total de contas
            </span>
            <p className="tabular-nums mt-1 text-2xl font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              {stats.total}
            </p>
            <span className="mt-1 block text-xs" style={{ color: 'var(--p-muted)' }}>
              Cadastradas no sistema
            </span>
          </div>

          <div className="rounded-xl border bg-white p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
              Administradores ativos
            </span>
            <p className="tabular-nums mt-1 text-2xl font-bold" style={{ color: 'var(--p-ink)' }}>
              {stats.admins}
            </p>
            <span className="mt-1 block text-xs" style={{ color: 'var(--p-muted)' }}>
              Acesso completo ao painel
            </span>
          </div>

          <div className="rounded-xl border bg-white p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
              Operadores / equipe ativa
            </span>
            <p className="tabular-nums mt-1 text-2xl font-bold" style={{ color: 'var(--p-success-ink)' }}>
              {stats.ativosOperacionais}
            </p>
            <span className="mt-1 block text-xs" style={{ color: 'var(--p-muted)' }}>
              Com permissões definidas
            </span>
          </div>

          <div className="rounded-xl border bg-white p-4" style={{ borderColor: 'var(--p-border)' }}>
            <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
              Contas suspensas
            </span>
            <p
              className="tabular-nums mt-1 text-2xl font-bold"
              style={{ color: stats.suspensos > 0 ? 'var(--p-danger-ink)' : 'var(--p-ink-strong)' }}
            >
              {stats.suspensos}
            </p>
            <span className="mt-1 block text-xs" style={{ color: 'var(--p-muted)' }}>
              {stats.suspensos > 0 ? 'Bloqueadas para login' : 'Nenhuma conta bloqueada'}
            </span>
          </div>
        </section>
      )}

      {erro && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: 'var(--p-danger-bg)',
            borderColor: 'var(--p-danger-border)',
            color: 'var(--p-danger-ink)',
          }}
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {erro}
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
            style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Sub-abas (quando standalone) + Barra de filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--p-border)' }}>
        {!forcedView && (
          <div className="inline-flex rounded-lg border p-1" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}>
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: effectiveTab === 'users' ? '#ffffff' : 'transparent',
                color: effectiveTab === 'users' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
              }}
            >
              <Users className="h-4 w-4" />
              <span>Usuários ({users.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('audit')}
              className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: effectiveTab === 'audit' ? '#ffffff' : 'transparent',
                color: effectiveTab === 'audit' ? 'var(--p-ink-strong)' : 'var(--p-muted)',
              }}
            >
              <History className="h-4 w-4" />
              <span>Registro de Auditoria ({auditLogs.length})</span>
            </button>
          </div>
        )}

        {effectiveTab === 'users' ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--p-muted)' }} />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar usuário ou nome..."
                aria-label="Buscar usuário"
                className="min-h-11 w-full rounded-lg border bg-white pr-3 pl-9 text-xs"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'admin', label: 'Admin' },
                  { id: 'manager', label: 'Gerente' },
                  { id: 'user', label: 'Operador' },
                  { id: 'viewer', label: 'Consulta' },
                  { id: 'suspended', label: 'Suspensos' },
                ] as { id: FilterOption; label: string }[]
              ).map((f) => {
                const active = filtro === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltro(f.id)}
                    className="ui-transition min-h-10 rounded-full border px-3 py-1 text-xs font-semibold"
                    style={{
                      borderColor: active ? 'var(--p-action)' : 'var(--p-border)',
                      backgroundColor: active ? 'var(--p-action)' : '#ffffff',
                      color: active ? 'var(--p-action-ink)' : 'var(--p-muted)',
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--p-muted)' }} />
              <input
                type="search"
                value={auditBusca}
                onChange={(e) => setAuditBusca(e.target.value)}
                placeholder="Filtrar por autor, alvo ou evento..."
                aria-label="Filtrar histórico de auditoria"
                className="min-h-11 w-full rounded-lg border bg-white pr-3 pl-9 text-xs"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'operacional', label: 'Operações (Caixa/Pagtos)' },
                  { id: 'usuarios', label: 'Usuários e Acessos' },
                  { id: 'cadernetas', label: 'Cadernetas' },
                  { id: 'backups', label: 'Backups' },
                ] as { id: AuditCategoryFilter; label: string }[]
              ).map((cat) => {
                const active = auditCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setAuditCategory(cat.id)}
                    className="ui-transition min-h-10 rounded-full border px-3 py-1 text-xs font-semibold"
                    style={{
                      borderColor: active ? 'var(--p-action)' : 'var(--p-border)',
                      backgroundColor: active ? 'var(--p-action)' : '#ffffff',
                      color: active ? 'var(--p-action-ink)' : 'var(--p-muted)',
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Skeleton de carregamento */}
      {loading && users.length === 0 ? (
        <div className="space-y-3 rounded-xl border bg-white p-5" style={{ borderColor: 'var(--p-border)' }}>
          <div className="h-5 w-48 animate-pulse rounded bg-[#ebf0ee]" />
          <div className="h-12 w-full animate-pulse rounded-lg bg-[#ebf0ee]" />
          <div className="h-12 w-full animate-pulse rounded-lg bg-[#ebf0ee]" />
        </div>
      ) : effectiveTab === 'users' ? (
        filteredUsers.length === 0 ? (
          <div className="rounded-xl border bg-white p-8 text-center" style={{ borderColor: 'var(--p-border)' }}>
            <Shield className="mx-auto h-8 w-8" style={{ color: 'var(--p-muted)' }} />
            <h2 className="mt-2 text-base font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Nenhum usuário encontrado nesse filtro
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
              Limpe a busca ou cadastre um novo usuário clicando em + Novo Usuário.
            </p>
          </div>
        ) : (
          <>
            {/* Tabela Desktop */}
            <div className="hidden overflow-hidden rounded-xl border bg-white md:block" style={{ borderColor: 'var(--p-border)' }}>
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr style={{ backgroundColor: 'var(--p-surface)', borderBottom: '1px solid var(--p-border)' }}>
                    <th className="px-4 py-3 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Usuário
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Nível de Acesso
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Segurança e Último Acesso
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const isSelf = currentUserId !== null && u.id === currentUserId;
                    const isLastAdmin = u.role === 'admin' && u.status === 'active' && stats.admins <= 1;
                    const badge = getRoleBadgeStyle(u.role);
                    const permCount = countEnabledPermissions(u.permissions);
                    const isConfirmingDelete = confirmDeleteId === u.id;
                    const rowBusy = busyUserId === u.id;

                    return (
                      <tr
                        key={u.id}
                        style={{ borderBottom: '1px solid var(--p-border)' }}
                        className="hover:bg-[#f7f9f8]"
                      >
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                              {u.displayName || u.username}
                            </span>
                            {isSelf && (
                              <span
                                className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--p-surface)',
                                  borderColor: 'var(--p-border-strong)',
                                  color: 'var(--p-ink)',
                                }}
                              >
                                Você
                              </span>
                            )}
                          </div>
                          <span className="tabular-nums block text-xs" style={{ color: 'var(--p-muted)' }}>
                            @{u.username}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                              style={{ backgroundColor: badge.bg, borderColor: badge.border, color: badge.color }}
                            >
                              {ROLE_METADATA[u.role].label}
                            </span>
                            <span className="tabular-nums text-[11px]" style={{ color: 'var(--p-muted)' }}>
                              {u.role === 'admin'
                                ? 'Acesso total + painel admin'
                                : `${permCount} de ${PERMISSION_KEYS.length} permissões`}
                            </span>
                            <span className="text-[11px]" style={{ color: 'var(--p-ink)' }}>
                              {formatUserLedgersSummary(u)}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <span
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                            style={
                              u.status === 'active'
                                ? {
                                    backgroundColor: 'var(--p-success-bg)',
                                    borderColor: 'var(--p-success-border)',
                                    color: 'var(--p-success-ink)',
                                  }
                                : {
                                    backgroundColor: 'var(--p-danger-bg)',
                                    borderColor: 'var(--p-danger-border)',
                                    color: 'var(--p-danger-ink)',
                                  }
                            }
                          >
                            {u.status === 'active' ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Ativo
                              </>
                            ) : (
                              <>
                                <PauseCircle className="h-3 w-3" />
                                Suspenso
                              </>
                            )}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="space-y-0.5 text-xs">
                            <div className="flex items-center gap-1.5" style={{ color: u.hasPin ? 'var(--p-ink)' : 'var(--p-muted)' }}>
                              <Lock className="h-3.5 w-3.5" />
                              <span>{u.hasPin ? 'PIN de 4 dígitos ativo' : 'Sem PIN'}</span>
                            </div>
                            <span className="tabular-nums block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                              Último acesso: {formatDateTimeBR(u.lastLoginAt)}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-right align-middle">
                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => void handleConfirmDelete(u)}
                                className="min-h-9 rounded-lg px-3 py-1 text-xs font-semibold text-white"
                                style={{ backgroundColor: 'var(--p-danger-ink)' }}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-9 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold"
                                style={{ borderColor: 'var(--p-border-strong)' }}
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setDrawerMode('edit');
                                  setEditingUser(u);
                                  setDrawerOpen(true);
                                }}
                                className="ui-transition inline-flex min-h-9 items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                              >
                                <Settings2 className="h-3.5 w-3.5" />
                                <span>Editar Acessos</span>
                              </button>

                              <button
                                type="button"
                                disabled={rowBusy || isSelf || isLastAdmin}
                                title={
                                  isSelf
                                    ? 'Não é possível suspender a própria conta'
                                    : isLastAdmin
                                      ? 'Mantenha ao menos um administrador ativo'
                                      : u.status === 'active'
                                        ? 'Suspender acesso'
                                        : 'Reativar acesso'
                                }
                                onClick={() => void handleToggleSuspend(u)}
                                className="ui-transition inline-flex min-h-9 items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee] disabled:cursor-not-allowed disabled:opacity-45"
                                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                              >
                                {u.status === 'active' ? (
                                  <>
                                    <PauseCircle className="h-3.5 w-3.5" />
                                    <span>Suspender</span>
                                  </>
                                ) : (
                                  <>
                                    <PlayCircle className="h-3.5 w-3.5" />
                                    <span>Reativar</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={rowBusy || isSelf || isLastAdmin}
                                aria-label={`Apagar usuário ${u.username}`}
                                title={
                                  isSelf
                                    ? 'Não é possível apagar a própria conta'
                                    : isLastAdmin
                                      ? 'O último administrador ativo não pode ser removido'
                                      : 'Apagar usuário'
                                }
                                onClick={() => setConfirmDeleteId(u.id)}
                                className="ui-transition inline-flex min-h-9 items-center justify-center rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#fee2e2] disabled:cursor-not-allowed disabled:opacity-45"
                                style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cartões Mobile */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filteredUsers.map((u) => {
                const isSelf = currentUserId !== null && u.id === currentUserId;
                const isLastAdmin = u.role === 'admin' && u.status === 'active' && stats.admins <= 1;
                const badge = getRoleBadgeStyle(u.role);
                const permCount = countEnabledPermissions(u.permissions);
                const isConfirmingDelete = confirmDeleteId === u.id;
                const rowBusy = busyUserId === u.id;

                return (
                  <article
                    key={u.id}
                    className="space-y-3 rounded-xl border bg-white p-4"
                    style={{ borderColor: 'var(--p-border)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                            {u.displayName || u.username}
                          </h3>
                          {isSelf && (
                            <span
                              className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                              style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}
                            >
                              Você
                            </span>
                          )}
                        </div>
                        <span className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                          @{u.username}
                        </span>
                      </div>
                      <span
                        className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={
                          u.status === 'active'
                            ? {
                                backgroundColor: 'var(--p-success-bg)',
                                borderColor: 'var(--p-success-border)',
                                color: 'var(--p-success-ink)',
                              }
                            : {
                                backgroundColor: 'var(--p-danger-bg)',
                                borderColor: 'var(--p-danger-border)',
                                color: 'var(--p-danger-ink)',
                              }
                        }
                      >
                        {u.status === 'active' ? 'Ativo' : 'Suspenso'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className="rounded-full border px-2.5 py-0.5 font-semibold"
                        style={{ backgroundColor: badge.bg, borderColor: badge.border, color: badge.color }}
                      >
                        {ROLE_METADATA[u.role].label}
                      </span>
                      <span className="tabular-nums" style={{ color: 'var(--p-muted)' }}>
                        {u.role === 'admin' ? 'Acesso total' : `${permCount}/${PERMISSION_KEYS.length} permissões`}
                      </span>
                    </div>

                    <div className="text-xs font-medium" style={{ color: 'var(--p-ink)' }}>
                      Cadernetas: {formatUserLedgersSummary(u)}
                    </div>

                    <div className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                      {u.hasPin ? 'PIN ativo • ' : 'Sem PIN • '}
                      Último acesso: {formatDateTimeBR(u.lastLoginAt)}
                    </div>

                    {isConfirmingDelete ? (
                      <div className="flex items-center justify-end gap-2 border-t pt-2.5" style={{ borderColor: 'var(--p-border)' }}>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                          style={{ borderColor: 'var(--p-border-strong)' }}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() => void handleConfirmDelete(u)}
                          className="min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: 'var(--p-danger-ink)' }}
                        >
                          Confirmar Exclusão
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2 border-t pt-2.5" style={{ borderColor: 'var(--p-border)' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerMode('edit');
                            setEditingUser(u);
                            setDrawerOpen(true);
                          }}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold"
                          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                        >
                          <Settings2 className="h-4 w-4" />
                          <span>Editar Acessos</span>
                        </button>
                        <button
                          type="button"
                          disabled={rowBusy || isSelf || isLastAdmin}
                          onClick={() => void handleToggleSuspend(u)}
                          className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-semibold disabled:opacity-45"
                          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                        >
                          {u.status === 'active' ? 'Suspender' : 'Reativar'}
                        </button>
                        <button
                          type="button"
                          disabled={rowBusy || isSelf || isLastAdmin}
                          aria-label={`Apagar usuário ${u.username}`}
                          onClick={() => setConfirmDeleteId(u.id)}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border bg-white px-3 py-2 text-xs font-semibold disabled:opacity-45"
                          style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )
      ) : (
        /* Sub-aba Registro de Auditoria */
        <div className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: 'var(--p-border)' }}>
          {filteredAuditLogs.length === 0 ? (
            <div className="p-8 text-center">
              <History className="mx-auto h-8 w-8" style={{ color: 'var(--p-muted)' }} />
              <p className="mt-2 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                {auditLogs.length === 0
                  ? 'Nenhuma alteração administrativa registrada ainda.'
                  : 'Nenhum registro encontrado para esse filtro.'}
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--p-border)' }}>
              {filteredAuditLogs.map((log) => {
                const meta = AUDIT_ACTION_META[log.action] ?? {
                  label: log.action,
                  category: 'usuarios' as const,
                  tone: 'neutral' as const,
                };
                const badgeStyle =
                  meta.tone === 'success'
                    ? { bg: 'var(--p-success-bg)', border: 'var(--p-success-border)', color: 'var(--p-success-ink)' }
                    : meta.tone === 'warn'
                      ? { bg: 'var(--p-warn-bg)', border: 'var(--p-warn-border)', color: 'var(--p-warn-ink)' }
                      : meta.tone === 'danger'
                        ? { bg: 'var(--p-danger-bg)', border: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }
                        : { bg: 'var(--p-bg)', border: 'var(--p-border)', color: 'var(--p-ink)' };

                return (
                  <div
                    key={log.id}
                    className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{ backgroundColor: badgeStyle.bg, borderColor: badgeStyle.border, color: badgeStyle.color }}
                        >
                          {meta.label}
                        </span>
                        <span className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          @{log.targetUsername}
                        </span>
                        <span className="text-xs" style={{ color: 'var(--p-muted)' }}>
                          por <strong>@{log.actorUsername}</strong>
                        </span>
                      </div>
                      <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                        {formatAuditLogDetails(log)}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 text-xs" style={{ color: 'var(--p-muted)' }}>
                      {formatDateTimeBR(log.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <UserAccessDrawer
        open={drawerOpen}
        mode={drawerMode}
        targetUser={editingUser}
        currentUserId={currentUserId}
        activeAdminsCount={stats.admins}
        ledgers={ledgers}
        onClose={() => setDrawerOpen(false)}
        onSaved={async (msg) => {
          await loadData();
          await onLedgersUpdated?.();
          onToast(msg);
        }}
      />
    </div>
  );
}
