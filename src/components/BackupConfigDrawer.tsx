import { ArrowUpRight, Shield, X } from 'lucide-react';
import type { StorageMode } from '../domain/api';
import type { CaixaFacilData, FullBackupV2 } from '../domain/types';
import { useDrawerClose } from '../hooks/useDrawerClose';
import { AdminBackupSecuritySection } from './AdminBackupSecuritySection';
import { AdminPixWhatsappSection } from './AdminPixWhatsappSection';

interface BackupConfigDrawerProps {
  open: boolean;
  data: CaixaFacilData;
  ledgerName?: string;
  isSampleMode: boolean;
  isAdmin: boolean;
  canManageBackups: boolean;
  canEditWhatsappConfig: boolean;
  storageMode: StorageMode;
  onClose: () => void;
  onOpenUsersPanel?: () => void;
  onExportBackup: () => void;
  onExportCSV: () => void;
  onExportFullBackup?: () => Promise<void> | void;
  onImportBackup: (restored: CaixaFacilData) => Promise<void> | void;
  onImportFullBackup?: (backup: FullBackupV2) => Promise<void> | void;
  onUpdateConfig: (partial: Partial<CaixaFacilData>) => void;
  onLoadSampleData: () => Promise<void> | void;
  onClearAllData: () => Promise<void> | void;
}

export function BackupConfigDrawer({
  open,
  data,
  ledgerName,
  isSampleMode,
  isAdmin,
  canManageBackups,
  canEditWhatsappConfig,
  storageMode,
  onClose,
  onOpenUsersPanel,
  onExportBackup,
  onExportCSV,
  onExportFullBackup,
  onImportBackup,
  onImportFullBackup,
  onUpdateConfig,
  onLoadSampleData,
  onClearAllData,
}: BackupConfigDrawerProps) {
  const handleBackdropClick = useDrawerClose(open, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-backup-config"
      onClick={handleBackdropClick}
    >
      <div
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden border-l shadow-xl"
        style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div>
            <h2 id="titulo-backup-config" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              {isAdmin ? 'Backup e Administração' : 'Backup e Mensagens'}
            </h2>
            <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
              {isAdmin
                ? 'Cópia de segurança, gestão de equipe e ajustes do caixa.'
                : 'Exportação de cópias de segurança e preferências autorizadas.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar backup e administração"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-white"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {(canManageBackups || isAdmin) && (
            <AdminBackupSecuritySection
              data={data}
              ledgerName={ledgerName}
              isSampleMode={isSampleMode}
              isAdmin={isAdmin}
              canManageBackups={canManageBackups}
              storageMode={storageMode}
              layout="compact"
              onExportBackup={onExportBackup}
              onExportCSV={onExportCSV}
              onExportFullBackup={onExportFullBackup}
              onImportBackup={onImportBackup}
              onImportFullBackup={onImportFullBackup}
              onLoadSampleData={onLoadSampleData}
              onClearAllData={onClearAllData}
              onAfterDangerousAction={onClose}
            />
          )}

          {isAdmin && storageMode !== 'browser-local' && onOpenUsersPanel && (
            <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <Shield className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  Painel Administrativo Completo
                </h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                  Gerencie cadernetas, contas de equipe, permissões individuais e auditoria em tela cheia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUsersPanel();
                }}
                className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <span>Abrir Painel Administrativo</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </section>
          )}

          {canEditWhatsappConfig && (
            <AdminPixWhatsappSection
              data={data}
              ledgerName={ledgerName}
              layout="compact"
              onUpdateConfig={onUpdateConfig}
            />
          )}
        </div>
      </div>
    </div>
  );
}
