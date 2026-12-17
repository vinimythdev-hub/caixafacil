import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Link2, MessageCircle, QrCode, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  ensureClientPortal,
  getClientPortalStatus,
  revokeClientPortal,
  type ClientPortalRecord,
  type StorageMode,
} from '../domain/api';
import { buildWhatsAppUrl } from '../domain/format';
import { generateReceiptCode } from '../domain/receipt';

interface ClientPortalShareCardProps {
  clienteId: string;
  clienteNome: string;
  clienteTelefone?: string;
  ledgerId?: string | null;
  storageMode: StorageMode;
  pixEnabled?: boolean;
  defaultRequireLast4?: boolean;
  canManagePortal?: boolean;
}

export function buildPortalPublicUrl(token: string, origin?: string): string {
  const base =
    origin ?? (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return `${base}/c/${token}`;
}

export function ClientPortalShareCard({
  clienteId,
  clienteNome,
  clienteTelefone,
  ledgerId,
  storageMode,
  pixEnabled = false,
  defaultRequireLast4 = true,
  canManagePortal = true,
}: ClientPortalShareCardProps) {
  const [portal, setPortal] = useState<ClientPortalRecord | null>(null);
  const [requireLast4, setRequireLast4] = useState(defaultRequireLast4);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'create' | 'rotate' | 'revoke' | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [erro, setErro] = useState('');

  const isLocalOnly = storageMode === 'browser-local';
  const hasPhone = (clienteTelefone ?? '').replace(/\D/g, '').length >= 4;

  useEffect(() => {
    setPortal(null);
    setErro('');
    setStatusMsg('');
    setRequireLast4(defaultRequireLast4);
    if (isLocalOnly || !clienteId) return;

    let cancelled = false;
    setLoading(true);
    getClientPortalStatus(ledgerId, clienteId)
      .then((res) => {
        if (cancelled) return;
        setPortal(res.portal ?? null);
        if (res.portal) {
          setRequireLast4(res.portal.requirePhoneLast4);
        }
      })
      .catch(() => {
        // Silencioso para não atrapalhar abertura da ficha
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clienteId, ledgerId, isLocalOnly, defaultRequireLast4]);

  if (!canManagePortal) return null;

  if (isLocalOnly) {
    return (
      <section
        className="space-y-2 rounded-xl border p-4"
        style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
      >
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            Portal do Cliente e Pix
          </h3>
        </div>
        <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
          O link público do Portal do Cliente fica disponível quando o sistema está conectado ao servidor.
        </p>
      </section>
    );
  }

  const showTempStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 2600);
  };

  const ensureActiveToken = async (opts?: { rotate?: boolean; nextRequireLast4?: boolean }) => {
    const reqLast4 = opts?.nextRequireLast4 ?? requireLast4;
    const token = generateReceiptCode();
    const res = await ensureClientPortal({
      ledgerId,
      clienteId,
      token,
      requirePhoneLast4: reqLast4,
      rotate: Boolean(opts?.rotate),
    });
    setPortal(res.portal);
    setRequireLast4(res.portal.requirePhoneLast4);
    return res.portal;
  };

  const handleSendWhatsApp = () => {
    setErro('');
    const telefone = clienteTelefone ?? '';
    const activeToken = portal?.status === 'active' ? portal.token : generateReceiptCode();
    const useLast4 = (portal?.status === 'active' ? portal.requirePhoneLast4 : requireLast4) && hasPhone;
    const publicUrl = buildPortalPublicUrl(activeToken);

    const texto = [
      `Olá, ${clienteNome}! Tudo bem?`,
      pixEnabled
        ? 'Aqui está o seu portal do CaixaFácil para acompanhar seus débitos, comprovantes e pagar via Pix:'
        : 'Aqui está o seu portal do CaixaFácil para acompanhar seus débitos e comprovantes:',
      publicUrl,
      ...(useLast4 ? ['Para sua segurança, informe os 4 últimos dígitos deste WhatsApp ao abrir.'] : []),
    ].join('\n');

    const waUrl = buildWhatsAppUrl(telefone, texto);
    if (!waUrl) {
      setErro('Cadastre o telefone/WhatsApp do cliente antes de enviar pelo WhatsApp.');
      return;
    }

    // Abre sincronamente no gesto do usuário para não acionar bloqueador de pop-ups
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    if (!portal || portal.status !== 'active') {
      setBusyAction('create');
      void ensureClientPortal({
        ledgerId,
        clienteId,
        token: activeToken,
        requirePhoneLast4: requireLast4,
      })
        .then((res) => {
          setPortal(res.portal);
          setRequireLast4(res.portal.requirePhoneLast4);
        })
        .catch((err) => {
          setErro(err instanceof Error ? err.message : 'Erro ao salvar link do portal.');
        })
        .finally(() => setBusyAction(null));
    }
  };

  const handleCopyLink = async () => {
    setErro('');
    try {
      setBusyAction('create');
      const active = portal?.status === 'active' ? portal : await ensureActiveToken();
      const url = buildPortalPublicUrl(active.token);
      await navigator.clipboard.writeText(url);
      showTempStatus('Link copiado!');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível copiar o link.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPreview = async () => {
    setErro('');
    if (portal?.status === 'active') {
      window.open(buildPortalPublicUrl(portal.token), '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      setBusyAction('create');
      const active = await ensureActiveToken();
      window.open(buildPortalPublicUrl(active.token), '_blank', 'noopener,noreferrer');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao gerar link do portal.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleLast4 = async (checked: boolean) => {
    setRequireLast4(checked);
    setErro('');
    if (portal?.status === 'active') {
      try {
        setBusyAction('create');
        const res = await ensureClientPortal({
          ledgerId,
          clienteId,
          requirePhoneLast4: checked,
        });
        setPortal(res.portal);
        showTempStatus(checked ? 'Trava dos 4 dígitos ativada.' : 'Acesso direto ativado.');
      } catch (err) {
        setErro(err instanceof Error ? err.message : 'Erro ao atualizar proteção do link.');
      } finally {
        setBusyAction(null);
      }
    }
  };

  const handleRotateLink = async () => {
    setErro('');
    try {
      setBusyAction('rotate');
      await ensureActiveToken({ rotate: true });
      showTempStatus('Novo link gerado. O anterior foi desativado.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao trocar link do portal.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeLink = async () => {
    setErro('');
    try {
      setBusyAction('revoke');
      await revokeClientPortal({ ledgerId, clienteId });
      setPortal(null);
      showTempStatus('Link desativado.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao desativar link.');
    } finally {
      setBusyAction(null);
    }
  };

  const activeUrl = portal?.status === 'active' ? buildPortalPublicUrl(portal.token) : '';

  return (
    <section
      aria-label="Portal do Cliente e Pagamento Pix"
      className="space-y-3 rounded-xl border p-4"
      style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            <QrCode className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
            Portal do Cliente e Pix
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--p-muted)' }}>
            {pixEnabled
              ? 'O cliente acompanha os débitos, comprovantes e gera QR Code Pix com o valor exato.'
              : 'O cliente acompanha os débitos e comprovantes (configure a chave Pix nas Configurações para liberar pagamentos).'}
          </p>
        </div>
        {statusMsg && (
          <span className="text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>
            {statusMsg}
          </span>
        )}
      </div>

      {activeUrl && (
        <div
          className="rounded-lg border bg-white px-3 py-2 text-xs"
          style={{ borderColor: 'var(--p-border)' }}
        >
          <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
            Link ativo deste cliente:
          </span>
          <p className="mt-1 break-all font-mono text-[11px]" style={{ color: 'var(--p-muted)' }}>
            {activeUrl}
          </p>
        </div>
      )}

      {hasPhone && (
        <label className="flex cursor-pointer items-center gap-2.5 text-xs" style={{ color: 'var(--p-ink-strong)' }}>
          <input
            type="checkbox"
            checked={requireLast4}
            disabled={loading || busyAction !== null}
            onChange={(e) => void handleToggleLast4(e.target.checked)}
            className="h-4 w-4 rounded accent-[#06525c]"
          />
          <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
          <span>Pedir 4 últimos dígitos do WhatsApp ao abrir o portal</span>
        </label>
      )}

      {erro && (
        <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
          {erro}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSendWhatsApp}
          disabled={loading || busyAction !== null}
          className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-60"
          style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
        >
          <MessageCircle className="h-4 w-4" />
          Enviar Portal no WhatsApp
        </button>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          disabled={loading || busyAction !== null}
          className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-60"
          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
        >
          <Copy className="h-4 w-4" />
          Copiar Link
        </button>

        <button
          type="button"
          onClick={() => void handleOpenPreview()}
          disabled={loading || busyAction !== null}
          className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-60"
          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
        >
          <ExternalLink className="h-4 w-4" />
          Abrir
        </button>
      </div>

      {portal?.status === 'active' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: 'var(--p-border)' }}>
          <button
            type="button"
            onClick={() => void handleRotateLink()}
            disabled={busyAction !== null}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#ebf0ee]"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Trocar Link (Desativar Anterior)
          </button>
          <button
            type="button"
            onClick={() => void handleRevokeLink()}
            disabled={busyAction !== null}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#fee2e2]"
            style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Desativar Link
          </button>
        </div>
      )}
    </section>
  );
}
