import { useEffect, useState } from 'react';
import { AlertTriangle, Archive, ArchiveRestore, BookOpen, Save, Trash2, X } from 'lucide-react';
import {
  createAdminLedger,
  deleteAdminLedger,
  updateAdminLedger,
  type AdminUserItem,
  type LedgerItem,
} from '../domain/api';
import { useDrawerClose } from '../hooks/useDrawerClose';

interface LedgerFormDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  ledger: LedgerItem | null;
  users: AdminUserItem[];
  totalLedgersCount: number;
  activeLedgersCount: number;
  onClose: () => void;
  onSaved: (message: string, affectedLedger?: LedgerItem, deletedId?: string) => Promise<void> | void;
}

export function LedgerFormDrawer({
  open,
  mode,
  ledger,
  users,
  totalLedgersCount,
  activeLedgersCount,
  onClose,
  onSaved,
}: LedgerFormDrawerProps) {
  const [name, setName] = useState('');
  const [ownerUserId, setOwnerUserId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [erro, setErro] = useState('');

  const handleBackdropClick = useDrawerClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    setErro('');
    setBusy(false);
    setShowDeleteBox(false);
    setConfirmDeleteText('');
    if (mode === 'edit' && ledger) {
      setName(ledger.name);
      setOwnerUserId(ledger.ownerUserId ? String(ledger.ownerUserId) : '');
    } else {
      setName('');
      setOwnerUserId('');
    }
  }, [open, mode, ledger]);

  if (!open) return null;

  const canArchive = mode === 'edit' && ledger && (ledger.archived || activeLedgersCount > 1);
  const canDelete = mode === 'edit' && ledger && totalLedgersCount > 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setErro('Informe um nome com pelo menos 2 caracteres para a caderneta.');
      return;
    }

    const parsedOwner = ownerUserId ? Number(ownerUserId) : null;
    setBusy(true);
    try {
      if (mode === 'create') {
        const res = await createAdminLedger({
          name: cleanName,
          ownerUserId: parsedOwner,
        });
        await onSaved(`Caderneta "${res.ledger.name}" criada com sucesso.`, res.ledger);
        onClose();
      } else if (ledger) {
        const res = await updateAdminLedger(ledger.id, {
          name: cleanName,
          ownerUserId: parsedOwner,
        });
        await onSaved(`Caderneta "${res.ledger.name}" atualizada.`, res.ledger);
        onClose();
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar a caderneta.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!ledger) return;
    setErro('');
    setBusy(true);
    try {
      const res = await updateAdminLedger(ledger.id, { archived: !ledger.archived });
      await onSaved(
        res.ledger.archived
          ? `Caderneta "${res.ledger.name}" arquivada (somente leitura).`
          : `Caderneta "${res.ledger.name}" reativada.`,
        res.ledger,
      );
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao alterar situação da caderneta.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!ledger) return;
    setErro('');
    if (confirmDeleteText.trim().toLowerCase() !== ledger.name.trim().toLowerCase()) {
      setErro(`Digite "${ledger.name}" exatamente para confirmar a exclusão.`);
      return;
    }
    setBusy(true);
    try {
      await deleteAdminLedger(ledger.id);
      await onSaved(`Caderneta "${ledger.name}" removida.`, undefined, ledger.id);
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao excluir a caderneta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-ledger-form-drawer"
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
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--p-card)', color: 'var(--p-action)' }}
            >
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 id="titulo-ledger-form-drawer" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {mode === 'create' ? 'Nova Caderneta' : `Editar Caderneta`}
              </h2>
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                {mode === 'create'
                  ? 'Crie uma carteira separada para outro cobrador ou operação.'
                  : 'Renomeie, altere o responsável ou arquive esta caderneta.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel da caderneta"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-white"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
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

          <form id="ledger-form" onSubmit={handleSubmit} className="space-y-4 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
            <div>
              <label htmlFor="lf-name" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Nome da Caderneta
              </label>
              <input
                id="lf-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Caderneta de João ou Carteira Centro"
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div>
              <label htmlFor="lf-owner" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Responsável principal (opcional)
              </label>
              <select
                id="lf-owner"
                value={ownerUserId}
                onChange={(e) => setOwnerUserId(e.target.value)}
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <option value="">Sem responsável fixo (uso livre por vínculo)</option>
                {users.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.displayName ? `${u.displayName} (@${u.username})` : `@${u.username}`}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                Ao escolher um responsável, ele recebe acesso automático a esta caderneta.
              </p>
            </div>
          </form>

          {mode === 'edit' && ledger && (
            <>
              <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  Arquivamento
                </h3>
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  {ledger.archived
                    ? 'Esta caderneta está arquivada e bloqueada contra edições. Reative para voltar a cobrar nela.'
                    : 'Arquivar mantém todo o histórico preservado em modo somente leitura sem apagar clientes.'}
                </p>
                <button
                  type="button"
                  disabled={busy || !canArchive}
                  onClick={() => void handleToggleArchive()}
                  className="ui-transition inline-flex min-h-11 items-center gap-2 rounded-lg border bg-white px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:cursor-not-allowed disabled:opacity-45"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  {ledger.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                  <span>{ledger.archived ? 'Reativar Caderneta' : 'Arquivar Caderneta'}</span>
                </button>
                {!canArchive && (
                  <p className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    Mantenha pelo menos uma caderneta ativa no sistema.
                  </p>
                )}
              </section>

              <section
                className="space-y-3 rounded-xl border p-4"
                style={{ borderColor: 'var(--p-danger-border)', backgroundColor: 'var(--p-bg)' }}
              >
                <h3 className="text-sm font-semibold" style={{ color: 'var(--p-danger-ink)' }}>
                  Zona de Exclusão
                </h3>
                <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                  Remove permanentemente esta caderneta, clientes e contratos vinculados a ela.
                </p>

                {!showDeleteBox ? (
                  <button
                    type="button"
                    disabled={busy || !canDelete}
                    onClick={() => setShowDeleteBox(true)}
                    className="ui-transition inline-flex min-h-11 items-center gap-2 rounded-lg border bg-white px-4 py-2 text-xs font-semibold hover:bg-[#fee2e2] disabled:cursor-not-allowed disabled:opacity-45"
                    style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Excluir Caderneta</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-lg border bg-white p-3" style={{ borderColor: 'var(--p-danger-border)' }}>
                    <label htmlFor="lf-confirm-del" className="block text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                      Digite <strong>{ledger.name}</strong> para confirmar a exclusão:
                    </label>
                    <input
                      id="lf-confirm-del"
                      type="text"
                      value={confirmDeleteText}
                      onChange={(e) => setConfirmDeleteText(e.target.value)}
                      className="min-h-10 w-full rounded-lg border px-3 py-1.5 text-sm"
                      style={{ borderColor: 'var(--p-danger-border)' }}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDeleteBox(false);
                          setConfirmDeleteText('');
                        }}
                        className="min-h-9 rounded-lg border px-3 py-1 text-xs font-semibold"
                        style={{ borderColor: 'var(--p-border-strong)' }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete()}
                        className="min-h-9 rounded-lg px-3 py-1 text-xs font-semibold text-white"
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

        <div
          className="flex items-center justify-end gap-2 border-t px-5 py-3.5"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-lg border bg-white px-4 py-2 text-xs font-semibold"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="ledger-form"
            disabled={busy}
            className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-60"
            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
          >
            <Save className="h-4 w-4" />
            <span>{busy ? 'Salvando...' : mode === 'create' ? 'Criar Caderneta' : 'Salvar Alterações'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
