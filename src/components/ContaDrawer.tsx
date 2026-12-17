import { useEffect, useState } from 'react';
import { Lock, LogOut, MessageCircle, ShieldCheck, Smartphone, Unlock, X } from 'lucide-react';
import { ROLE_METADATA } from '../../shared/permissions.mjs';
import {
  changeAccountPassword,
  removePinOnServer,
  setPinOnServer,
  type StorageMode,
  type UserRole,
} from '../domain/api';
import { useDrawerClose } from '../hooks/useDrawerClose';

interface ContaDrawerProps {
  open: boolean;
  username: string;
  displayName?: string | null;
  role: UserRole | null;
  hasPin: boolean;
  storageMode: StorageMode;
  loggingOut?: boolean;
  canInstallApp?: boolean;
  autoOpenWhatsApp?: boolean;
  onToggleAutoOpenWhatsApp?: (next: boolean) => void;
  onInstallApp?: () => Promise<void> | void;
  onClose: () => void;
  onPinStateChanged: (hasPin: boolean) => void;
  onLockNow?: () => void;
  onLogout: () => void;
}

export function ContaDrawer({
  open,
  username,
  displayName,
  role,
  hasPin,
  storageMode,
  loggingOut = false,
  canInstallApp = false,
  autoOpenWhatsApp = false,
  onToggleAutoOpenWhatsApp,
  onInstallApp,
  onClose,
  onPinStateChanged,
  onLockNow,
  onLogout,
}: ContaDrawerProps) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [senhaMsg, setSenhaMsg] = useState('');
  const [senhaErro, setSenhaErro] = useState('');
  const [novoPin, setNovoPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');

  const handleBackdropClick = useDrawerClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    setSenhaAtual('');
    setNovaSenha('');
    setSenhaMsg('');
    setSenhaErro('');
    setNovoPin('');
    setPinMsg('');
  }, [open]);

  if (!open) return null;

  const handleAtivarPin = async () => {
    const clean = novoPin.replace(/\D/g, '');
    if (clean.length !== 4) {
      setPinMsg('Digite exatamente 4 números para o PIN.');
      return;
    }
    try {
      const res = await setPinOnServer(clean);
      onPinStateChanged(res.hasPin);
      setNovoPin('');
      setPinMsg('PIN salvo com segurança.');
      setTimeout(() => setPinMsg(''), 2500);
    } catch (err) {
      setPinMsg(err instanceof Error ? err.message : 'Erro ao salvar PIN.');
    }
  };

  const handleRemoverPin = async () => {
    try {
      const res = await removePinOnServer();
      onPinStateChanged(res.hasPin);
      setPinMsg('Bloqueio por PIN desativado.');
      setTimeout(() => setPinMsg(''), 2500);
    } catch (err) {
      setPinMsg(err instanceof Error ? err.message : 'Erro ao remover PIN.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-conta"
      onClick={handleBackdropClick}
    >
      <div
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-md flex-col overflow-hidden border-l shadow-xl"
        style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div>
            <h2 id="titulo-conta" className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Minha Conta
            </h2>
            <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
              Segurança, bloqueio por PIN e troca de senha.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar minha conta"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border hover:bg-white"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* Sessão ativa */}
          <section className="rounded-xl border p-4" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <ShieldCheck className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                  {displayName ? `${displayName} (@${username})` : username}
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--p-muted)' }}>
                  Perfil: <strong>{ROLE_METADATA[role ?? 'user']?.label ?? 'Operador'}</strong> •{' '}
                  {storageMode === 'postgres' ? 'PostgreSQL Discloud' : 'Servidor conectado'}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                disabled={loggingOut}
                aria-busy={loggingOut}
                className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#fca5a5] hover:bg-[#fee2e2] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {loggingOut ? 'Saindo...' : 'Sair'}
              </button>
            </div>
          </section>

          {/* PIN */}
          <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {hasPin ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                Bloqueio Rápido por PIN (4 dígitos)
              </h3>
              <span className="text-xs font-medium" style={{ color: hasPin ? 'var(--p-success-ink)' : 'var(--p-muted)' }}>
                {hasPin ? 'Ativado' : 'Desativado'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={novoPin}
                onChange={(e) => setNovoPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4 dígitos"
                aria-label="Novo PIN de 4 dígitos"
                className="tabular-nums min-h-11 w-28 rounded-lg border bg-white px-3 py-2 text-center text-base tracking-widest sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
              <button
                type="button"
                onClick={handleAtivarPin}
                className="min-h-11 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                {hasPin ? 'Trocar PIN' : 'Ativar PIN'}
              </button>
              {hasPin && (
                <>
                  {onLockNow && (
                    <button
                      type="button"
                      onClick={onLockNow}
                      className="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                    >
                      Travar Tela
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRemoverPin}
                    className="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-[#fee2e2]"
                    style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                  >
                    Desativar
                  </button>
                </>
              )}
            </div>
            {pinMsg && <p className="text-xs font-medium" style={{ color: 'var(--p-ink)' }}>{pinMsg}</p>}
          </section>

          {/* Trocar Senha */}
          <section className="space-y-3 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Alterar Senha de Acesso
            </h3>
            <div className="space-y-2.5">
              <input
                type="password"
                maxLength={128}
                value={senhaAtual}
                onChange={(e) => {
                  setSenhaErro('');
                  setSenhaAtual(e.target.value);
                }}
                placeholder="Senha atual"
                aria-label="Senha atual"
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
              <input
                type="password"
                maxLength={128}
                value={novaSenha}
                onChange={(e) => {
                  setSenhaErro('');
                  setNovaSenha(e.target.value);
                }}
                placeholder="Nova senha (mín. 6 caracteres)"
                aria-label="Nova senha"
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            {senhaErro && (
              <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
                {senhaErro}
              </p>
            )}
            {senhaMsg && (
              <p className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                {senhaMsg}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  setSenhaErro('');
                  setSenhaMsg('');
                  if (!senhaAtual || novaSenha.length < 6) {
                    setSenhaErro('Informe a senha atual e nova senha (mín. 6 caracteres).');
                    return;
                  }
                  try {
                    await changeAccountPassword({ currentPassword: senhaAtual, newPassword: novaSenha });
                    setSenhaAtual('');
                    setNovaSenha('');
                    setSenhaMsg('Senha alterada com sucesso.');
                  } catch (err) {
                    setSenhaErro(err instanceof Error ? err.message : 'Erro ao alterar senha.');
                  }
                }}
                className="min-h-10 rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                Trocar Senha
              </button>
            </div>
          </section>

          {/* Recibos automáticos no WhatsApp */}
          {onToggleAutoOpenWhatsApp && (
            <section className="space-y-2.5 rounded-xl border p-4" style={{ borderColor: 'var(--p-border)' }}>
              <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                <MessageCircle className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                Recibos no WhatsApp (Neste aparelho)
              </h3>
              <label
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
              >
                <input
                  type="checkbox"
                  checked={autoOpenWhatsApp}
                  onChange={(e) => onToggleAutoOpenWhatsApp(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#06525c]"
                />
                <span className="block">
                  <span className="block text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    Abrir WhatsApp automaticamente ao registrar pagamento
                  </span>
                  <span className="block text-[11px]" style={{ color: 'var(--p-muted)' }}>
                    Quando ativado, já abre a conversa do cliente com o texto do recibo pronto assim que você receber ou quitar.
                  </span>
                </span>
              </label>
            </section>
          )}

          {/* Atalho no celular (Tela Inicial) */}
          <section className="space-y-2.5 rounded-xl border p-4" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
            <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              <Smartphone className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
              Usar na Tela Inicial do Celular
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--p-muted)' }}>
              Deixe o CaixaFácil com ícone na tela inicial como um aplicativo:
            </p>
            <ul className="space-y-1 text-xs" style={{ color: 'var(--p-ink)' }}>
              <li>• <strong>Android (Chrome):</strong> toque nos 3 pontinhos ⋮ e escolha <strong>Adicionar à tela inicial</strong> / <strong>Instalar app</strong>.</li>
              <li>• <strong>iPhone (Safari):</strong> toque em <strong>Compartilhar</strong> e escolha <strong>Adicionar à Tela de Início</strong>.</li>
            </ul>
            {canInstallApp && onInstallApp && (
              <button
                type="button"
                onClick={() => void onInstallApp()}
                className="ui-transition mt-1 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                <Smartphone className="h-4 w-4" />
                Adicionar à Tela Inicial Agora
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
