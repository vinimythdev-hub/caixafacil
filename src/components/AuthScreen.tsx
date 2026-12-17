import { useState } from 'react';
import {
  AlertCircle,
  CalendarCheck2,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { loginAccount, setupInitialAccount, type LedgerItem, type StorageMode, type UserPermissions, type UserRole } from '../domain/api';
import type { CaixaFacilData } from '../domain/types';
import { BrandLogo } from './BrandLogo';

export interface AuthSuccessPayload {
  username: string;
  storageMode: StorageMode;
  hasPin: boolean;
  role: UserRole;
  permissions: UserPermissions;
  displayName: string | null;
  ledgers: LedgerItem[];
  defaultLedgerId: string | null;
}

interface AuthScreenProps {
  needsSetup: boolean;
  storageMode: StorageMode;
  localDraftCount: number;
  localDraftData?: CaixaFacilData;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
}

export function AuthScreen({
  needsSetup,
  localDraftCount,
  localDraftData,
  onAuthenticated,
}: AuthScreenProps) {
  const [setupCode, setSetupCode] = useState('');
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [importLocal, setImportLocal] = useState(localDraftCount > 0);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  const handleCapsCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setErro('Informe seu nome de usuário.');
      return;
    }

    if (needsSetup) {
      if (!setupCode.trim()) {
        setErro('Informe o código de primeiro acesso exibido nos Logs do servidor.');
        return;
      }
      if (password.length < 6) {
        setErro('A senha precisa ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErro('As duas senhas não conferem.');
        return;
      }
    } else if (!password) {
      setErro('Digite sua senha para entrar.');
      return;
    }

    setLoading(true);
    try {
      if (needsSetup) {
        const res = await setupInitialAccount({
          setupCode: setupCode.trim().toUpperCase(),
          username: cleanUser,
          password,
          initialData: importLocal && localDraftData ? localDraftData : undefined,
        });
        onAuthenticated({
          username: res.username,
          storageMode: res.storageMode,
          hasPin: res.hasPin,
          role: res.role,
          permissions: res.permissions,
          displayName: res.displayName ?? null,
          ledgers: res.ledgers ?? [],
          defaultLedgerId: res.defaultLedgerId ?? null,
        });
      } else {
        const res = await loginAccount({ username: cleanUser, password });
        onAuthenticated({
          username: res.username,
          storageMode: res.storageMode,
          hasPin: res.hasPin,
          role: res.role,
          permissions: res.permissions,
          displayName: res.displayName ?? null,
          ledgers: res.ledgers ?? [],
          defaultLedgerId: res.defaultLedgerId ?? null,
        });
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="flex min-h-[100dvh] items-start justify-center px-4 py-6 sm:items-center sm:py-10"
      style={{ backgroundColor: 'var(--p-bg)', color: 'var(--p-ink-strong)' }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border bg-white lg:grid lg:max-w-4xl lg:grid-cols-12"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        {/* Painel institucional da marca (Desktop) */}
        <aside
          aria-label="Apresentação do CaixaFácil"
          className="hidden flex-col justify-between p-8 lg:col-span-5 lg:flex xl:p-9"
          style={{ backgroundColor: '#04383f', color: '#f7f9f8' }}
        >
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <BrandLogo variant="inverted" size="lg" />
              <div>
                <span className="block text-xl font-bold tracking-tight text-[#f7f9f8]">CaixaFácil</span>
                <span className="block text-xs text-[#ebf0ee]/80">Caderneta Digital de Empréstimos</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-2xl font-bold leading-snug tracking-tight text-[#f7f9f8]">
                Sua agenda de cobranças organizada com precisão.
              </h2>
              <p className="text-sm leading-relaxed text-[#ebf0ee]/85">
                Acompanhe quem vence hoje, registre juros recebidos e mantenha seu caixa protegido no computador e no celular.
              </p>
            </div>

            <ul className="space-y-3 text-sm text-[#ebf0ee]">
              <li className="flex items-start gap-2.5">
                <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#86efac]" aria-hidden="true" />
                <span>Vencimentos do dia 01 ao 31 com baixa em 1 clique</span>
              </li>
              <li className="flex items-start gap-2.5">
                <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#86efac]" aria-hidden="true" />
                <span>Cobrança e recibo prontos direto no WhatsApp</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Printer className="mt-0.5 h-4 w-4 shrink-0 text-[#86efac]" aria-hidden="true" />
                <span>Impressão limpa em folha A4 para uso em campo</span>
              </li>
            </ul>
          </div>

          {/* Miniatura fiel ilustrativa da agenda */}
          <div
            className="mt-8 rounded-xl border p-3.5"
            style={{ backgroundColor: 'rgba(6, 82, 92, 0.55)', borderColor: 'rgba(247, 249, 248, 0.16)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="tabular-nums inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#f7f9f8] text-xs font-bold text-[#04383f]">
                  05
                </span>
                <div>
                  <span className="block text-xs font-semibold text-[#f7f9f8]">Agenda mensal clara</span>
                  <span className="block text-[11px] text-[#ebf0ee]/75">Capital e juros separados</span>
                </div>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: '#dcfce7', color: '#14532d' }}
              >
                Em dia
              </span>
            </div>
            <span className="mt-2 block text-[11px] text-[#ebf0ee]/65">
              Ilustração do painel operacional
            </span>
          </div>
        </aside>

        {/* Formulário de Acesso */}
        <section className="p-6 sm:p-8 lg:col-span-7 lg:p-9">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <BrandLogo variant="mark" size="lg" />
            <div>
              <span className="block text-lg font-bold tracking-tight" style={{ color: 'var(--p-ink-strong)' }}>
                CaixaFácil
              </span>
              <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                Controle de Empréstimos e Juros
              </span>
            </div>
          </div>

          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
              {needsSetup ? 'Configurar Primeiro Acesso' : 'Entrar no sistema'}
            </h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--p-muted)' }}>
              {needsSetup
                ? 'Crie a conta principal de administrador para proteger seus dados.'
                : 'Informe seu usuário e senha para acessar a agenda do mês.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {needsSetup && (
              <div>
                <label
                  htmlFor="auth-setup-code"
                  className="mb-1.5 block text-sm font-medium"
                  style={{ color: 'var(--p-ink-strong)' }}
                >
                  Código de Primeiro Acesso
                </label>
                <input
                  id="auth-setup-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={setupCode}
                  onChange={(e) => {
                    setErro('');
                    setSetupCode(e.target.value.toUpperCase());
                  }}
                  placeholder="Ex: A1B2C3D4"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3.5 py-2.5 text-base font-semibold uppercase tracking-wider"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
                <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
                  O código aparece nos logs do servidor na primeira inicialização (ou use o token configurado).
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-username"
                className="mb-1.5 block text-sm font-medium"
                style={{ color: 'var(--p-ink-strong)' }}
              >
                Usuário
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                value={username}
                onChange={(e) => {
                  setErro('');
                  setUsername(e.target.value);
                }}
                placeholder="Seu usuário (ex: admin ou operador)"
                className="min-h-11 w-full rounded-lg border bg-white px-3.5 py-2.5 text-base"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium"
                  style={{ color: 'var(--p-ink-strong)' }}
                >
                  Senha
                </label>
                {capsLockOn && (
                  <span className="text-xs font-medium" style={{ color: 'var(--p-warn-ink)' }}>
                    Caps Lock ativado
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  maxLength={128}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  enterKeyHint={needsSetup ? 'next' : 'go'}
                  value={password}
                  onKeyDown={handleCapsCheck}
                  onKeyUp={handleCapsCheck}
                  onChange={(e) => {
                    setErro('');
                    setPassword(e.target.value);
                  }}
                  placeholder={needsSetup ? 'Mínimo de 6 caracteres' : 'Digite sua senha'}
                  className="min-h-11 w-full rounded-lg border bg-white py-2.5 pr-12 pl-3.5 text-base"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="ui-transition absolute top-1/2 right-0.5 flex h-10 w-11 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
                  style={{ color: 'var(--p-muted)' }}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="auth-confirm"
                  className="mb-1.5 block text-sm font-medium"
                  style={{ color: 'var(--p-ink-strong)' }}
                >
                  Confirmar Senha
                </label>
                <div className="relative">
                  <input
                    id="auth-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    maxLength={128}
                    autoComplete="new-password"
                    enterKeyHint="go"
                    value={confirmPassword}
                    onKeyDown={handleCapsCheck}
                    onKeyUp={handleCapsCheck}
                    onChange={(e) => {
                      setErro('');
                      setConfirmPassword(e.target.value);
                    }}
                    placeholder="Repita a senha"
                    className="min-h-11 w-full rounded-lg border bg-white py-2.5 pr-12 pl-3.5 text-base"
                    style={{ borderColor: 'var(--p-border-strong)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                    className="ui-transition absolute top-1/2 right-0.5 flex h-10 w-11 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
                    style={{ color: 'var(--p-muted)' }}
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}

            {needsSetup && localDraftCount > 0 && (
              <label
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs"
                style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
              >
                <input
                  type="checkbox"
                  checked={importLocal}
                  onChange={(e) => setImportLocal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#06525c]"
                />
                <span style={{ color: 'var(--p-ink-strong)' }}>
                  Encontramos <strong className="tabular-nums">{localDraftCount}</strong> empréstimo(s) salvos neste navegador. Enviar para sua conta agora.
                </span>
              </label>
            )}

            {erro && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--p-danger-bg)',
                  borderColor: 'var(--p-danger-border)',
                  color: 'var(--p-danger-ink)',
                }}
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{erro}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="ui-transition inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              {needsSetup ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
              <span>
                {loading
                  ? needsSetup
                    ? 'Criando acesso...'
                    : 'Entrando...'
                  : needsSetup
                    ? 'Criar Acesso e Entrar'
                    : 'Entrar no Sistema'}
              </span>
            </button>

            {!needsSetup && (
              <p className="text-center text-xs" style={{ color: 'var(--p-muted)' }}>
                Esqueceu sua senha? O administrador pode redefinir em <strong>Usuários e Acessos</strong>.
              </p>
            )}
          </form>

          <div
            className="mt-6 flex items-center justify-center gap-2 border-t pt-4 text-xs"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Acesso protegido • Dados salvos com segurança</span>
          </div>
        </section>
      </div>
    </main>
  );
}
