import { drawCaixaFacilLogoOnCanvas } from '../../shared/brandMark.mjs';
import { interpolarMensagemDividaFixa, interpolarMensagemWhatsApp } from './finance';
import { formatBRL, formatDateBR } from './format';
import type { FormaPagamento } from './types';

export type TipoRecibo =
  | 'juro_mensal'
  | 'divida_parcial'
  | 'divida_quitada'
  | 'emprestimo_quitado';

export interface ReceiptData {
  id: string;
  tipo: TipoRecibo;
  ledgerName?: string;
  emprestimoId?: string;
  competencia?: string;
  movimentoId?: string;
  receiptCode?: string;
  receiptUrl?: string;
  paymentRefKey?: string;
  clienteNome: string;
  clienteTelefone: string;
  valorPagoCents: number;
  saldoRestanteCents?: number;
  diaVencimento?: number;
  competenciaLabel?: string;
  dataPagamentoISO: string;
  formaPagamento: FormaPagamento;
}

export function generateReceiptCode(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildPaymentRefKey(params: {
  emprestimoId: string;
  competencia?: string;
  movimentoId?: string;
}): string {
  if (params.competencia) {
    return `emp:${params.emprestimoId}:pg:${params.competencia}`;
  }
  if (params.movimentoId) {
    return `emp:${params.emprestimoId}:mov:${params.movimentoId}`;
  }
  return `emp:${params.emprestimoId}:ref:${Date.now()}`;
}

export function buildReceiptPublicUrl(code: string): string {
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  return origin ? `${origin}/r/${code}` : `/r/${code}`;
}

export const AUTO_WHATSAPP_RECEIPT_KEY = 'caixafacil:auto-whatsapp-receipt:v1';

export function loadAutoOpenWhatsAppReceipt(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(AUTO_WHATSAPP_RECEIPT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoOpenWhatsAppReceipt(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUTO_WHATSAPP_RECEIPT_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignora ambientes sem localStorage
  }
}

export function buildReceiptText(receipt: ReceiptData, templateRecibo: string): string {
  const valorPagoFormatado = formatBRL(receipt.valorPagoCents, false);
  const dataBR = formatDateBR(receipt.dataPagamentoISO);
  const linkSuffix = receipt.receiptUrl ? `\nComprovante: ${receipt.receiptUrl}` : '';

  if (receipt.tipo === 'juro_mensal') {
    const base = interpolarMensagemWhatsApp(templateRecibo, {
      nome: receipt.clienteNome,
      dia: receipt.diaVencimento ?? 1,
      juroFormatado: valorPagoFormatado,
      competenciaLabel: receipt.competenciaLabel ?? '',
    });
    return `${base}\nData: ${dataBR} • Forma: ${receipt.formaPagamento}${linkSuffix}`;
  }

  if (receipt.tipo === 'divida_parcial') {
    const restanteFormatado = formatBRL(receipt.saldoRestanteCents ?? 0, false);
    const base = interpolarMensagemDividaFixa({
      nome: receipt.clienteNome,
      valorPagoFormatado,
      restanteFormatado,
      quitada: false,
    });
    return `${base}\nData: ${dataBR} • Forma: ${receipt.formaPagamento}${linkSuffix}`;
  }

  if (receipt.tipo === 'divida_quitada') {
    const base = interpolarMensagemDividaFixa({
      nome: receipt.clienteNome,
      valorPagoFormatado,
      restanteFormatado: 'R$ 0,00',
      quitada: true,
    });
    return `${base}\nData: ${dataBR} • Forma: ${receipt.formaPagamento}${linkSuffix}`;
  }

  return `Olá, ${receipt.clienteNome}! Confirmando a quitação integral do valor emprestado (${valorPagoFormatado}) em ${dataBR} via ${receipt.formaPagamento}. Muito obrigado!${linkSuffix}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function slugifyFilename(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'cliente';
}

function getReceiptTypeLabels(receipt: ReceiptData): { badge: string; modalidade: string; referencia: string } {
  switch (receipt.tipo) {
    case 'juro_mensal':
      return {
        badge: 'JURO MENSAL PAGO',
        modalidade: 'Pagamento de Juros',
        referencia: receipt.competenciaLabel || 'Competência mensal',
      };
    case 'divida_parcial':
      return {
        badge: 'PAGAMENTO RECEBIDO',
        modalidade: 'Dívida Sem Juros (Parcial)',
        referencia: `Falta pagar: ${formatBRL(receipt.saldoRestanteCents ?? 0, false)}`,
      };
    case 'divida_quitada':
      return {
        badge: 'DÍVIDA QUITADA',
        modalidade: 'Dívida Sem Juros',
        referencia: 'Saldo restante: R$ 0,00 (Quitado)',
      };
    case 'emprestimo_quitado':
      return {
        badge: 'CONTRATO QUITADO',
        modalidade: 'Quitação de Empréstimo',
        referencia: 'Saldo restante: R$ 0,00 (Quitado)',
      };
  }
}

export async function renderReceiptCardPng(
  receipt: ReceiptData,
): Promise<{ blob: Blob; file: File; dataUrl: string }> {
  const width = 900;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Navegador sem suporte para gerar imagem do comprovante.');
  }

  const fontStack = '"Host Grotesk", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const labels = getReceiptTypeLabels(receipt);

  // Fundo papel limpo
  ctx.fillStyle = '#f7f9f8';
  ctx.fillRect(0, 0, width, height);

  // Faixa superior institucional
  ctx.fillStyle = '#04383f';
  ctx.fillRect(0, 0, width, 200);

  // Logo oficial CaixaFácil no cabeçalho do comprovante
  drawCaixaFacilLogoOnCanvas(ctx, 56, 48, 80);

  ctx.fillStyle = '#f7f9f8';
  ctx.font = `700 36px ${fontStack}`;
  ctx.fillText('CaixaFácil', 154, 86);

  ctx.fillStyle = 'rgba(247, 249, 248, 0.82)';
  ctx.font = `500 22px ${fontStack}`;
  ctx.fillText('Comprovante de Pagamento', 152, 124);

  if (receipt.ledgerName) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(247, 249, 248, 0.86)';
    ctx.font = `600 20px ${fontStack}`;
    ctx.fillText(receipt.ledgerName, width - 56, 98);
    ctx.textAlign = 'left';
  }

  // Cartão branco principal
  drawRoundedRect(ctx, 48, 160, width - 96, height - 252, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(6, 82, 92, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Selo verde de confirmação
  ctx.font = `700 20px ${fontStack}`;
  const badgeTextWidth = ctx.measureText(labels.badge).width;
  const badgeW = badgeTextWidth + 56;
  const badgeX = (width - badgeW) / 2;
  drawRoundedRect(ctx, badgeX, 210, badgeW, 48, 24);
  ctx.fillStyle = '#dcfce7';
  ctx.fill();
  ctx.strokeStyle = '#86efac';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#14532d';
  ctx.textAlign = 'center';
  ctx.fillText(labels.badge, width / 2, 241);

  // Valor pago em destaque
  ctx.fillStyle = '#2f737d';
  ctx.font = `600 22px ${fontStack}`;
  ctx.fillText('VALOR RECEBIDO', width / 2, 312);

  ctx.fillStyle = '#04383f';
  ctx.font = `700 66px ${fontStack}`;
  ctx.fillText(formatBRL(receipt.valorPagoCents, false), width / 2, 386);

  // Linha divisória
  ctx.strokeStyle = 'rgba(6, 82, 92, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 434);
  ctx.lineTo(width - 96, 434);
  ctx.stroke();

  // Linhas de detalhes
  ctx.textAlign = 'left';
  const rows: [string, string][] = [
    ['Cliente', receipt.clienteNome],
    ['Tipo', labels.modalidade],
    ['Referência', labels.referencia],
    ['Data do pagamento', formatDateBR(receipt.dataPagamentoISO)],
    ['Forma de pagamento', receipt.formaPagamento],
  ];

  let y = 498;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#2f737d';
    ctx.font = `500 22px ${fontStack}`;
    ctx.fillText(label, 96, y);

    ctx.fillStyle = '#04383f';
    ctx.font = `700 26px ${fontStack}`;
    const trimmedValue = value.length > 36 ? `${value.slice(0, 35)}…` : value;
    ctx.textAlign = 'right';
    ctx.fillText(trimmedValue, width - 96, y);
    ctx.textAlign = 'left';

    y += 78;
    ctx.strokeStyle = 'rgba(6, 82, 92, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, y - 34);
    ctx.lineTo(width - 96, y - 34);
    ctx.stroke();
  }

  // Caixa de resumo de saldo se quitação parcial ou total
  if (receipt.tipo === 'divida_parcial' || receipt.tipo === 'divida_quitada' || receipt.tipo === 'emprestimo_quitado') {
    drawRoundedRect(ctx, 96, 882, width - 192, 92, 16);
    ctx.fillStyle = receipt.tipo === 'divida_parcial' ? '#ebf0ee' : '#dcfce7';
    ctx.fill();
    ctx.strokeStyle = receipt.tipo === 'divida_parcial' ? 'rgba(6, 82, 92, 0.2)' : '#86efac';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = receipt.tipo === 'divida_parcial' ? '#04383f' : '#14532d';
    ctx.font = `700 24px ${fontStack}`;
    const boxMsg =
      receipt.tipo === 'divida_parcial'
        ? `Restante para quitar: ${formatBRL(receipt.saldoRestanteCents ?? 0, false)}`
        : 'Situação: Dívida 100% quitada (R$ 0,00 restante)';
    ctx.fillText(boxMsg, width / 2, 936);
    ctx.textAlign = 'left';
  }

  // Rodapé do comprovante
  const shortCode = receipt.id.slice(-8).toUpperCase();
  ctx.fillStyle = '#2f737d';
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText(`Comprovante #${shortCode}`, 56, height - 42);

  ctx.textAlign = 'right';
  const emitidoEm = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.fillText(`Emitido em ${emitidoEm}`, width - 56, height - 42);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Não foi possível gerar o arquivo PNG do recibo.'));
    }, 'image/png');
  });

  const fileName = `recibo-${slugifyFilename(receipt.clienteNome)}-${receipt.dataPagamentoISO}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  return { blob, file, dataUrl };
}

export async function shareOrDownloadReceiptImage(
  file: File,
  shareText: string,
  dataUrl: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Comprovante CaixaFácil',
          text: shareText,
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fallback para download abaixo se share falhar por restrição do navegador
    }
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return 'downloaded';
}

export async function copyReceiptImageToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === 'undefined'
    ) {
      return false;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}
