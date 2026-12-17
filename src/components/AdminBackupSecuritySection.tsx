import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { StorageMode } from '../domain/api';
import { formatDateBR } from '../domain/format';
import { parseAnyBackupJSON } from '../domain/storage';
import type { CaixaFacilData, FullBackupV2 } from '../domain/types';

interface AdminBackupSecuritySectionProps {
  data: CaixaFacilData;
  ledgerName?: string;
  isSampleMode: boolean;
  isAdmin: boolean;
  canManageBackups: boolean;
  storageMode: StorageMode;
  layout?: 'split' | 'compact';
  onExportBackup: () => void;
  onExportCSV: () => void;
  onExportFullBackup?: () => Promise<void> | void;
  onImportBackup: (restored: CaixaFacilData) => Promise<void> | void;
  onImportFullBackup?: (backup: FullBackupV2) => Promise<void> | void;
  onLoadSampleData: () => Promise<void> | void;
  onClearAllData: () => Promise<void> | void;
  onAfterDangerousAction?: () => void;
}

export function AdminBackupSecuritySection({
  data,
  ledgerName,
  isSampleMode,
  isAdmin,
  canManageBackups,
  storageMode,
  layout = 'compact',
  onExportBackup,
  onExportCSV,
  onExportFullBackup,
  onImportBackup,
  onImportFullBackup,
  onLoadSampleData,
  onClearAllData,
  onAfterDangerousAction,
}: AdminBackupSecuritySectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<CaixaFacilData | null>(null);
  const [importV2Preview, setImportV2Preview] = useState<FullBackupV2 | null>(null);
  const [importErro, setImportErro] = useState('');
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);

  const diasSemBackup = (() => {
    if (!data.ultimoBackupEm) return null;
    const diff = Date.now() - new Date(data.ultimoBackupEm).getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24));
  })();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportErro('');
    setImportPreview(null);
    setImportV2Preview(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAnyBackupJSON(text);
      if (parsed.kind === 'full') {
        if (!isAdmin) {
          setImportErro('A restauração completa de todas as cadernetas (v2) é exclusiva do administrador.');
          return;
        }
        setImportV2Preview(parsed.backup);
      } else {
        setImportPreview(parsed.data);
      }
    } catch (err) {
      setImportErro(err instanceof Error ? err.message : 'Erro ao ler o arquivo de backup.');
    } finally {
      e.target.value = '';
    }
  };

  const isSplit = layout === 'split';

  return (
    <div className={isSplit ? 'space-y-5' : 'space-y-6'}>
      {canManageBackups && (
        <div className={isSplit ? 'grid grid-cols-1 gap-5 lg:grid-cols-12' : 'space-y-6'}>
          <div className={isSplit ? 'space-y-5 lg:col-span-7' : 'space-y-6'}>
            {isAdmin && storageMode !== 'browser-local' && onExportFullBackup && (
              <section
                aria-label="Backup completo de todas as cadernetas"
                className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      <ShieldCheck className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                      Backup Completo do Sistema (Todas as Cadernetas)
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                      Recomendado: exporta todas as cadernetas, clientes, contratos, histórico, mensagens e chaves Pix em um único arquivo .json (v2).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onExportFullBackup()}
                  className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                >
                  <Download className="h-4 w-4" />
                  Exportar Backup Completo (.json v2)
                </button>
              </section>
            )}

            <section
              aria-label="Backup da caderneta ativa"
              className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
              style={{ borderColor: 'var(--p-border)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <Database className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  {ledgerName ? `Exportar Caderneta: ${ledgerName}` : 'Cópia de Segurança (Backup)'}
                </h3>
                {data.ultimoBackupEm && (
                  <span className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                    Último backup: {formatDateBR(data.ultimoBackupEm.slice(0, 10))}
                  </span>
                )}
              </div>

              {(diasSemBackup === null || diasSemBackup >= 7) && data.clientes.length > 0 && (
                <div
                  className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
                  style={{ backgroundColor: 'var(--p-warn-bg)', borderColor: 'var(--p-warn-border)', color: 'var(--p-warn-ink)' }}
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {diasSemBackup === null
                      ? 'Você ainda não baixou um arquivo de backup. Salve uma cópia para segurança extra.'
                      : `Já faz ${diasSemBackup} dias desde o último backup exportado.`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <Download className="h-4 w-4" />
                  {ledgerName ? 'Baixar JSON da Caderneta' : 'Salvar Backup (.json)'}
                </button>

                <button
                  type="button"
                  onClick={onExportCSV}
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Exportar Planilha (.csv)
                </button>
              </div>
            </section>
          </div>

          <div className={isSplit ? 'space-y-5 lg:col-span-5' : 'space-y-6'}>
            <section
              aria-label="Restaurar arquivo de backup"
              className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
              style={{ borderColor: 'var(--p-border)' }}
            >
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <Upload className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  Restaurar Arquivo de Backup
                </h3>
                <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                  Aceita arquivo individual (.json v1) para a caderneta atual ou completo (.json v2) para todo o sistema.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <Upload className="h-4 w-4" />
                Escolher Arquivo Backup (.json v1 ou v2)
              </button>

              {importErro && (
                <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                  {importErro}
                </p>
              )}

              {importPreview && (
                <div className="space-y-2 rounded-lg border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border-strong)' }}>
                  <p className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Backup de caderneta pronto para restaurar{ledgerName ? ` em "${ledgerName}"` : ''}:
                  </p>
                  <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                    {importPreview.clientes.length} clientes e {importPreview.emprestimos.length} contratos encontrados. Os dados da caderneta atual serão substituídos.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImportPreview(null)}
                      className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onImportBackup(importPreview);
                        setImportPreview(null);
                      }}
                      className="min-h-10 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      Confirmar Restauração
                    </button>
                  </div>
                </div>
              )}

              {importV2Preview && onImportFullBackup && (
                <div className="space-y-2 rounded-lg border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-warn-border)' }}>
                  <p className="text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Backup Completo (Todas as Cadernetas) pronto para restaurar:
                  </p>
                  <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                    {importV2Preview.ledgers.length}{' '}
                    {importV2Preview.ledgers.length === 1 ? 'caderneta encontrada' : 'cadernetas encontradas'}. Todas as cadernetas atuais serão substituídas.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImportV2Preview(null)}
                      className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onImportFullBackup(importV2Preview);
                        setImportV2Preview(null);
                      }}
                      className="min-h-10 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                    >
                      Restaurar Todas
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {isAdmin && (
        <section
          aria-label="Dados de teste e zona de risco"
          className="space-y-3 rounded-xl border bg-white p-4 sm:p-5"
          style={{ borderColor: 'var(--p-danger-border)' }}
        >
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              <AlertTriangle className="h-4 w-4" style={{ color: 'var(--p-danger-ink)' }} />
              Dados de Teste e Reinício
            </h3>
            <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
              Ações aplicadas apenas à caderneta atualmente selecionada ({ledgerName ?? 'Principal'}). Exporte um backup antes de limpar dados reais.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {!isSampleMode && (
              <button
                type="button"
                onClick={async () => {
                  await onLoadSampleData();
                  onAfterDangerousAction?.();
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
              >
                <RotateCcw className="h-4 w-4" />
                Carregar Exemplo da Agenda
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmarLimpar((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#fee2e2]"
              style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
            >
              <Trash2 className="h-4 w-4" />
              Apagar Todos os Dados
            </button>
          </div>

          {confirmarLimpar && (
            <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-danger-bg)', borderColor: 'var(--p-danger-border)' }}>
              <p className="tabular-nums text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                Isso apagará todos os {data.clientes.length} clientes e {data.emprestimos.length} contratos desta caderneta. Recomendamos exportar um backup antes.
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmarLimpar(false)}
                  className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onClearAllData();
                    setConfirmarLimpar(false);
                    onAfterDangerousAction?.();
                  }}
                  className="min-h-10 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: 'var(--p-danger-ink)' }}
                >
                  Confirmar Limpeza
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
