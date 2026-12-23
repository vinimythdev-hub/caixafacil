import { useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Paperclip, Trash2, Upload, X } from 'lucide-react';
import {
  buildLoanDocumentFileUrl,
  deleteLoanDocument,
  listLoanDocuments,
  uploadLoanDocument,
  type StorageMode,
} from '../../domain/api';
import { formatDateBR } from '../../domain/format';
import type { LoanDocumentRecord, LoanDocumentType } from '../../domain/types';

interface LoanDocumentsSectionProps {
  ledgerId: string | null;
  emprestimoId: string;
  clienteId: string;
  storageMode: StorageMode;
  canUpload: boolean;
  canDelete: boolean;
}

const DOC_TYPE_LABELS: Record<LoanDocumentType, string> = {
  termo_assinado: 'Termo Assinado',
  documento_pessoal: 'RG / CNH / CPF',
  comprovante_entrega: 'Comprovante',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function compressImageIfNeeded(file: File): Promise<{ base64: string; filename: string }> {
  const isImage = file.type.startsWith('image/');
  if (!isImage || (file.size <= 1.5 * 1024 * 1024 && file.type === 'image/jpeg')) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return { base64: btoa(binary), filename: file.name };
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponível');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    const base64 = dataUrl.split(',')[1] ?? '';
    const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return { base64, filename: cleanName };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function LoanDocumentsSection({
  ledgerId,
  emprestimoId,
  clienteId,
  storageMode,
  canUpload,
  canDelete,
}: LoanDocumentsSectionProps) {
  const [docs, setDocs] = useState<LoanDocumentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<LoanDocumentType>('termo_assinado');
  const [erro, setErro] = useState('');
  const [previewDoc, setPreviewDoc] = useState<LoanDocumentRecord | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLocalOnly = storageMode === 'browser-local';

  useEffect(() => {
    if (isLocalOnly || !emprestimoId) {
      setDocs([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErro('');
    listLoanDocuments(ledgerId, emprestimoId)
      .then((res) => {
        if (!cancelled) setDocs(res.documents ?? []);
      })
      .catch((err) => {
        if (!cancelled) setErro(err instanceof Error ? err.message : 'Erro ao listar documentos.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ledgerId, emprestimoId, isLocalOnly]);

  if (isLocalOnly) {
    return (
      <section
        className="space-y-1.5 rounded-xl border p-4"
        style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
      >
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            Documentos Anexados
          </h3>
        </div>
        <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
          O envio e guarda de documentos assinados ficam disponíveis quando conectado ao servidor.
        </p>
      </section>
    );
  }

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErro('');
    setUploading(true);
    try {
      const { base64, filename } = await compressImageIfNeeded(file);
      if (!base64) throw new Error('Não foi possível ler o arquivo selecionado.');
      const res = await uploadLoanDocument({
        ledgerId,
        emprestimoId,
        clienteId,
        docType,
        filename,
        contentBase64: base64,
      });
      setDocs((prev) => [res.document, ...prev]);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível enviar o documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId: string) => {
    setErro('');
    try {
      await deleteLoanDocument(ledgerId, docId);
      setDocs((prev) => prev.filter((d) => d.id !== docId));
      if (previewDoc?.id === docId) setPreviewDoc(null);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao excluir documento.');
    }
  };

  return (
    <section
      aria-label="Documentos anexados ao contrato"
      className="space-y-3 rounded-xl border p-4"
      style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border-strong)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
            Documentos Anexados ({docs.length})
          </h3>
        </div>
        <span className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
          PDF, JPG, PNG ou WEBP (até 5 MB)
        </span>
      </div>

      {canUpload && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            aria-label="Tipo de documento a anexar"
            value={docType}
            onChange={(e) => setDocType(e.target.value as LoanDocumentType)}
            className="min-h-10 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-medium"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <option value="termo_assinado">Termo Assinado</option>
            <option value="documento_pessoal">RG / CNH / CPF</option>
            <option value="comprovante_entrega">Comprovante</option>
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => void handleFileSelected(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="ui-transition inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-60"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <Upload className="h-3.5 w-3.5" style={{ color: 'var(--p-action)' }} />
            <span>{uploading ? 'Enviando...' : 'Anexar PDF ou Foto'}</span>
          </button>
        </div>
      )}

      {erro && (
        <p
          role="alert"
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'var(--p-danger-bg)',
            borderColor: 'var(--p-danger-border)',
            color: 'var(--p-danger-ink)',
          }}
        >
          {erro}
        </p>
      )}

      {loading ? (
        <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
          Carregando anexos...
        </p>
      ) : docs.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
          Nenhum documento anexado neste contrato ainda.
        </p>
      ) : (
        <ul className="space-y-2">
          {docs.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--p-action)' }} />
                  <span className="truncate text-xs font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                    {doc.filename}
                  </span>
                  <span
                    className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                    style={{ backgroundColor: '#ffffff', borderColor: 'var(--p-border)', color: 'var(--p-ink)' }}
                  >
                    {DOC_TYPE_LABELS[doc.docType] ?? doc.docType}
                  </span>
                </div>
                <div className="tabular-nums mt-0.5 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                  {formatFileSize(doc.byteSize)} • {formatDateBR(doc.createdAt.slice(0, 10))} • SHA-256:{' '}
                  <span className="font-mono">{doc.sha256.slice(0, 12)}…</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  title="Visualizar anexo"
                  aria-label={`Visualizar ${doc.filename}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-white hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <Eye className="h-4 w-4" />
                </button>
                <a
                  href={buildLoanDocumentFileUrl(doc.id, ledgerId, true)}
                  download={doc.filename}
                  title="Baixar anexo"
                  aria-label={`Baixar ${doc.filename}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-white hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  <Download className="h-4 w-4" />
                </a>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(doc.id)}
                    title="Excluir anexo"
                    aria-label={`Excluir ${doc.filename}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-white hover:bg-[#fee2e2]"
                    style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3"
          role="dialog"
          aria-modal="true"
          aria-label={`Visualização de ${previewDoc.filename}`}
        >
          <div
            className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-white shadow-xl"
            style={{ borderColor: 'var(--p-border-strong)' }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}
            >
              <span className="truncate text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                {previewDoc.filename}
              </span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Fechar visualização"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-white"
                style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#f7f9f8] p-3 text-center">
              {previewDoc.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewDoc.filename}
                  src={buildLoanDocumentFileUrl(previewDoc.id, ledgerId, false)}
                  className="h-[72dvh] w-full rounded-lg border bg-white"
                  style={{ borderColor: 'var(--p-border)' }}
                />
              ) : (
                <img
                  src={buildLoanDocumentFileUrl(previewDoc.id, ledgerId, false)}
                  alt={previewDoc.filename}
                  className="mx-auto max-h-[72dvh] rounded-lg border bg-white object-contain"
                  style={{ borderColor: 'var(--p-border)' }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
