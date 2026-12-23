import {
  Archive,
  BookOpen,
  ChevronRight,
  Database,
  FileSignature,
  History,
  Lock,
  LogOut,
  Printer,
  QrCode,
  Shield,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AdminSectionId } from '../domain/adminHelpers';
import { ROLE_METADATA, type UserRole } from '../../shared/permissions.mjs';
import type { StorageMode } from '../domain/api';
import { useDrawerClose } from '../hooks/useDrawerClose';

interface MobileMenuSheetProps {
  open: boolean;
  authUsername: string | null;
  authDisplayName: string | null;
  authRole: UserRole | null;
  hasPin: boolean;
  isAdmin: boolean;
  storageMode: StorageMode;
  canViewTotals: boolean;
  canPrintSheets: boolean;
  canOpenBackupDrawer: boolean;
  loggingOut: boolean;
  onClose: () => void;
  onOpenFinanceiro: () => void;
  onOpenQuitados: () => void;
  onOpenTermos: () => void;
  onOpenPrint: () => void;
  onOpenAdminSection?: (section: AdminSectionId) => void;
  onOpenConta: () => void;
  onOpenBackup: () => void;
  onLockPin: () => void;
  onLogout: () => void;
}

export function MobileMenuSheet({
  open,
  authUsername,
  authDisplayName,
  authRole,
  hasPin,
  isAdmin,
  storageMode,
  canViewTotals,
  canPrintSheets,
  canOpenBackupDrawer,
  loggingOut,
  onClose,
  onOpenFinanceiro,
  onOpenQuitados,
  onOpenTermos,
  onOpenPrint,
  onOpenAdminSection,
  onOpenConta,
  onOpenBackup,
  onLockPin,
  onLogout,
}: MobileMenuSheetProps) {
  const handleBackdropClick = useDrawerClose(open, onClose);
  if (!open) return null;

  const roleLabel = ROLE_METADATA[authRole ?? 'user']?.label ?? 'Operador';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end bg-black/40 md:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-mobile-menu"
      onClick={handleBackdropClick}
    >
      <div
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border-t bg-white px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full"
          style={{ backgroundColor: 'var(--p-border-strong)' }}
        />

        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 id="titulo-mobile-menu" className="text-base font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              Mais Opções
            </h2>
            {authUsername && (
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                {authDisplayName ? `${authDisplayName} (@${authUsername})` : `@${authUsername}`} • {roleLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu de opções"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-[#f7f9f8]"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2">
          {canViewTotals && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQuitados();
              }}
              className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
              >
                <Archive className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Contratos Quitados
                </span>
                <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                  Histórico de acordos pagos e dívidas encerradas
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
            </button>
          )}

          {canViewTotals && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFinanceiro();
              }}
              className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
              >
                <Wallet className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Fluxo de Caixa e Histórico
                </span>
                <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                  Entradas, saídas, lucros e lançamentos manuais
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTermos();
            }}
            className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
            style={{ borderColor: 'var(--p-border-strong)' }}
          >
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
            >
              <FileSignature className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                Termos Jurídicos e Anexos
              </span>
              <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                Emitir termo A4 com CPF e guardar documentos
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
          </button>

          {canPrintSheets && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPrint();
              }}
              className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
              >
                <Printer className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Imprimir Folha A4
                </span>
                <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                  Folha em branco ou lista de cobrança do mês
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
            </button>
          )}

          {authUsername && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenConta();
              }}
              className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
              >
                <User className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Minha Conta e Segurança
                </span>
                <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                  Trocar senha, PIN de 4 dígitos e atalho no celular
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
            </button>
          )}

          {isAdmin && storageMode !== 'browser-local' && onOpenAdminSection ? (
            <div className="space-y-1.5 rounded-xl border p-2.5" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
              <div className="flex items-center gap-1.5 px-1 text-xs font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                <Shield className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
                <span>Painel Administrativo</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'cadernetas', label: 'Cadernetas', icon: BookOpen },
                    { id: 'equipe', label: 'Equipe e Acessos', icon: Users },
                    { id: 'pix_whatsapp', label: 'Pix e WhatsApp', icon: QrCode },
                    { id: 'backups', label: 'Backups e Dados', icon: Database },
                    { id: 'auditoria', label: 'Auditoria', icon: History },
                  ] as { id: AdminSectionId; label: string; icon: typeof BookOpen }[]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdminSection(item.id);
                      }}
                      className="ui-transition flex min-h-11 items-center gap-2 rounded-lg border bg-white px-2.5 py-2 text-left text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            canOpenBackupDrawer && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBackup();
                }}
                className="ui-transition flex min-h-14 w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:bg-[#f7f9f8] active:scale-[0.99]"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
                >
                  <Database className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    {isAdmin ? 'Backup e Administração' : 'Backup e Mensagens'}
                  </span>
                  <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                    Exportar JSON/CSV, Caixa Livre e textos do WhatsApp
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--p-muted)' }} />
              </button>
            )
          )}

          {authUsername && hasPin && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockPin();
              }}
              className="ui-transition flex min-h-12 w-full items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left hover:bg-[#f7f9f8]"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span className="text-sm font-semibold">Bloquear Tela com PIN Agora</span>
            </button>
          )}

          {authUsername && (
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="ui-transition flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm font-semibold hover:bg-[#fee2e2] disabled:opacity-60"
              style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
            >
              <LogOut className="h-4 w-4" />
              <span>{loggingOut ? 'Saindo...' : 'Sair da Conta'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
