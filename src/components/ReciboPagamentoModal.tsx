import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, formatBRL } from '../domain/format';
import {
  buildReceiptText,
  copyReceiptImageToClipboard,
  renderReceiptCardPng,
  shareOrDownloadReceiptImage,
  type ReceiptData,
} from '../domain/receipt';
import { useDrawerClose } from '../hooks/useDrawerClose';

interface ReciboPagamentoModalProps {
  open: boolean;
  receipt: ReceiptData | null;
  templateRecibo: string;
  autoOpenWhatsApp: boolean;
  canUndo?: boolean;
  onToggleAutoOpenWhatsApp: (next: boolean) => void;
  onUndo?: () => void;
  onClose: () => void;
}

export function ReciboPagamentoModal({
  open,
  receipt,
  templateRecibo,
  autoOpenWhatsApp,
  canUndo = false,
  onToggleAutoOpenWhatsApp,
  onUndo,
  onClose,
}: ReciboPagamentoModalProps) {
  const [pngData, setPngData] = useState<{ blob: Blob; file: File; dataUrl: string } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [statusFeedback, setStatusFeedback] = useState('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const handleBackdropClick = useDrawerClose(open, onClose);

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
  }, []);

  const canCopyImage = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return typeof navigator.clipboard?.write === 'function' && typeof ClipboardItem !== 'undefined';
  }, []);

  useEffect(() => {
    if (!open || !receipt) return;
    let active = true;
    setPngData(null);
    setRenderError('');
    setStatusFeedback('');
    setCopiedText(false);
    setCopiedImage(false);
    setCopiedLink(false);
    setRendering(true);

    renderReceiptCardPng(receipt)
      .then((res) => {
        if (!active) return;
        setPngData(res);
      })
      .catch((err) => {
        if (!active) return;
        setRenderError(err instanceof Error ? err.message : 'Erro ao gerar comprovante em imagem.');
      })
      .finally(() => {
        if (active) setRendering(false);
      });

    return () => {
      active = false;
    };
  }, [open, receipt]);

  if (!open || !receipt) return null;

  const receiptText = buildReceiptText(receipt, templateRecibo);
  const waUrl = buildWhatsAppUrl(receipt.clienteTelefone, receiptText);

  const handleShareOrDownload = async () => {
    if (!pngData) return;
    setStatusFeedback('');
    const outcome = await shareOrDownloadReceiptImage(pngData.file, receiptText, pngData.dataUrl);
    if (outcome === 'downloaded') {
      setStatusFeedback('Comprovante PNG baixado.');
    } else if (outcome === 'shared') {
      setStatusFeedback('Comprovante enviado para compartilhamento.');
    }
  };

  const handleCopyImage = async () => {
    if (!pngData) return;
    const ok = await copyReceiptImageToClipboard(pngData.blob);
    if (ok) {
      setCopiedImage(true);
      setStatusFeedback('Imagem copiada! Cole com Ctrl+V no WhatsApp Web.');
      setTimeout(() => setCopiedImage(false), 2500);
    } else {
      setStatusFeedback('Use o botão Baixar Imagem para salvar o PNG.');
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopiedText(true);
      setStatusFeedback('Texto do recibo copiado.');
      setTimeout(() => setCopiedText(false), 2200);
    } catch {
      // ignora em navegador sem permissão
    }
  };

  const handleCopyLink = async () => {
    if (!receipt.receiptUrl) return;
    try {
      await navigator.clipboard.writeText(receipt.receiptUrl);
      setCopiedLink(true);
      setStatusFeedback('Link do comprovante copiado.');
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // ignora
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-recibo"
      onClick={handleBackdropClick}
    >
      <div
        className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border bg-white shadow-xl sm:rounded-2xl"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          <div>
            <h2 id="titulo-modal-recibo" className="text-base font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              Recibo Pronto — {receipt.clienteNome}
            </h2>
            <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
              Valor recebido: <strong>{formatBRL(receipt.valorPagoCents, false)}</strong> • {receipt.formaPagamento}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de recibo"
            className="ui-transition inline-flex h-11 w-11 items-center justify-center rounded-lg border bg-white hover:bg-[#ebf0ee]"
            style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!waUrl && (
            <div
              className="flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--p-warn-bg)',
                borderColor: 'var(--p-warn-border)',
                color: 'var(--p-warn-ink)',
              }}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Este cliente está sem telefone cadastrado. Você pode baixar/compartilhar a imagem ou cadastrar o WhatsApp em Detalhes.
              </span>
            </div>
          )}

          {/* Prévia visual do comprovante PNG */}
          <div
            className="rounded-xl border p-3 text-center"
            style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
          >
            {rendering ? (
              <div className="flex h-48 flex-col items-center justify-center gap-2 text-xs" style={{ color: 'var(--p-muted)' }}>
                <ImageIcon className="h-6 w-6 animate-pulse" />
                <span>Gerando comprovante em imagem...</span>
              </div>
            ) : renderError ? (
              <p className="py-6 text-xs" style={{ color: 'var(--p-danger-ink)' }}>
                {renderError}
              </p>
            ) : pngData ? (
              <img
                src={pngData.dataUrl}
                alt={`Comprovante de pagamento de ${receipt.clienteNome}`}
                className="mx-auto max-h-60 rounded-lg border object-contain shadow-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            ) : null}
          </div>

          {/* Prévia do texto do WhatsApp */}
          <div className="rounded-xl border p-3" style={{ borderColor: 'var(--p-border)' }}>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--p-muted)' }}>
              Mensagem pronta para WhatsApp
            </span>
            <p className="whitespace-pre-line text-xs leading-relaxed" style={{ color: 'var(--p-ink-strong)' }}>
              {receiptText}
            </p>
          </div>

          {receipt.receiptUrl && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                  <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
                  Link oficial do comprovante
                </span>
                <p className="truncate text-[11px]" style={{ color: 'var(--p-muted)' }}>
                  {receipt.receiptUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="ui-transition inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
              </button>
            </div>
          )}

          {/* Ações principais */}
          <div className="space-y-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="ui-transition inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold active:scale-[0.99]"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                <MessageCircle className="h-4 w-4" />
                Enviar Recibo no WhatsApp
              </a>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!pngData}
                onClick={() => void handleShareOrDownload()}
                className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-50"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                {canShareFiles ? <Share2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                <span>{canShareFiles ? 'Compartilhar Imagem' : 'Baixar Imagem (PNG)'}</span>
              </button>

              {canCopyImage ? (
                <button
                  type="button"
                  disabled={!pngData}
                  onClick={() => void handleCopyImage()}
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-50"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  {copiedImage ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copiedImage ? 'Imagem Copiada!' : 'Copiar Imagem'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="ui-transition inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  {copiedText ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copiedText ? 'Texto Copiado!' : 'Copiar Texto'}</span>
                </button>
              )}
            </div>

            {canCopyImage && (
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="ui-transition inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink)' }}
              >
                {copiedText ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedText ? 'Texto Copiado!' : 'Copiar Apenas Texto'}</span>
              </button>
            )}

            {statusFeedback && (
              <p role="status" className="text-center text-xs font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                {statusFeedback}
              </p>
            )}
          </div>

          {/* Preferência neste aparelho */}
          <label
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5"
            style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
          >
            <input
              type="checkbox"
              checked={autoOpenWhatsApp}
              onChange={(e) => onToggleAutoOpenWhatsApp(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#06525c]"
            />
            <span className="text-xs" style={{ color: 'var(--p-ink-strong)' }}>
              <strong>Abrir WhatsApp automaticamente</strong> neste aparelho após receber pagamento
            </span>
          </label>
        </div>

        <div
          className="flex items-center justify-between gap-2 border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
        >
          {canUndo && onUndo ? (
            <button
              type="button"
              onClick={() => {
                onUndo();
                onClose();
              }}
              className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#fee2e2]"
              style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Desfazer Pagamento</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="ui-transition min-h-10 rounded-lg border bg-white px-4 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
