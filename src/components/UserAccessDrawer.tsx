import { useEffect, useState } from 'react';
import {
  BookOpen,
  AlertTriangle,
  KeyRound,
  LogOut,
  Shield,
  ShieldAlert,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PERMISSION_METADATA,
  resolveEffectivePermissions,
  ROLE_METADATA,
  USER_ROLES,
  type UserPermissions,
  type UserRole,
  type UserStatus,
} from '../../shared/permissions.mjs';
import {
  clearAdminUserPin,
  createAdminUser,
  deleteAdminUser,
  resetAdminUserPassword,
  revokeAdminUserSessions,
  updateAdminUser,
  type AdminUserItem,
  type LedgerItem,
} from '../domain/api';

interface UserAccessDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  targetUser: AdminUserItem | null;
  currentUserId: number | null;
  activeAdminsCount: number;
  ledgers: LedgerItem[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function UserAccessDrawer({
  open,
  mode,
  targetUser,
  currentUserId,
  activeAdminsCount,
  ledgers,
  onClose,
  onSaved,
}: UserAccessDrawerProps) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [status, setStatus] = useState<UserStatus>('active');
  const [permissions, setPermissions] = useState<UserPermissions>(() => resolveEffectivePermissions('user'));
  const [selectedLedgerIds, setSelectedLedgerIds] = useState<string[]>([]);
  const [defaultLedgerId, setDefaultLedgerId] = useState<string | null>(null);
  const [createPersonalLedger, setCreatePersonalLedger] = useState(true);

  const [newPassword, setNewPassword] = useState('');
  const [confirmDeleteInput, setConfirmDeleteInput] = useState('');
  const [showDeleteBox, setShowDeleteBox] = useState(false);

  const [saving, setSaving] = useState(false);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  useEffect(() => {
    if (!open) return;
    setErro('');
    setSucesso('');
    setNewPassword('');
    setConfirmDeleteInput('');
    setShowDeleteBox(false);
    setSaving(false);
    setSecurityBusy(false);

    if (mode === 'edit' && targetUser) {
      const initLedgers = targetUser.ledgerIds ?? [];
      setUsername(targetUser.username);
      setDisplayName(targetUser.displayName ?? '');
      setPassword('');
      setRole(targetUser.role);
      setStatus(targetUser.status);
      setPermissions(resolveEffectivePermissions(targetUser.role, targetUser.permissions));
      setSelectedLedgerIds(initLedgers);
      setDefaultLedgerId(targetUser.defaultLedgerId ?? initLedgers[0] ?? null);
      setCreatePersonalLedger(false);
    } else {
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('user');
      setStatus('active');
      setPermissions(resolveEffectivePermissions('user'));
      setSelectedLedgerIds([]);
      setDefaultLedgerId(null);
      setCreatePersonalLedger(true);
    }
  }, [open, mode, targetUser]);

  if (!open) return null;

  const isSelf = mode === 'edit' && Boolean(targetUser && currentUserId && targetUser.id === currentUserId);
  const isLastActiveAdmin =
    mode === 'edit' &&
    Boolean(targetUser && targetUser.role === 'admin' && targetUser.status === 'active' && activeAdminsCount <= 1);

  const handleSelectRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setPermissions(resolveEffectivePermissions(nextRole));
    setErro('');
  };

  const handleTogglePermission = (key: keyof UserPermissions) => {
    if (role === 'admin') return;
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleLedger = (ledgerId: string) => {
    setSelectedLedgerIds((prev) => {
      const exists = prev.includes(ledgerId);
      const next = exists ? prev.filter((id) => id !== ledgerId) : [...prev, ledgerId];
      if (!next.includes(defaultLedgerId ?? '')) {
        setDefaultLedgerId(next[0] ?? null);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setSucesso('');

    if (mode === 'create') {
      const cleanUser = username.trim().toLowerCase();
      if (cleanUser.length < 3 || cleanUser.length > 32 || !/^[a-z0-9._-]+$/.test(cleanUser)) {
        setErro('Use de 3 a 32 letras minúsculas, números, ponto ou hífen no nome de usuário.');
        return;
      }
      if (password.length < 6) {
        setErro('A senha inicial precisa ter pelo menos 6 caracteres.');
        return;
      }
      if (role !== 'admin' && !createPersonalLedger && selectedLedgerIds.length === 0) {
        setErro('Marque para criar uma caderneta própria ou selecione pelo menos uma caderneta.');
        return;
      }

      setSaving(true);
      try {
        await createAdminUser({
          username: cleanUser,
          displayName: displayName.trim() || null,
          password,
          role,
          permissions: role === 'admin' ? null : permissions,
          ledgerIds: role === 'admin' ? undefined : selectedLedgerIds,
          defaultLedgerId,
          createPersonalLedger: role !== 'admin' && createPersonalLedger,
        });
        await onSaved(`Usuário "${cleanUser}" criado como ${ROLE_METADATA[role].label}.`);
        onClose();
      } catch (err) {
        setErro(err instanceof Error ? err.message : 'Não foi possível criar o usuário.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!targetUser) return;
    setSaving(true);
    try {
      await updateAdminUser(targetUser.id, {
        displayName: displayName.trim() || null,
        role,
        status,
        permissions: role === 'admin' ? null : permissions,
        ledgerIds: role === 'admin' ? undefined : selectedLedgerIds,
        defaultLedgerId,
      });
      await onSaved(`Acessos de "${targetUser.username}" atualizados.`);
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível atualizar o usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!targetUser) return;
    setErro('');
    setSucesso('');
    if (newPassword.length < 6) {
      setErro('A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    setSecurityBusy(true);
    try {
      await resetAdminUserPassword(targetUser.id, newPassword);
      setNewPassword('');
      setSucesso('Senha redefinida e sessões anteriores encerradas.');
      await onSaved('Senha redefinida com sucesso.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao redefinir senha.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleClearPin = async () => {
    if (!targetUser) return;
    setErro('');
    setSucesso('');
    setSecurityBusy(true);
    try {
      await clearAdminUserPin(targetUser.id);
      setSucesso('Bloqueio por PIN removido desta conta.');
      await onSaved(`PIN de "${targetUser.username}" removido.`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao remover PIN.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!targetUser) return;
    setErro('');
    setSucesso('');
    setSecurityBusy(true);
    try {
      await revokeAdminUserSessions(targetUser.id);
      setSucesso('Sessões ativas encerradas em todos os aparelhos.');
      await onSaved(`Sessões de "${targetUser.username}" encerradas.`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao encerrar sessões.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!targetUser) return;
    setErro('');
    if (confirmDeleteInput.trim().toLowerCase() !== targetUser.username.toLowerCase()) {
      setErro(`Digite "${targetUser.username}" exatamente para confirmar a exclusão.`);
      return;
    }
    setSecurityBusy(true);
    try {
      await deleteAdminUser(targetUser.id);
      await onSaved(`Usuário "${targetUser.username}" apagado.`);
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao apagar usuário.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const financePerms = PERMISSION_METADATA.filter((p) => p.group === 'finance');
  const toolPerms = PERMISSION_METADATA.filter((p) => p.group === 'tools');

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-user-access-drawer"
    >
      <div
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-xl flex-col overflow-hidden border-l shadow-xl"
        style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
      >
        {/* Cabeçalho */}
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--p-card)', color: 'var(--p-action)' }}
            >
              {mode === 'create' ? <UserPlus className="h-5 w-5" /> : <Shield className="h-5 w-5" />}
            </div>
            <div>
              <h2 id="titulo-user-access-drawer" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {mode === 'create' ? 'Novo Usuário' : `Editar Acessos — @${targetUser?.username}`}
              </h2>
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                {mode === 'create'
                  ? 'Defina login, nível de acesso e permissões no caixa.'
                  : 'Ajuste nível, permissões individuais, senha ou exclusão da conta.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel do usuário"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-white active:scale-[0.98]"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {erro && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--p-danger-bg)',
                borderColor: 'var(--p-danger-border)',
                color: 'var(--p-danger-ink)',
              }}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {sucesso && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--p-success-bg)',
                borderColor: 'var(--p-success-border)',
                color: 'var(--p-success-ink)',
              }}
            >
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{sucesso}</span>
            </div>
          )}

          <form id="user-access-form" onSubmit={handleSubmit} className="space-y-5">
            {/* Dados básicos */}
            <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                Dados da Conta
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ua-username" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Usuário para login
                  </label>
                  <input
                    id="ua-username"
                    type="text"
                    value={username}
                    disabled={mode === 'edit'}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex: carlos.caixa"
                    className="min-h-11 w-full rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-70"
                    style={{
                      backgroundColor: mode === 'edit' ? 'var(--p-bg)' : '#ffffff',
                      borderColor: 'var(--p-border-strong)',
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="ua-display-name" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Nome de exibição (opcional)
                  </label>
                  <input
                    id="ua-display-name"
                    type="text"
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex: Carlos Eduardo"
                    className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
              </div>

              {mode === 'create' ? (
                <div>
                  <label htmlFor="ua-password" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    Senha inicial
                  </label>
                  <input
                    id="ua-password"
                    type="password"
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo de 6 caracteres"
                    className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div>
                    <span className="block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                      Situação do Acesso
                    </span>
                    <span className="text-xs" style={{ color: 'var(--p-muted)' }}>
                      Contas suspensas têm o login bloqueado na hora.
                    </span>
                  </div>
                  <div className="inline-flex rounded-lg border p-1" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
                    <button
                      type="button"
                      onClick={() => setStatus('active')}
                      className="ui-transition min-h-9 rounded-md px-3 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: status === 'active' ? 'var(--p-success-bg)' : 'transparent',
                        color: status === 'active' ? 'var(--p-success-ink)' : 'var(--p-muted)',
                      }}
                    >
                      Ativo
                    </button>
                    <button
                      type="button"
                      disabled={isSelf || isLastActiveAdmin}
                      title={
                        isSelf
                          ? 'Você não pode suspender sua própria conta'
                          : isLastActiveAdmin
                            ? 'Mantenha pelo menos um administrador ativo'
                            : 'Suspender acesso desta conta'
                      }
                      onClick={() => setStatus('suspended')}
                      className="ui-transition min-h-9 rounded-md px-3 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                      style={{
                        backgroundColor: status === 'suspended' ? 'var(--p-danger-bg)' : 'transparent',
                        color: status === 'suspended' ? 'var(--p-danger-ink)' : 'var(--p-muted)',
                      }}
                    >
                      Suspenso
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Nível de acesso */}
            <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <div>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Nível de Acesso
                </h3>
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  Escolha o perfil base. Ao trocar o nível, as permissões abaixo são ajustadas automaticamente.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {USER_ROLES.map((r) => {
                  const meta = ROLE_METADATA[r];
                  const selected = role === r;
                  const disabledRole = (isSelf || isLastActiveAdmin) && r !== 'admin';
                  return (
                    <button
                      key={r}
                      type="button"
                      disabled={disabledRole}
                      onClick={() => handleSelectRole(r)}
                      aria-pressed={selected}
                      className="ui-transition flex flex-col items-start rounded-xl border p-3 text-left active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                      style={{
                        borderColor: selected ? 'var(--p-action)' : 'var(--p-border-strong)',
                        backgroundColor: selected ? 'var(--p-surface)' : '#ffffff',
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          {meta.label}
                        </span>
                        <span
                          className="h-4 w-4 rounded-full border"
                          style={{
                            borderColor: selected ? 'var(--p-action)' : 'var(--p-border-strong)',
                            backgroundColor: selected ? 'var(--p-action)' : 'transparent',
                          }}
                        />
                      </div>
                      <span className="mt-1 text-xs leading-snug" style={{ color: 'var(--p-muted)' }}>
                        {meta.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(isSelf || isLastActiveAdmin) && (
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  Proteção ativa: o administrador principal atual não pode se rebaixar ou suspender a si mesmo.
                </p>
              )}
            </section>

            {/* Matriz de Permissões Granulares */}
            <section className="space-y-4 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Permissões Individuais
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                    {role === 'admin'
                      ? 'Administradores sempre possuem acesso total e irrestrições de gestão.'
                      : 'Personalize exatamente o que esta conta pode ver e operar.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--p-ink)' }}>
                  Operação Financeira
                </p>
                {financePerms.map((item) => (
                  <label
                    key={item.key}
                    className={`flex min-h-11 items-start gap-3 rounded-lg border px-3 py-2.5 ${
                      role === 'admin' ? 'cursor-default opacity-75' : 'cursor-pointer hover:bg-[#f7f9f8]'
                    }`}
                    style={{ borderColor: 'var(--p-border)' }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(permissions[item.key])}
                      disabled={role === 'admin'}
                      onChange={() => handleTogglePermission(item.key)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#06525c]"
                    />
                    <span className="block">
                      <span className="block text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {item.label}
                      </span>
                      <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                        {item.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--p-ink)' }}>
                  Impressão, Mensagens e Backup
                </p>
                {toolPerms.map((item) => (
                  <label
                    key={item.key}
                    className={`flex min-h-11 items-start gap-3 rounded-lg border px-3 py-2.5 ${
                      role === 'admin' ? 'cursor-default opacity-75' : 'cursor-pointer hover:bg-[#f7f9f8]'
                    }`}
                    style={{ borderColor: 'var(--p-border)' }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(permissions[item.key])}
                      disabled={role === 'admin'}
                      onChange={() => handleTogglePermission(item.key)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#06525c]"
                    />
                    <span className="block">
                      <span className="block text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {item.label}
                      </span>
                      <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                        {item.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </section>
            {/* Cadernetas Autorizadas */}
            <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Cadernetas Autorizadas
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                    {role === 'admin'
                      ? 'Administradores enxergam todas as cadernetas. Escolha a caderneta padrão de abertura.'
                      : 'Defina quais cadernetas de cobrança este usuário pode abrir e operar.'}
                  </p>
                </div>
              </div>

              {role === 'admin' ? (
                ledgers.length > 0 && (
                  <div>
                    <label htmlFor="ua-default-ledger" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                      Caderneta padrão ao entrar
                    </label>
                    <select
                      id="ua-default-ledger"
                      value={defaultLedgerId ?? ''}
                      onChange={(e) => setDefaultLedgerId(e.target.value || null)}
                      className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      <option value="">Primeira caderneta ativa</option>
                      {ledgers.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}{l.archived ? ' (Arquivada)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  {mode === 'create' && (
                    <label
                      className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5"
                      style={{
                        borderColor: createPersonalLedger ? 'var(--p-action)' : 'var(--p-border)',
                        backgroundColor: createPersonalLedger ? 'var(--p-surface)' : '#ffffff',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={createPersonalLedger}
                        onChange={(e) => setCreatePersonalLedger(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#06525c]"
                      />
                      <span className="block">
                        <span className="block text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Criar caderneta própria automaticamente
                        </span>
                        <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                          Cria uma agenda separada (ex.: Caderneta de {(displayName || username || 'Cobrador').trim()}) pronta para uso.
                        </span>
                      </span>
                    </label>
                  )}

                  {ledgers.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium" style={{ color: 'var(--p-ink)' }}>
                        Cadernetas existentes vinculadas
                      </span>
                      {ledgers
                        .filter((l) => !l.archived || selectedLedgerIds.includes(l.id))
                        .map((l) => {
                          const checked = selectedLedgerIds.includes(l.id);
                          const isDefault = defaultLedgerId === l.id;
                          return (
                            <div
                              key={l.id}
                              className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2"
                              style={{
                                borderColor: checked ? 'var(--p-action)' : 'var(--p-border)',
                                backgroundColor: checked ? 'var(--p-bg)' : '#ffffff',
                              }}
                            >
                              <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleLedger(l.id)}
                                  className="h-4 w-4 shrink-0 accent-[#06525c]"
                                />
                                <span className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                  {l.name}
                                  {l.archived ? ' (Arquivada)' : ''}
                                </span>
                              </label>
                              {checked && (
                                <button
                                  type="button"
                                  onClick={() => setDefaultLedgerId(l.id)}
                                  className="min-h-8 rounded-md border px-2 py-1 text-[11px] font-semibold"
                                  style={{
                                    borderColor: isDefault ? 'var(--p-action)' : 'var(--p-border-strong)',
                                    backgroundColor: isDefault ? 'var(--p-action)' : '#ffffff',
                                    color: isDefault ? 'var(--p-action-ink)' : 'var(--p-ink)',
                                  }}
                                >
                                  {isDefault ? 'Padrão' : 'Tornar padrão'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </section>
          </form>

          {/* Ações de Segurança e Exclusão (somente edição) */}
          {mode === 'edit' && targetUser && (
            <>
              <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <KeyRound className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  Segurança e Sessões desta Conta
                </h3>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="password"
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nova senha temporária (6+ caracteres)"
                    aria-label="Nova senha do usuário"
                    className="min-h-11 flex-1 rounded-lg border bg-white px-3 py-2 text-sm"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                  <button
                    type="button"
                    disabled={securityBusy}
                    onClick={() => void handleResetPassword()}
                    className="ui-transition inline-flex min-h-11 items-center justify-center rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] disabled:opacity-60"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    Redefinir Senha
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={securityBusy || !targetUser.hasPin}
                    onClick={() => void handleClearPin()}
                    className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    {targetUser.hasPin ? 'Limpar PIN de 4 dígitos' : 'Sem PIN configurado'}
                  </button>

                  <button
                    type="button"
                    disabled={securityBusy}
                    onClick={() => void handleRevokeSessions()}
                    className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98] disabled:opacity-60"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Forçar Saída em Aparelhos
                  </button>
                </div>
              </section>

              <section
                className="space-y-3 rounded-xl border p-4"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-danger-border)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--p-danger-ink)' }}>
                      <ShieldAlert className="h-4 w-4" />
                      Apagar Conta de Usuário
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                      Remove o acesso deste usuário. Os clientes e empréstimos do caixa continuam salvos.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSelf || isLastActiveAdmin || securityBusy}
                    title={
                      isSelf
                        ? 'Você não pode apagar sua própria conta'
                        : isLastActiveAdmin
                          ? 'Mantenha pelo menos um administrador ativo'
                          : 'Apagar usuário'
                    }
                    onClick={() => setShowDeleteBox((v) => !v)}
                    className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#fee2e2] disabled:cursor-not-allowed disabled:opacity-45"
                    style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Apagar Usuário
                  </button>
                </div>

                {showDeleteBox && (
                  <div className="space-y-2 rounded-lg border bg-white p-3" style={{ borderColor: 'var(--p-danger-border)' }}>
                    <label htmlFor="ua-confirm-delete" className="block text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                      Digite <strong>{targetUser.username}</strong> para confirmar a exclusão permanente:
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="ua-confirm-delete"
                        type="text"
                        value={confirmDeleteInput}
                        onChange={(e) => setConfirmDeleteInput(e.target.value)}
                        placeholder={targetUser.username}
                        className="min-h-10 flex-1 rounded-lg border px-3 py-1.5 text-xs"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      />
                      <button
                        type="button"
                        disabled={securityBusy}
                        onClick={() => void handleDeleteUser()}
                        className="min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                        style={{ backgroundColor: 'var(--p-danger-ink)' }}
                      >
                        Confirmar Exclusão
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Rodapé fixo */}
        <div
          className="flex items-center justify-end gap-2 border-t px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="ui-transition min-h-11 rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-[#f7f9f8]"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="user-access-form"
            disabled={saving}
            className="ui-transition min-h-11 rounded-lg px-5 py-2 text-sm font-semibold active:scale-[0.98] disabled:opacity-60"
            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
          >
            {saving ? 'Salvando...' : mode === 'create' ? 'Criar Usuário' : 'Salvar Alterações'}
          </button>
        </div>
      </div>
    </div>
  );
}
