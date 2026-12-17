import { drawCaixaFacilLogoOnCanvas, getCaixaFacilLogoSvg } from '../shared/brandMark.mjs';

const FAVICON_DATA_URI = `data:image/svg+xml,${encodeURIComponent(getCaixaFacilLogoSvg({ size: 36, variant: 'mark' }))}`;

const VALID_TYPES = new Set([
  'juro_mensal',
  'divida_parcial',
  'divida_quitada',
  'emprestimo_quitado',
]);

const VALID_FORMAS = new Set(['Dinheiro', 'Pix', 'Transferência', 'Outro']);

export function isValidReceiptCode(code) {
  return typeof code === 'string' && /^[A-Za-z0-9_-]{16,48}$/.test(code);
}

export function sanitizeReceiptPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Dados do comprovante inválidos.' };
  }

  const tipo = typeof raw.tipo === 'string' && VALID_TYPES.has(raw.tipo) ? raw.tipo : null;
  if (!tipo) {
    return { ok: false, error: 'Tipo de comprovante inválido.' };
  }

  const clienteNome = typeof raw.clienteNome === 'string' ? raw.clienteNome.trim().slice(0, 120) : '';
  if (!clienteNome) {
    return { ok: false, error: 'Nome do cliente ausente no comprovante.' };
  }

  const valorPagoCents =
    typeof raw.valorPagoCents === 'number' && Number.isFinite(raw.valorPagoCents) && raw.valorPagoCents >= 0
      ? Math.round(raw.valorPagoCents)
      : -1;
  if (valorPagoCents < 0) {
    return { ok: false, error: 'Valor pago inválido.' };
  }

  const dataPagamentoISO =
    typeof raw.dataPagamentoISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dataPagamentoISO)
      ? raw.dataPagamentoISO
      : null;
  if (!dataPagamentoISO) {
    return { ok: false, error: 'Data do pagamento inválida.' };
  }

  const formaPagamento =
    typeof raw.formaPagamento === 'string' && VALID_FORMAS.has(raw.formaPagamento)
      ? raw.formaPagamento
      : 'Pix';

  const saldoRestanteCents =
    typeof raw.saldoRestanteCents === 'number' &&
    Number.isFinite(raw.saldoRestanteCents) &&
    raw.saldoRestanteCents >= 0
      ? Math.round(raw.saldoRestanteCents)
      : undefined;

  const competenciaLabel =
    typeof raw.competenciaLabel === 'string' && raw.competenciaLabel.trim()
      ? raw.competenciaLabel.trim().slice(0, 60)
      : undefined;

  const ledgerName =
    typeof raw.ledgerName === 'string' && raw.ledgerName.trim()
      ? raw.ledgerName.trim().slice(0, 80)
      : undefined;

  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : 'recibo';

  return {
    ok: true,
    payload: {
      id,
      tipo,
      clienteNome,
      valorPagoCents,
      ...(saldoRestanteCents !== undefined ? { saldoRestanteCents } : {}),
      ...(competenciaLabel ? { competenciaLabel } : {}),
      ...(ledgerName ? { ledgerName } : {}),
      dataPagamentoISO,
      formaPagamento,
    },
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function formatBRL(cents) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents ?? 0) / 100);
}

function formatDateBR(iso) {
  const parts = String(iso ?? '').split('-');
  if (parts.length !== 3) return String(iso ?? '');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDateTimeBR(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTypeInfo(payload) {
  switch (payload.tipo) {
    case 'juro_mensal':
      return {
        badge: 'JURO MENSAL PAGO',
        tipoLabel: 'Pagamento de Juros',
        refLabel: payload.competenciaLabel || 'Competência mensal',
      };
    case 'divida_parcial':
      return {
        badge: 'PAGAMENTO RECEBIDO',
        tipoLabel: 'Dívida Sem Juros (Parcial)',
        refLabel: `Falta pagar: ${formatBRL(payload.saldoRestanteCents ?? 0)}`,
      };
    case 'divida_quitada':
      return {
        badge: 'DÍVIDA QUITADA',
        tipoLabel: 'Dívida Sem Juros',
        refLabel: 'Saldo restante: R$ 0,00 (Quitado)',
      };
    default:
      return {
        badge: 'CONTRATO QUITADO',
        tipoLabel: 'Quitação de Empréstimo',
        refLabel: 'Saldo restante: R$ 0,00 (Quitado)',
      };
  }
}

export function renderReceiptNotFoundPage() {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <title>Comprovante não encontrado — CaixaFácil</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f7f9f8; color: #04383f; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 440px; width: 100%; background: #ffffff; border: 1px solid rgba(6, 82, 92, 0.2); border-radius: 16px; padding: 28px; text-align: center; }
    .logo-row { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 14px; font-size: 18px; font-weight: 700; color: #04383f; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0; font-size: 14px; color: #2f737d; line-height: 1.5; }
  </style>
</head>
<body>
  <main class="card">
    <div class="logo-row">
      ${getCaixaFacilLogoSvg({ size: 36, variant: 'mark' })}
      <span>CaixaFácil</span>
    </div>
    <h1>Comprovante não encontrado</h1>
    <p>Verifique se o link foi copiado por completo ou peça um novo comprovante para quem recebeu o pagamento.</p>
  </main>
</body>
</html>`;
}

export function renderPublicReceiptPage(receipt) {
  const payload = receipt.payload ?? {};
  const isRevoked = receipt.status === 'revoked';
  const info = getTypeInfo(payload);
  const valorFormatado = formatBRL(payload.valorPagoCents ?? 0);
  const dataPgtoBR = formatDateBR(payload.dataPagamentoISO);
  const emittedBR = formatDateTimeBR(receipt.createdAt);
  const revokedBR = receipt.revokedAt ? formatDateTimeBR(receipt.revokedAt) : '';
  const shortCode = String(receipt.code ?? '').slice(-8).toUpperCase();

  const ogDescription = isRevoked
    ? 'Comprovante cancelado ou estornado.'
    : 'Toque para visualizar e baixar seu comprovante oficial.';

  const safeClientScriptData = escapeJsonForScript({
    code: receipt.code,
    shortCode,
    status: receipt.status,
    clienteNome: payload.clienteNome ?? 'Cliente',
    tipoLabel: info.tipoLabel,
    badge: info.badge,
    refLabel: info.refLabel,
    valorFormatado,
    dataPgtoBR,
    formaPagamento: payload.formaPagamento ?? 'Pix',
    ledgerName: payload.ledgerName ?? '',
    emittedBR,
  });

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="CaixaFácil — Comprovante de Pagamento" />
  <meta property="og:description" content="${escapeHtml(ogDescription)}" />
  <title>Comprovante — CaixaFácil</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f7f9f8; color: #04383f; padding: 20px 14px 36px; }
    .wrap { max-width: 500px; margin: 0 auto; }
    .sheet { background: #ffffff; border: 1px solid rgba(6, 82, 92, 0.22); border-radius: 18px; overflow: hidden; }
    .hdr { background: #04383f; color: #f7f9f8; padding: 20px 22px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .mark { width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .brand-title { font-size: 18px; font-weight: 700; margin: 0; line-height: 1.15; }
    .brand-sub { font-size: 12px; opacity: 0.85; margin: 2px 0 0; }
    .ledger { font-size: 12px; font-weight: 600; opacity: 0.9; text-align: right; }
    .body { padding: 22px; }
    .badge-wrap { text-align: center; margin-bottom: 14px; }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; letter-spacing: 0.03em; background: #dcfce7; color: #14532d; border: 1px solid #86efac; }
    .badge-revoked { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
    .revoked-box { background: #fee2e2; border: 1px solid #fca5a5; color: #991b1b; border-radius: 12px; padding: 12px 14px; font-size: 13px; margin-bottom: 18px; line-height: 1.45; }
    .amount-block { text-align: center; padding-bottom: 18px; border-bottom: 1px solid rgba(6, 82, 92, 0.14); }
    .amount-label { font-size: 12px; font-weight: 600; color: #2f737d; text-transform: uppercase; letter-spacing: 0.04em; }
    .amount { font-variant-numeric: tabular-nums; font-size: 34px; font-weight: 800; color: #04383f; margin: 4px 0 0; }
    .amount-strike { text-decoration: line-through; opacity: 0.6; }
    .rows { margin-top: 14px; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 11px 0; border-bottom: 1px solid rgba(6, 82, 92, 0.08); font-size: 14px; }
    .row:last-child { border-bottom: none; }
    .row-lbl { color: #2f737d; font-weight: 500; }
    .row-val { color: #04383f; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
    .footer-meta { background: #ebf0ee; padding: 12px 22px; font-size: 12px; color: #2f737d; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; font-variant-numeric: tabular-nums; }
    .actions { margin-top: 14px; display: grid; grid-template-columns: 1fr; gap: 10px; }
    @media (min-width: 460px) { .actions { grid-template-columns: 1fr 1fr; } }
    .btn { min-height: 46px; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 14px; border: 1px solid rgba(6, 82, 92, 0.28); background: #ffffff; color: #04383f; }
    .btn-primary { background: #06525c; color: #f7f9f8; border-color: #06525c; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .actions { display: none; }
      .sheet { border: 1px solid #333333; }
    }
  </style>
</head>
<body>
  <main class="wrap">
    <article class="sheet">
      <header class="hdr">
        <div class="brand">
          <div class="mark" aria-hidden="true">
            ${getCaixaFacilLogoSvg({ size: 44, variant: 'inverted' })}
          </div>
          <div>
            <h1 class="brand-title">CaixaFácil</h1>
            <p class="brand-sub">Comprovante de Pagamento</p>
          </div>
        </div>
        ${payload.ledgerName ? `<div class="ledger">${escapeHtml(payload.ledgerName)}</div>` : ''}
      </header>

      <div class="body">
        <div class="badge-wrap">
          <span class="badge ${isRevoked ? 'badge-revoked' : ''}">
            ${isRevoked ? 'COMPROVANTE CANCELADO / ESTORNADO' : escapeHtml(info.badge)}
          </span>
        </div>

        ${
          isRevoked
            ? `<div class="revoked-box" role="alert">
                <strong>Atenção:</strong> este recebimento foi desfeito no sistema${revokedBR ? ` em ${escapeHtml(revokedBR)}` : ''}. Este comprovante não possui validade financeira.
               </div>`
            : ''
        }

        <div class="amount-block">
          <div class="amount-label">Valor Recebido</div>
          <p class="amount ${isRevoked ? 'amount-strike' : ''}">${escapeHtml(valorFormatado)}</p>
        </div>

        <div class="rows">
          <div class="row">
            <span class="row-lbl">Cliente</span>
            <span class="row-val">${escapeHtml(payload.clienteNome ?? '')}</span>
          </div>
          <div class="row">
            <span class="row-lbl">Modalidade</span>
            <span class="row-val">${escapeHtml(info.tipoLabel)}</span>
          </div>
          <div class="row">
            <span class="row-lbl">Referência</span>
            <span class="row-val">${escapeHtml(info.refLabel)}</span>
          </div>
          <div class="row">
            <span class="row-lbl">Data do pagamento</span>
            <span class="row-val">${escapeHtml(dataPgtoBR)}</span>
          </div>
          <div class="row">
            <span class="row-lbl">Forma</span>
            <span class="row-val">${escapeHtml(payload.formaPagamento ?? 'Pix')}</span>
          </div>
        </div>
      </div>

      <footer class="footer-meta">
        <span>Comprovante #${escapeHtml(shortCode)}</span>
        ${emittedBR ? `<span>Emitido em ${escapeHtml(emittedBR)}</span>` : ''}
      </footer>
    </article>

    <div class="actions">
      <button type="button" class="btn btn-primary" id="btn-download-png" ${isRevoked ? 'disabled' : ''}>
        Baixar Comprovante (Imagem PNG)
      </button>
      <button type="button" class="btn" id="btn-print-pdf">
        Imprimir / Salvar PDF
      </button>
    </div>
  </main>

  <script type="application/json" id="cf-receipt-data">${safeClientScriptData}</script>
  <script>
    (function () {
      var printBtn = document.getElementById('btn-print-pdf');
      if (printBtn) {
        printBtn.addEventListener('click', function () { window.print(); });
      }
      var dlBtn = document.getElementById('btn-download-png');
      var jsonEl = document.getElementById('cf-receipt-data');
      if (!dlBtn || !jsonEl) return;
      var info = JSON.parse(jsonEl.textContent || '{}');
      if (info.status === 'revoked') return;

      function roundRect(ctx, x, y, w, h, r) {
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

      ${drawCaixaFacilLogoOnCanvas.toString()}

      dlBtn.addEventListener('click', function () {
        var W = 900, H = 1040;
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var ctx = c.getContext('2d');
        if (!ctx) return;
        var font = 'system-ui, -apple-system, sans-serif';

        ctx.fillStyle = '#f7f9f8';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#04383f';
        ctx.fillRect(0, 0, W, 180);

        drawCaixaFacilLogoOnCanvas(ctx, 56, 38, 80);

        ctx.fillStyle = '#f7f9f8';
        ctx.font = '700 36px ' + font;
        ctx.fillText('CaixaFácil', 154, 76);
        ctx.fillStyle = 'rgba(247,249,248,0.85)';
        ctx.font = '500 22px ' + font;
        ctx.fillText('Comprovante de Pagamento', 154, 112);
        if (info.ledgerName) {
          ctx.textAlign = 'right';
          ctx.fillText(info.ledgerName, W - 56, 94);
          ctx.textAlign = 'left';
        }

        roundRect(ctx, 48, 152, W - 96, H - 230, 22);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = 'rgba(6,82,92,0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.font = '700 20px ' + font;
        var bw = ctx.measureText(info.badge || 'PAGO').width + 54;
        roundRect(ctx, (W - bw) / 2, 200, bw, 46, 23);
        ctx.fillStyle = '#dcfce7';
        ctx.fill();
        ctx.strokeStyle = '#86efac';
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#14532d';
        ctx.fillText(info.badge || 'PAGO', W / 2, 230);
        ctx.fillStyle = '#2f737d';
        ctx.font = '600 22px ' + font;
        ctx.fillText('VALOR RECEBIDO', W / 2, 296);
        ctx.fillStyle = '#04383f';
        ctx.font = '700 64px ' + font;
        ctx.fillText(info.valorFormatado || '', W / 2, 368);

        ctx.textAlign = 'left';
        var rows = [
          ['Cliente', info.clienteNome || ''],
          ['Modalidade', info.tipoLabel || ''],
          ['Referência', info.refLabel || ''],
          ['Data do pagamento', info.dataPgtoBR || ''],
          ['Forma de pagamento', info.formaPagamento || '']
        ];
        var y = 468;
        for (var i = 0; i < rows.length; i++) {
          ctx.fillStyle = '#2f737d';
          ctx.font = '500 22px ' + font;
          ctx.fillText(rows[i][0], 92, y);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#04383f';
          ctx.font = '700 25px ' + font;
          ctx.fillText(String(rows[i][1]).slice(0, 38), W - 92, y);
          ctx.textAlign = 'left';
          y += 82;
        }

        ctx.fillStyle = '#2f737d';
        ctx.font = '500 18px ' + font;
        ctx.fillText('Comprovante #' + (info.shortCode || ''), 56, H - 36);
        if (info.emittedBR) {
          ctx.textAlign = 'right';
          ctx.fillText('Emitido em ' + info.emittedBR, W - 56, H - 36);
          ctx.textAlign = 'left';
        }

        var url = c.toDataURL('image/png');
        var a = document.createElement('a');
        a.href = url;
        a.download = 'comprovante-caixafacil-' + (info.shortCode || 'recibo') + '.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      });
    })();
  </script>
</body>
</html>`;
}
