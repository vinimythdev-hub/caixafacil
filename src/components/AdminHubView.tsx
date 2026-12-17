import { BookOpen, Database, History, QrCode, Shield, Users } from 'lucide-react';
import type { AdminSectionId } from '../domain/adminHelpers';
import type { AdminUserItem, LedgerItem, StorageMode } from '../domain/api';
import { formatDateBR } from '../domain/format';
import type { CaixaFacilData, FullBackupV2 } from '../domain/types';
import { AdminBackupSecuritySection } from './AdminBackupSecuritySection';
import { AdminLedgersOverview } from './AdminLedgersOverview';
import { AdminPixWhatsappSection } from './AdminPixWhatsappSection';
import { AdminUsersPanel } from './AdminUsersPanel';

interface AdminHubViewProps {
  activeSection: AdminSectionId;
  onChangeSection: (section: AdminSectionId) => void;
  competencia: string;
  ocultarValores: boolean;
  refreshKey: number;
  data: CaixaFacilData;
  ledgers: LedgerItem[];
  activeLedgerId: string | null;
  activeLedgerName: string;
  isSampleMode: boolean;
  storageMode: StorageMode;
  onSelectLedger: (ledgerId: string, initialSearchTerm?: string) => Promise<void> | void;
  onNewLedger: () => void;
  onEditLedger: (ledger: LedgerItem, users: AdminUserItem[]) => void;
  onLedgersUpdated: () => Promise<void> | void;
  onUpdateConfig: (partial: Partial<CaixaFacilData>) => void;
  onExportBackup: () => void;
  onExportCSV: () => void;
  onExportFullBackup: () => Promise<void> | void;
  onImportBackup: (restored: CaixaFacilData) => Promise<void> | void;
  onImportFullBackup: (backup: FullBackupV2) => Promise<void> | void;
  onLoadSampleData: () => Promise<void> | void;
  onClearAllData: () => Promise<void> | void;
  onToast: (msg: string) => void;
}

const ADMIN_SECTIONS: { id: AdminSectionId; label: string; shortLabel: string; icon: typeof BookOpen }[] = [
  { id: 'cadernetas', label: 'Cadernetas', shortLabel: 'Cadernetas', icon: BookOpen },
  { id: 'equipe', label: 'Equipe e Acessos', shortLabel: 'Equipe', icon: Users },
  { id: 'pix_whatsapp', label: 'Pix, Portal e WhatsApp', shortLabel: 'Pix e WhatsApp', icon: QrCode },
  { id: 'backups', label: 'Backups e Segurança', shortLabel: 'Backups', icon: Database },
  { id: 'auditoria', label: 'Auditoria', shortLabel: 'Auditoria', icon: History },
];

export function AdminHubView({
  activeSection,
  onChangeSection,
  competencia,
  ocultarValores,
  refreshKey,
  data,
  ledgers,
  activeLedgerId,
  activeLedgerName,
  isSampleMode,
  storageMode,
  onSelectLedger,
  onNewLedger,
  onEditLedger,
  onLedgersUpdated,
  onUpdateConfig,
  onExportBackup,
  onExportCSV,
  onExportFullBackup,
  onImportBackup,
  onImportFullBackup,
  onLoadSampleData,
  onClearAllData,
  onToast,
}: AdminHubViewProps) {
  const activeLedgersCount = ledgers.filter((l) => !l.archived).length;
  const archivedLedgersCount = ledgers.filter((l) => l.archived).length;
  const pixActive = Boolean(data.pixConfig?.enabled && data.pixConfig?.chave);
  const connectionLabel =
    storageMode === 'postgres'
      ? 'PostgreSQL (Nuvem)'
      : storageMode === 'local-file'
        ? 'Arquivo Local'
        : 'Navegador';

  return (
    <div className="space-y-5">
      {/* Faixa superior com resumo real do ambiente */}
      <section
        aria-label="Resumo do ambiente administrativo"
        className="rounded-xl border bg-white p-4 sm:p-5"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: 'var(--p-surface)',
                borderColor: 'var(--p-border)',
                color: 'var(--p-action)',
              }}
            >
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl" style={{ color: 'var(--p-ink-strong)' }}>
                Painel Administrativo
              </h1>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--p-muted)' }}>
                Caderneta ativa: <strong style={{ color: 'var(--p-ink-strong)' }}>{activeLedgerName}</strong> • Conexão:{' '}
                <span>{connectionLabel}</span>
              </p>
            </div>
          </div>

          <div className="tabular-nums flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeSection('cadernetas')}
              className="ui-transition inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
              style={{ borderColor: 'var(--p-border)', backgroundColor: 'var(--p-bg)', color: 'var(--p-ink-strong)' }}
            >
              <span>
                {activeLedgersCount} {activeLedgersCount === 1 ? 'caderneta ativa' : 'cadernetas ativas'}
              </span>
              {archivedLedgersCount > 0 && (
                <span style={{ color: 'var(--p-muted)' }}>({archivedLedgersCount} arq.)</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onChangeSection('pix_whatsapp')}
              className="ui-transition inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
              style={
                pixActive
                  ? {
                      backgroundColor: 'var(--p-success-bg)',
                      borderColor: 'var(--p-success-border)',
                      color: 'var(--p-success-ink)',
                    }
                  : {
                      backgroundColor: 'var(--p-bg)',
                      borderColor: 'var(--p-border)',
                      color: 'var(--p-muted)',
                    }
              }
            >
              <span>Pix: {pixActive ? 'Ativado' : 'Não configurado'}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection('backups')}
              className="ui-transition inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
              style={
                data.ultimoBackupEm
                  ? { backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)', color: 'var(--p-ink)' }
                  : {
                      backgroundColor: 'var(--p-warn-bg)',
                      borderColor: 'var(--p-warn-border)',
                      color: 'var(--p-warn-ink)',
                    }
              }
            >
              <span>
                {data.ultimoBackupEm
                  ? `Backup: ${formatDateBR(data.ultimoBackupEm.slice(0, 10))}`
                  : 'Backup ainda não exportado'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Navegação mobile (pílulas horizontais) */}
      <nav
        aria-label="Seções administrativas (celular)"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden"
      >
        {ADMIN_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => onChangeSection(sec.id)}
              aria-current={active ? 'page' : undefined}
              className="ui-transition inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold"
              style={{
                borderColor: active ? 'var(--p-action)' : 'var(--p-border-strong)',
                backgroundColor: active ? 'var(--p-action)' : '#ffffff',
                color: active ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
              }}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{sec.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Workspace desktop (sidebar esquerda + conteúdo principal) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <aside className="hidden lg:col-span-3 lg:block">
          <nav
            aria-label="Menu do painel administrativo"
            className="sticky top-28 space-y-1 rounded-xl border p-2"
            style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
          >
            {ADMIN_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onChangeSection(sec.id)}
                  aria-current={active ? 'page' : undefined}
                  className="ui-transition flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold"
                  style={{
                    backgroundColor: active ? 'var(--p-action)' : 'transparent',
                    color: active ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                  }}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{sec.label}</span>
                  </span>
                  {sec.id === 'cadernetas' && (
                    <span
                      className="tabular-nums rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: active ? 'rgba(255,255,255,0.18)' : '#ffffff',
                        color: active ? '#f7f9f8' : 'var(--p-muted)',
                      }}
                    >
                      {activeLedgersCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 lg:col-span-9">
          {activeSection === 'cadernetas' && (
            <AdminLedgersOverview
              embedded
              activeLedgerId={activeLedgerId}
              competencia={competencia}
              ocultarValores={ocultarValores}
              refreshKey={refreshKey}
              onOpenLedger={onSelectLedger}
              onNewLedger={onNewLedger}
              onEditLedger={onEditLedger}
            />
          )}

          {activeSection === 'equipe' && (
            <AdminUsersPanel
              forcedView="users"
              onToast={onToast}
              onLedgersUpdated={onLedgersUpdated}
            />
          )}

          {activeSection === 'pix_whatsapp' && (
            <AdminPixWhatsappSection
              data={data}
              ledgerName={activeLedgerName}
              activeLedgerId={activeLedgerId}
              ledgers={ledgers}
              layout="split"
              onSelectLedger={(lid) => onSelectLedger(lid)}
              onUpdateConfig={onUpdateConfig}
            />
          )}

          {activeSection === 'backups' && (
            <AdminBackupSecuritySection
              data={data}
              ledgerName={activeLedgerName}
              isSampleMode={isSampleMode}
              isAdmin
              canManageBackups
              storageMode={storageMode}
              layout="split"
              onExportBackup={onExportBackup}
              onExportCSV={onExportCSV}
              onExportFullBackup={onExportFullBackup}
              onImportBackup={onImportBackup}
              onImportFullBackup={onImportFullBackup}
              onLoadSampleData={onLoadSampleData}
              onClearAllData={onClearAllData}
            />
          )}

          {activeSection === 'auditoria' && (
            <AdminUsersPanel
              forcedView="audit"
              onToast={onToast}
              onLedgersUpdated={onLedgersUpdated}
            />
          )}
        </div>
      </div>
    </div>
  );
}
