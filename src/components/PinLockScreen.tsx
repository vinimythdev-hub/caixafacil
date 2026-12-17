import { useState } from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { verifyPinOnServer } from '../domain/api';
import { BrandLogo } from './BrandLogo';

interface PinLockScreenProps {
  onUnlock: () => Promise<void> | void;
  onSessionRevoked: () => void;
  onLogout: () => Promise<void> | void;
}

export function PinLockScreen({ onUnlock, onSessionRevoked, onLogout }: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) {
      setErro('Digite os 4 números do seu PIN.');
      return;
    }

    setLoading(true);
    setErro('');
    try {
      await verifyPinOnServer(pin);
      await onUnlock();
    } catch (err) {
      const status = (err as Error & { status?: number })?.status;
      setPin('');
      if (status === 401) {
        onSessionRevoked();
        return;
      }
      setErro(err instanceof Error ? err.message : 'PIN incorreto.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="flex min-h-[100dvh] items-start justify-center px-4 py-8 sm:items-center"
      style={{ backgroundColor: 'var(--p-bg)' }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border bg-white p-6 sm:p-7"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo variant="mark" size="lg" />
            <div>
              <h1 className="text-lg font-bold tracking-tight" style={{ color: 'var(--p-ink-strong)' }}>
                CaixaFácil Bloqueado
              </h1>
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                Digite seu PIN de 4 dígitos para continuar
              </p>
            </div>
          </div>
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-action)' }}
            aria-hidden="true"
          >
            <Lock className="h-4 w-4" />
          </div>
        </div>

        <div className="mt-6">
          <label htmlFor="unlock-pin" className="sr-only">
            PIN de 4 dígitos
          </label>
          <input
            id="unlock-pin"
            type="password"
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="one-time-code"
            autoFocus
            maxLength={4}
            value={pin}
            onChange={(e) => {
              setErro('');
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
            }}
            placeholder="••••"
            className="tabular-nums min-h-12 w-full rounded-xl border bg-[#f7f9f8] px-4 py-3 text-center text-2xl font-bold tracking-[0.5em]"
            style={{
              borderColor: erro ? 'var(--p-danger-border)' : 'var(--p-border-strong)',
              color: 'var(--p-ink-strong)',
            }}
          />
          {erro && (
            <p
              role="alert"
              className="mt-2.5 rounded-lg border px-3 py-2 text-center text-xs font-medium"
              style={{
                backgroundColor: 'var(--p-danger-bg)',
                borderColor: 'var(--p-danger-border)',
                color: 'var(--p-danger-ink)',
              }}
            >
              {erro}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="ui-transition mt-5 min-h-12 w-full rounded-xl px-4 py-2.5 text-sm font-semibold active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
        >
          {loading ? 'Verificando PIN...' : 'Desbloquear'}
        </button>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="ui-transition mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sair e entrar com usuário e senha</span>
        </button>

        <div
          className="mt-5 flex items-center justify-center gap-1.5 border-t pt-3.5 text-xs"
          style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sessão protegida por PIN</span>
        </div>
      </form>
    </main>
  );
}
