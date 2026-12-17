import QRCode from 'qrcode';
import { getCaixaFacilLogoSvg } from '../shared/brandMark.mjs';
import { getDataVencimentoNaCompetencia } from '../shared/ledgerSummary.mjs';
import { buildPixBrCode, normalizePixTxid } from '../shared/pixBrCode.mjs';

const FAVICON_DATA_URI = `data:image/svg+xml,${encodeURIComponent(getCaixaFacilLogoSvg({ size: 36, variant: 'mark' }))}`;

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function isValidPortalToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{16,48}$/.test(token);
}

export function getClientPhoneLast4(tel) {
  const digits = String(tel ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return digits.slice(-4);
}

export function maskPhoneBR(tel) {
  const last4 = getClientPhoneLast4(tel);
  if (!last4) return 'Telefone não informado';
  return `(**) *****-${last4}`;
}

export function getBrazilTodayISO(now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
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

function formatCompetenciaLabel(competencia) {
  const [ano, mes] = String(competencia ?? '').split('-');
  const m = Number(mes);
  if (!ano || !Number.isInteger(m) || m < 1 || m > 12) return String(competencia ?? '');
  return `${MESES_PT[m - 1]} de ${ano}`;
}

function diffDaysISO(laterISO, earlierISO) {
  const [y1, m1, d1] = laterISO.split('-').map(Number);
  const [y2, m2, d2] = earlierISO.split('-').map(Number);
  if (!y1 || !y2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t1 - t2) / 86400000));
}

function normalizeWhatsAppPhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return digits;
  return `55${digits}`;
}

function renderBrandHeaderHtml(ledgerName) {
  return `<header class="brand-header">
    <div class="brand-left">
      <div class="brand-mark" aria-hidden="true">
        ${getCaixaFacilLogoSvg({ size: 42, variant: 'inverted' })}
      </div>
      <div>
        <div class="brand-title">CaixaFácil</div>
        <div class="brand-sub">Portal do Cliente</div>
      </div>
    </div>
    ${ledgerName ? `<div class="ledger-pill">${escapeHtml(ledgerName)}</div>` : ''}
  </header>`;
}

const BASE_PORTAL_CSS = `
  :root {
    --p-bg: #f7f9f8;
    --p-surface: #ebf0ee;
    --p-card: #ffffff;
    --p-ink: #06525c;
    --p-ink-strong: #04383f;
    --p-muted: #2f737d;
    --p-action: #06525c;
    --p-action-ink: #f7f9f8;
    --p-border: rgba(6, 82, 92, 0.16);
    --p-border-strong: rgba(6, 82, 92, 0.28);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--p-bg);
    color: var(--p-ink);
    font-family: 'Host Grotesk', 'Segoe UI', system-ui, -apple-system, sans-serif;
    line-height: 1.45;
    padding: 16px 12px 48px;
  }
  .tabular-nums { font-variant-numeric: tabular-nums; }
  .shell { max-width: 680px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .card {
    background: var(--p-card);
    border: 1px solid var(--p-border);
    border-radius: 16px;
    overflow: hidden;
  }
  .brand-header {
    background: var(--p-ink-strong);
    color: #f7f9f8;
    padding: 16px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .brand-left { display: flex; align-items: center; gap: 12px; }
  .brand-mark {
    width: 42px; height: 42px;
    display: inline-flex; align-items: center; justify-content: center;
    flex-shrink: 0;
  }
  .brand-title { font-size: 1.0625rem; font-weight: 700; letter-spacing: -0.02em; }
  .brand-sub { font-size: 0.78rem; color: rgba(247, 249, 248, 0.78); }
  .ledger-pill {
    font-size: 0.75rem; font-weight: 600;
    background: rgba(247, 249, 248, 0.12);
    border: 1px solid rgba(247, 249, 248, 0.22);
    border-radius: 9999px;
    padding: 5px 12px;
    color: #f7f9f8;
  }
  .section-body { padding: 18px 20px; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    min-height: 46px; padding: 10px 16px; border-radius: 10px;
    font-family: inherit; font-size: 0.92rem; font-weight: 700;
    cursor: pointer; text-decoration: none; border: 1px solid transparent;
    transition: background-color 150ms ease, transform 150ms ease, opacity 150ms ease;
    width: 100%;
  }
  .btn:active { transform: scale(0.985); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn-primary { background: var(--p-action); color: var(--p-action-ink); }
  .btn-primary:hover:not(:disabled) { background: var(--p-ink-strong); }
  .btn-secondary { background: #ffffff; color: var(--p-ink-strong); border-color: var(--p-border-strong); }
  .btn-secondary:hover:not(:disabled) { background: var(--p-surface); }
  .badge {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 4px 10px; border-radius: 9999px;
    font-size: 0.75rem; font-weight: 700; border: 1px solid transparent;
    white-space: nowrap;
  }
  .badge-paid { background: #dcfce7; color: #14532d; border-color: #86efac; }
  .badge-due { background: #fef9c3; color: #854d0e; border-color: #fde047; }
  .badge-late { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
  .badge-upcoming { background: var(--p-surface); color: var(--p-muted); border-color: var(--p-border); }
  .input-box {
    width: 100%; min-height: 46px; padding: 10px 12px;
    border: 1px solid var(--p-border-strong); border-radius: 10px;
    font-family: inherit; font-size: 1rem; color: var(--p-ink-strong); background: #fff;
  }
  .input-box:focus { outline: 2px solid var(--p-action); outline-offset: 1px; }
`;

export function renderPortalUnavailablePage({ revoked = false } = {}) {
  const title = revoked ? 'Link desativado' : 'Link não encontrado';
  const desc = revoked
    ? 'Este link do Portal do Cliente foi desativado ou substituído pelo responsável pela caderneta. Solicite o novo link pelo WhatsApp.'
    : 'Este endereço do Portal do Cliente não existe ou está incorreto. Confira o link recebido no WhatsApp.';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <title>${escapeHtml(title)} — CaixaFácil</title>
  <style>${BASE_PORTAL_CSS}</style>
</head>
<body>
  <main class="shell">
    <section class="card">
      ${renderBrandHeaderHtml('')}
      <div class="section-body" style="text-align:center; padding: 32px 22px;">
        <h1 style="margin:0 0 8px; font-size:1.25rem; color:var(--p-ink-strong);">${escapeHtml(title)}</h1>
        <p style="margin:0; font-size:0.95rem; color:var(--p-muted);">${escapeHtml(desc)}</p>
      </div>
    </section>
  </main>
</body>
</html>`;
}

export function renderPortalVerifyPage({ token, ledgerName, clienteNome, errorMessage = '' }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <meta property="og:title" content="CaixaFácil — Extrato de Pagamentos" />
  <meta property="og:description" content="Acesse seus vencimentos, histórico e dados para pagamento." />
  <title>Confirmar Acesso — CaixaFácil</title>
  <style>${BASE_PORTAL_CSS}</style>
</head>
<body>
  <main class="shell" style="max-width:460px;">
    <section class="card">
      ${renderBrandHeaderHtml(ledgerName)}
      <div class="section-body">
        <h1 style="margin:0 0 6px; font-size:1.2rem; color:var(--p-ink-strong);">Olá, ${escapeHtml(clienteNome)}</h1>
        <p style="margin:0 0 18px; font-size:0.9rem; color:var(--p-muted);">
          Para sua privacidade, confirme os <strong>4 últimos dígitos</strong> do seu WhatsApp cadastrado antes de visualizar seus débitos.
        </p>

        ${
          errorMessage
            ? `<div role="alert" style="margin-bottom:14px; padding:12px 14px; border-radius:10px; background:#fee2e2; border:1px solid #fca5a5; color:#991b1b; font-size:0.88rem; font-weight:600;">${escapeHtml(errorMessage)}</div>`
            : ''
        }

        <form method="POST" action="/c/${encodeURIComponent(token)}/verify" style="display:flex; flex-direction:column; gap:12px;">
          <div>
            <label for="last4" style="display:block; margin-bottom:6px; font-size:0.85rem; font-weight:700; color:var(--p-ink-strong);">
              Últimos 4 dígitos do telefone
            </label>
            <input
              id="last4"
              name="last4"
              type="tel"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="4"
              pattern="[0-9]{4}"
              required
              autofocus
              placeholder="Ex: 1234"
              class="input-box tabular-nums"
              style="text-align:center; font-size:1.35rem; font-weight:700; letter-spacing:0.25em;"
            />
          </div>
          <button type="submit" class="btn btn-primary">Visualizar Meus Débitos</button>
        </form>
      </div>
    </section>
  </main>
</body>
</html>`;
}

export async function generatePixPayloadForPortal({ context, loanId, kind, requestedAmountCents, todayISO }) {
  const { cliente, emprestimos, pixConfig } = context;
  if (!pixConfig || !pixConfig.enabled) {
    return { ok: false, statusCode: 400, error: 'Pagamento via Pix não está ativado nesta caderneta.' };
  }

  const emp = emprestimos.find((e) => e.id === loanId && e.status === 'ativo');
  if (!emp) {
    return { ok: false, statusCode: 404, error: 'Contrato em aberto não encontrado para este cliente.' };
  }

  const competencia = todayISO.slice(0, 7);
  const isFixed = emp.modalidade === 'divida_fixa';
  let amountCents = 0;
  let paymentTitle = '';

  if (isFixed) {
    if (kind === 'quitacao') {
      amountCents = Math.max(0, Math.round(emp.valorEmprestado ?? 0));
      paymentTitle = `Quitação da Dívida Sem Juros (${cliente.nome})`;
    } else if (kind === 'parcial') {
      const saldo = Math.max(0, Math.round(emp.valorEmprestado ?? 0));
      const parsed = Math.round(Number(requestedAmountCents));
      const minCents = Math.min(100, saldo);
      if (!Number.isFinite(parsed) || parsed < minCents || parsed > saldo) {
        return {
          ok: false,
          statusCode: 400,
          error: `Informe um valor entre ${formatBRL(minCents)} e ${formatBRL(saldo)}.`,
        };
      }
      amountCents = parsed;
      paymentTitle = `Abatimento de Dívida (${cliente.nome})`;
    } else {
      return { ok: false, statusCode: 400, error: 'Tipo de cobrança Pix inválido para dívida sem juros.' };
    }
  } else {
    const pagamentoMes = (emp.pagamentosJuros ?? []).find((p) => p.competencia === competencia);
    if (kind === 'juro') {
      if (pagamentoMes) {
        return { ok: false, statusCode: 400, error: 'O juro deste mês já foi registrado como pago.' };
      }
      amountCents = Math.max(0, Math.round(emp.juroMensalValor ?? 0));
      paymentTitle = `Juro de ${formatCompetenciaLabel(competencia)}`;
    } else if (kind === 'quitacao') {
      const capital = Math.max(0, Math.round(emp.valorEmprestado ?? 0));
      const juroPendente = pagamentoMes ? 0 : Math.max(0, Math.round(emp.juroMensalValor ?? 0));
      amountCents = capital + juroPendente;
      paymentTitle = juroPendente > 0 ? 'Quitação (Capital + Juro do Mês)' : 'Quitação de Capital';
    } else {
      return { ok: false, statusCode: 400, error: 'Tipo de cobrança Pix inválido.' };
    }
  }

  if (amountCents <= 0) {
    return { ok: false, statusCode: 400, error: 'Valor para pagamento precisa ser maior que zero.' };
  }

  const cleanEmpSuffix = String(emp.id ?? '').replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase() || 'CONTRATO';
  const txid = normalizePixTxid(`CF${cleanEmpSuffix}${competencia.replace('-', '')}`);
  const brResult = buildPixBrCode({
    chave: pixConfig.chave,
    tipoChave: pixConfig.tipoChave,
    nomeRecebedor: pixConfig.nomeRecebedor,
    cidade: pixConfig.cidade,
    amountCents,
    txid,
  });

  if (!brResult.ok) {
    return { ok: false, statusCode: 400, error: brResult.error };
  }

  const qrDataUrl = await QRCode.toDataURL(brResult.brcode, {
    width: 260,
    margin: 2,
    color: {
      dark: '#04383f',
      light: '#ffffff',
    },
  });

  const waDigits = normalizeWhatsAppPhone(pixConfig.whatsappConfirmacao);
  const waMsg = `Olá! Acabei de fazer um Pix de ${formatBRL(amountCents)} referente a ${paymentTitle}. Nome: ${cliente.nome}. Segue o comprovante:`;
  const whatsappConfirmUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}`
    : null;

  return {
    ok: true,
    pix: {
      loanId: emp.id,
      kind,
      amountCents,
      amountFormatted: formatBRL(amountCents),
      paymentTitle,
      brcode: brResult.brcode,
      qrDataUrl,
      nomeRecebedor: brResult.merchantName,
      cidadeRecebedor: brResult.merchantCity,
      txid: brResult.txid,
      whatsappConfirmUrl,
    },
  };
}

function renderStatusBadge(status, label) {
  const cls =
    status === 'pago'
      ? 'badge-paid'
      : status === 'atrasado'
        ? 'badge-late'
        : status === 'vence_hoje'
          ? 'badge-due'
          : 'badge-upcoming';
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

export function renderClientPortalPage(context, { now = new Date() } = {}) {
  const todayISO = getBrazilTodayISO(now);
  const competencia = todayISO.slice(0, 7);
  const { portal, ledger, pixConfig, cliente, emprestimos, receiptCodeByRef } = context;

  const ativos = emprestimos.filter((e) => e.status === 'ativo');
  const quitados = emprestimos.filter((e) => e.status === 'quitado');
  const pixEnabled = Boolean(pixConfig?.enabled && pixConfig?.chave);

  let totalDividaAberta = 0;
  let totalJuroPendenteMes = 0;

  const contratoCardsHtml = ativos
    .map((emp) => {
      const isFixed = emp.modalidade === 'divida_fixa';
      totalDividaAberta += emp.valorEmprestado ?? 0;

      if (isFixed) {
        const original = emp.valorOriginalDivida && emp.valorOriginalDivida >= emp.valorEmprestado
          ? emp.valorOriginalDivida
          : emp.valorEmprestado;
        const jaPago = Math.max(0, original - (emp.valorEmprestado ?? 0));
        const pct = original > 0 ? Math.min(100, Math.round((jaPago / original) * 100)) : 0;

        let badgeStatus = 'a_vencer';
        let badgeLabel = 'Em aberto';
        if (emp.dataVencimentoCombinada) {
          if (emp.dataVencimentoCombinada < todayISO) {
            badgeStatus = 'atrasado';
            badgeLabel = `Atrasado (${diffDaysISO(todayISO, emp.dataVencimentoCombinada)}d)`;
          } else if (emp.dataVencimentoCombinada === todayISO) {
            badgeStatus = 'vence_hoje';
            badgeLabel = 'Vence hoje';
          } else {
            badgeLabel = `Prazo ${formatDateBR(emp.dataVencimentoCombinada)}`;
          }
        }

        const minParcialReais = ((Math.min(100, emp.valorEmprestado) || 100) / 100).toFixed(2).replace('.', ',');

        return `<article class="card" style="padding:18px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
            <div>
              <div style="font-size:0.78rem; font-weight:700; color:var(--p-muted); text-transform:uppercase; letter-spacing:0.04em;">Dívida Sem Juros</div>
              <div class="tabular-nums" style="font-size:1.55rem; font-weight:700; color:var(--p-ink-strong); margin-top:2px;">
                Falta ${escapeHtml(formatBRL(emp.valorEmprestado))}
              </div>
            </div>
            ${renderStatusBadge(badgeStatus, badgeLabel)}
          </div>

          <div style="margin-top:12px; background:var(--p-surface); border-radius:9999px; height:8px; overflow:hidden;">
            <div style="width:${pct}%; height:100%; background:var(--p-action);"></div>
          </div>

          <div class="tabular-nums" style="margin-top:10px; display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px; font-size:0.84rem; color:var(--p-muted);">
            <div>Total combinado: <strong style="color:var(--p-ink-strong);">${escapeHtml(formatBRL(original))}</strong></div>
            <div>Já abatido: <strong style="color:#14532d;">${escapeHtml(formatBRL(jaPago))}</strong></div>
          </div>

          ${
            pixEnabled && emp.valorEmprestado > 0
              ? `<div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--p-border); display:flex; flex-direction:column; gap:10px;">
                  <button
                    type="button"
                    class="btn btn-primary"
                    data-pix-action="quitacao"
                    data-loan-id="${escapeHtml(emp.id)}"
                  >
                    Quitar Saldo via Pix (${escapeHtml(formatBRL(emp.valorEmprestado))})
                  </button>
                  <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <input
                      type="text"
                      inputmode="decimal"
                      aria-label="Valor para abater via Pix em reais"
                      placeholder="Outro valor (ex: 500,00)"
                      data-partial-input="${escapeHtml(emp.id)}"
                      data-max-cents="${emp.valorEmprestado}"
                      data-min-hint="${escapeHtml(minParcialReais)}"
                      class="input-box tabular-nums"
                      style="flex:1; min-width:160px; font-size:0.9rem;"
                    />
                    <button
                      type="button"
                      class="btn btn-secondary"
                      style="width:auto; min-width:150px;"
                      data-pix-action="parcial"
                      data-loan-id="${escapeHtml(emp.id)}"
                    >
                      Gerar Pix Parcial
                    </button>
                  </div>
                </div>`
              : ''
          }
        </article>`;
      }

      const pagamentoMes = (emp.pagamentosJuros ?? []).find((p) => p.competencia === competencia);
      const vencISO = getDataVencimentoNaCompetencia(emp.diaVencimento, competencia);

      let badgeStatus = 'a_vencer';
      let badgeLabel = `Vence dia ${String(emp.diaVencimento).padStart(2, '0')}`;
      if (pagamentoMes) {
        badgeStatus = 'pago';
        badgeLabel = 'Pago no mês';
      } else {
        totalJuroPendenteMes += emp.juroMensalValor ?? 0;
        if (vencISO < todayISO) {
          badgeStatus = 'atrasado';
          badgeLabel = `Atrasado (${diffDaysISO(todayISO, vencISO)}d)`;
        } else if (vencISO === todayISO) {
          badgeStatus = 'vence_hoje';
          badgeLabel = 'Vence hoje';
        }
      }

      const mesRefKey = pagamentoMes ? `emp:${emp.id}:pg:${pagamentoMes.competencia}` : null;
      const mesReceiptCode = mesRefKey ? receiptCodeByRef[mesRefKey] : null;
      const totalQuitacaoCents = (emp.valorEmprestado ?? 0) + (pagamentoMes ? 0 : emp.juroMensalValor ?? 0);

      return `<article class="card" style="padding:18px 20px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
          <div>
            <div style="font-size:0.78rem; font-weight:700; color:var(--p-muted); text-transform:uppercase; letter-spacing:0.04em;">
              Juro Mensal — ${escapeHtml(formatCompetenciaLabel(competencia))}
            </div>
            <div class="tabular-nums" style="font-size:1.55rem; font-weight:700; color:var(--p-ink-strong); margin-top:2px;">
              ${escapeHtml(formatBRL(emp.juroMensalValor))} <span style="font-size:0.86rem; font-weight:500; color:var(--p-muted);">/ mês</span>
            </div>
          </div>
          ${renderStatusBadge(badgeStatus, badgeLabel)}
        </div>

        <div class="tabular-nums" style="margin-top:12px; display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px; font-size:0.86rem; color:var(--p-muted); background:var(--p-bg); border:1px solid var(--p-border); border-radius:10px; padding:10px 12px;">
          <div>Capital em aberto: <strong style="color:var(--p-ink-strong); display:block;">${escapeHtml(formatBRL(emp.valorEmprestado))}</strong></div>
          <div>Vencimento do mês: <strong style="color:var(--p-ink-strong); display:block;">${escapeHtml(formatDateBR(vencISO))}</strong></div>
        </div>

        ${
          pagamentoMes
            ? `<div style="margin-top:12px; padding:10px 12px; border-radius:10px; background:#dcfce7; border:1px solid #86efac; color:#14532d; font-size:0.85rem; font-weight:600; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                <span>Juro de ${escapeHtml(formatCompetenciaLabel(competencia))} pago em ${escapeHtml(formatDateBR(pagamentoMes.dataPagamento))}</span>
                ${
                  mesReceiptCode
                    ? `<a href="/r/${encodeURIComponent(mesReceiptCode)}" style="color:#14532d; font-weight:700; text-decoration:underline;">Ver Comprovante</a>`
                    : ''
                }
              </div>`
            : ''
        }

        ${
          pixEnabled
            ? `<div style="margin-top:14px; padding-top:14px; border-top:1px solid var(--p-border); display:flex; flex-direction:column; gap:8px;">
                ${
                  !pagamentoMes && emp.juroMensalValor > 0
                    ? `<button
                        type="button"
                        class="btn btn-primary"
                        data-pix-action="juro"
                        data-loan-id="${escapeHtml(emp.id)}"
                      >
                        Pagar Juro do Mês via Pix (${escapeHtml(formatBRL(emp.juroMensalValor))})
                      </button>`
                    : ''
                }
                <button
                  type="button"
                  class="btn btn-secondary"
                  data-pix-action="quitacao"
                  data-loan-id="${escapeHtml(emp.id)}"
                >
                  Quitar Contrato Total via Pix (${escapeHtml(formatBRL(totalQuitacaoCents))})
                </button>
              </div>`
            : ''
        }
      </article>`;
    })
    .join('');

  const historyItems = [];
  for (const emp of emprestimos) {
    for (const pg of emp.pagamentosJuros ?? []) {
      const refKey = `emp:${emp.id}:pg:${pg.competencia}`;
      historyItems.push({
        dateISO: pg.dataPagamento,
        title: `Juro — ${formatCompetenciaLabel(pg.competencia)}`,
        subtitle: pg.formaPagamento || 'Pagamento',
        amountCents: pg.valorPago,
        receiptCode: receiptCodeByRef[refKey] ?? null,
      });
    }
    for (const mov of emp.movimentosCapital ?? []) {
      if (mov.tipo !== 'abatimento' && mov.tipo !== 'quitacao') continue;
      const refKey = `emp:${emp.id}:mov:${mov.id}`;
      const isQuit = mov.tipo === 'quitacao';
      historyItems.push({
        dateISO: mov.data,
        title:
          emp.modalidade === 'divida_fixa'
            ? isQuit
              ? 'Quitação de Dívida Sem Juros'
              : 'Pagamento Parcial (Dívida)'
            : isQuit
              ? 'Quitação de Empréstimo'
              : 'Abatimento de Capital',
        subtitle: `Saldo após: ${formatBRL(mov.capitalDepois)}`,
        amountCents: mov.valorMovimento,
        receiptCode: receiptCodeByRef[refKey] ?? null,
      });
    }
  }
  historyItems.sort((a, b) => String(b.dateISO).localeCompare(String(a.dateISO)));

  const historyHtml =
    historyItems.length === 0
      ? `<p style="margin:0; font-size:0.9rem; color:var(--p-muted);">Nenhum pagamento registrado ainda.</p>`
      : `<div style="display:flex; flex-direction:column; gap:10px;">
          ${historyItems
            .slice(0, 30)
            .map(
              (item) => `<div style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding:10px 12px; border-radius:10px; border:1px solid var(--p-border); background:var(--p-bg); flex-wrap:wrap;">
                <div>
                  <div style="font-size:0.9rem; font-weight:700; color:var(--p-ink-strong);">${escapeHtml(item.title)}</div>
                  <div class="tabular-nums" style="font-size:0.78rem; color:var(--p-muted);">
                    ${escapeHtml(formatDateBR(item.dateISO))} • ${escapeHtml(item.subtitle)}
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:10px;">
                  <strong class="tabular-nums" style="font-size:0.95rem; color:#14532d;">${escapeHtml(formatBRL(item.amountCents))}</strong>
                  ${
                    item.receiptCode
                      ? `<a href="/r/${encodeURIComponent(item.receiptCode)}" class="badge badge-paid" style="text-decoration:none;">Ver Comprovante</a>`
                      : ''
                  }
                </div>
              </div>`,
            )
            .join('')}
        </div>`;

  const portalStateJson = escapeJsonForScript({
    token: portal.token,
    pixEnabled,
  });

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <meta property="og:title" content="CaixaFácil — Extrato de Pagamentos" />
  <meta property="og:description" content="Acesse seus vencimentos, histórico e dados para pagamento." />
  <title>${escapeHtml(cliente.nome)} — Portal do Cliente CaixaFácil</title>
  <style>${BASE_PORTAL_CSS}</style>
</head>
<body>
  <main class="shell">
    <section class="card">
      ${renderBrandHeaderHtml(ledger.name)}
      <div class="section-body">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
          <div>
            <h1 style="margin:0; font-size:1.3rem; color:var(--p-ink-strong);">${escapeHtml(cliente.nome)}</h1>
            <div class="tabular-nums" style="font-size:0.84rem; color:var(--p-muted); margin-top:3px;">
              WhatsApp: ${escapeHtml(maskPhoneBR(cliente.telefone))} • Atualizado em ${escapeHtml(formatDateBR(todayISO))}
            </div>
          </div>
          <span class="badge ${ativos.length > 0 ? 'badge-upcoming' : 'badge-paid'}">
            ${ativos.length} ${ativos.length === 1 ? 'contrato ativo' : 'contratos ativos'}
          </span>
        </div>

        <div class="tabular-nums" style="margin-top:14px; display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px;">
          <div style="padding:12px; border-radius:12px; border:1px solid var(--p-border); background:var(--p-bg);">
            <div style="font-size:0.78rem; color:var(--p-muted); font-weight:600;">Total em aberto</div>
            <div style="font-size:1.18rem; font-weight:700; color:var(--p-ink-strong); margin-top:2px;">${escapeHtml(formatBRL(totalDividaAberta))}</div>
          </div>
          <div style="padding:12px; border-radius:12px; border:1px solid var(--p-border); background:var(--p-bg);">
            <div style="font-size:0.78rem; color:var(--p-muted); font-weight:600;">Juros pendentes no mês</div>
            <div style="font-size:1.18rem; font-weight:700; color:${totalJuroPendenteMes > 0 ? '#854d0e' : '#14532d'}; margin-top:2px;">${escapeHtml(formatBRL(totalJuroPendenteMes))}</div>
          </div>
        </div>
      </div>
    </section>

    ${
      ativos.length === 0
        ? `<section class="card"><div class="section-body" style="text-align:center; padding:26px 20px;">
            <span class="badge badge-paid">TUDO QUITADO</span>
            <p style="margin:10px 0 0; font-size:0.95rem; color:var(--p-ink-strong); font-weight:600;">Não há débitos em aberto no momento.</p>
          </div></section>`
        : contratoCardsHtml
    }

    ${
      quitados.length > 0
        ? `<section class="card"><div class="section-body" style="padding:14px 20px;">
            <div style="font-size:0.86rem; font-weight:600; color:var(--p-muted);">
              Contratos já quitados anteriormente: <strong class="tabular-nums" style="color:var(--p-ink-strong);">${quitados.length}</strong>
            </div>
          </div></section>`
        : ''
    }

    <section class="card">
      <div class="section-body">
        <h2 style="margin:0 0 12px; font-size:1.05rem; color:var(--p-ink-strong);">Histórico de Pagamentos e Comprovantes</h2>
        ${historyHtml}
      </div>
    </section>
  </main>

  <div
    id="pix-modal"
    hidden
    role="dialog"
    aria-modal="true"
    aria-labelledby="pix-modal-title"
    style="position:fixed; inset:0; z-index:50; background:rgba(4,56,63,0.52); display:none; align-items:center; justify-content:center; padding:14px;"
  >
    <div class="card" style="width:100%; max-width:440px; max-height:92vh; overflow-y:auto;">
      <div class="brand-header" style="padding:14px 18px;">
        <div class="brand-left">
          ${getCaixaFacilLogoSvg({ size: 36, variant: 'inverted' })}
          <div>
            <div id="pix-modal-title" class="brand-title">Pagar via Pix</div>
            <div id="pix-modal-subtitle" class="brand-sub"></div>
          </div>
        </div>
        <button
          id="pix-modal-close"
          type="button"
          aria-label="Fechar janela Pix"
          style="min-width:40px; min-height:40px; border-radius:10px; border:1px solid rgba(247,249,248,0.28); background:transparent; color:#f7f9f8; font-size:1.1rem; font-weight:700; cursor:pointer;"
        >
          ✕
        </button>
      </div>
      <div id="pix-modal-body" class="section-body" style="display:flex; flex-direction:column; gap:14px;"></div>
    </div>
  </div>

  <script type="application/json" id="portal-state">${portalStateJson}</script>
  <script>
  (function () {
    var stateEl = document.getElementById('portal-state');
    if (!stateEl) return;
    var state = JSON.parse(stateEl.textContent || '{}');
    var modal = document.getElementById('pix-modal');
    var modalBody = document.getElementById('pix-modal-body');
    var modalSub = document.getElementById('pix-modal-subtitle');
    var closeBtn = document.getElementById('pix-modal-close');

    function closeModal() {
      modal.hidden = true;
      modal.style.display = 'none';
    }
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (modal) {
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) closeModal();
      });
    }

    function parseReaisToCents(raw) {
      var clean = String(raw || '').replace(/[^0-9.,]/g, '').trim();
      if (!clean) return 0;
      if (clean.indexOf(',') !== -1) {
        clean = clean.replace(/\\./g, '').replace(',', '.');
      } else {
        var parts = clean.split('.');
        if (parts.length > 2) {
          clean = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
        }
      }
      var num = Number.parseFloat(clean);
      if (!Number.isFinite(num) || num <= 0) return 0;
      return Math.round(num * 100);
    }

    function renderPixError(msg) {
      modalSub.textContent = 'Não foi possível gerar o Pix';
      modalBody.innerHTML = '';
      var box = document.createElement('div');
      box.style.cssText = 'padding:12px 14px; border-radius:10px; background:#fee2e2; border:1px solid #fca5a5; color:#991b1b; font-size:0.9rem; font-weight:600;';
      box.textContent = msg;
      modalBody.appendChild(box);
    }

    function renderPixData(pix) {
      modalSub.textContent = pix.paymentTitle || '';
      modalBody.innerHTML = '';

      var top = document.createElement('div');
      top.style.cssText = 'text-align:center;';
      var lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:0.78rem; font-weight:700; color:var(--p-muted); text-transform:uppercase;';
      lbl.textContent = 'Valor exato do Pix';
      var val = document.createElement('div');
      val.className = 'tabular-nums';
      val.style.cssText = 'font-size:1.85rem; font-weight:700; color:var(--p-ink-strong); margin-top:2px;';
      val.textContent = pix.amountFormatted;
      var rec = document.createElement('div');
      rec.style.cssText = 'font-size:0.84rem; color:var(--p-muted); margin-top:4px;';
      rec.textContent = 'Recebedor: ' + pix.nomeRecebedor + ' (' + pix.cidadeRecebedor + ')';
      top.appendChild(lbl);
      top.appendChild(val);
      top.appendChild(rec);
      modalBody.appendChild(top);

      var qrWrap = document.createElement('div');
      qrWrap.style.cssText = 'display:flex; justify-content:center;';
      var qrImg = document.createElement('img');
      qrImg.src = pix.qrDataUrl;
      qrImg.alt = 'QR Code Pix';
      qrImg.width = 220;
      qrImg.height = 220;
      qrImg.style.cssText = 'border:1px solid var(--p-border-strong); border-radius:12px; background:#fff; padding:6px;';
      qrWrap.appendChild(qrImg);
      modalBody.appendChild(qrWrap);

      var codeLabel = document.createElement('div');
      codeLabel.style.cssText = 'font-size:0.78rem; font-weight:700; color:var(--p-muted);';
      codeLabel.textContent = 'Pix Copia e Cola';
      var codePre = document.createElement('textarea');
      codePre.readOnly = true;
      codePre.rows = 3;
      codePre.value = pix.brcode;
      codePre.className = 'input-box tabular-nums';
      codePre.style.cssText = 'font-size:0.74rem; line-height:1.35; word-break:break-all; font-family:ui-monospace, monospace; background:var(--p-bg); resize:none;';
      modalBody.appendChild(codeLabel);
      modalBody.appendChild(codePre);

      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-primary';
      copyBtn.textContent = 'Copiar Código Pix';
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(pix.brcode).then(function () {
            copyBtn.textContent = 'Código Pix copiado!';
            setTimeout(function () { copyBtn.textContent = 'Copiar Código Pix'; }, 2500);
          }).catch(function () {
            codePre.select();
            document.execCommand('copy');
            copyBtn.textContent = 'Código Pix copiado!';
          });
        } else {
          codePre.select();
          document.execCommand('copy');
          copyBtn.textContent = 'Código Pix copiado!';
        }
      });
      modalBody.appendChild(copyBtn);

      var steps = document.createElement('div');
      steps.style.cssText = 'font-size:0.8rem; color:var(--p-muted); background:var(--p-bg); border:1px solid var(--p-border); border-radius:10px; padding:10px 12px;';
      steps.textContent = '1. Copie o código ou leia o QR Code no app do seu banco • 2. Confira o nome do recebedor antes de confirmar • 3. Após pagar, envie o comprovante para agilizar a baixa.';
      modalBody.appendChild(steps);

      if (pix.whatsappConfirmUrl) {
        var waLink = document.createElement('a');
        waLink.href = pix.whatsappConfirmUrl;
        waLink.target = '_blank';
        waLink.rel = 'noopener noreferrer';
        waLink.className = 'btn btn-secondary';
        waLink.textContent = 'Já Paguei — Avisar no WhatsApp';
        modalBody.appendChild(waLink);
      }
    }

    document.querySelectorAll('[data-pix-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-pix-action');
        var loanId = btn.getAttribute('data-loan-id');
        var url = '/c/' + encodeURIComponent(state.token) + '/pix?loanId=' + encodeURIComponent(loanId) + '&kind=' + encodeURIComponent(kind);

        if (kind === 'parcial') {
          var input = document.querySelector('[data-partial-input="' + CSS.escape(loanId) + '"]');
          var cents = parseReaisToCents(input ? input.value : '');
          if (!cents) {
            modal.hidden = false;
            modal.style.display = 'flex';
            renderPixError('Digite um valor válido em reais para abater antes de gerar o Pix.');
            return;
          }
          url += '&amountCents=' + encodeURIComponent(String(cents));
        }

        modal.hidden = false;
        modal.style.display = 'flex';
        modalSub.textContent = 'Gerando QR Code...';
        modalBody.innerHTML = '<div style="text-align:center; padding:24px; color:var(--p-muted); font-weight:600;">Gerando código Pix...</div>';

        fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          .then(function (resp) {
            return resp.json().then(function (data) {
              if (!resp.ok || !data.ok) {
                throw new Error(data.error || 'Erro ao gerar cobrança Pix.');
              }
              return data.pix;
            });
          })
          .then(renderPixData)
          .catch(function (err) {
            renderPixError(err && err.message ? err.message : 'Erro ao gerar cobrança Pix.');
          });
      });
    });
  })();
  </script>
</body>
</html>`;
}
