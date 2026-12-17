import { describe, expect, it } from 'vitest';
import { buildWhatsAppUrl } from './format';
import {
  AUTO_WHATSAPP_RECEIPT_KEY,
  buildPaymentRefKey,
  buildReceiptText,
  generateReceiptCode,
  loadAutoOpenWhatsAppReceipt,
  saveAutoOpenWhatsAppReceipt,
  type ReceiptData,
} from './receipt';
import { DEFAULT_TEMPLATE_RECIBO } from './storage';

describe('Geração de recibos e preferência WhatsApp', () => {
  it('gera texto não mascarado para juro mensal pago e URL wa.me com DDI 55', () => {
    const receipt: ReceiptData = {
      id: 'pg-1001',
      tipo: 'juro_mensal',
      ledgerName: 'Caderneta de Raimundo',
      clienteNome: 'Luciana Silva',
      clienteTelefone: '(11) 99999-1111',
      valorPagoCents: 140000,
      diaVencimento: 5,
      competenciaLabel: 'Dezembro de 2026',
      dataPagamentoISO: '2026-12-05',
      formaPagamento: 'Pix',
    };

    const text = buildReceiptText(receipt, DEFAULT_TEMPLATE_RECIBO);
    expect(text).toContain('Luciana Silva');
    expect(text).toContain('R$');
    expect(text).toContain('1.400,00');
    expect(text).toContain('Dezembro de 2026');
    expect(text).toContain('05/12/2026');
    expect(text).toContain('Pix');
    expect(text).not.toContain('•••••');

    const waUrl = buildWhatsAppUrl(receipt.clienteTelefone, text);
    expect(waUrl).toMatch(/^https:\/\/wa\.me\/5511999991111\?text=/);
  });

  it('gera texto para pagamento parcial e quitação de dívida sem juros', () => {
    const parcial: ReceiptData = {
      id: 'mov-p1',
      tipo: 'divida_parcial',
      clienteNome: 'Marcos Dívida',
      clienteTelefone: '11988881234',
      valorPagoCents: 500000,
      saldoRestanteCents: 1500000,
      dataPagamentoISO: '2026-12-16',
      formaPagamento: 'Transferência',
    };
    const textoParcial = buildReceiptText(parcial, DEFAULT_TEMPLATE_RECIBO);
    expect(textoParcial).toContain('5.000,00');
    expect(textoParcial).toContain('15.000,00');
    expect(textoParcial).toContain('Transferência');

    const quitada: ReceiptData = {
      ...parcial,
      id: 'mov-q1',
      tipo: 'divida_quitada',
      valorPagoCents: 1500000,
      saldoRestanteCents: 0,
    };
    const textoQuitada = buildReceiptText(quitada, DEFAULT_TEMPLATE_RECIBO);
    expect(textoQuitada).toContain('15.000,00');
    expect(textoQuitada).toContain('quitada integralmente');
  });

  it('gera texto para quitação integral de empréstimo tradicional', () => {
    const quitEmp: ReceiptData = {
      id: 'mov-e1',
      tipo: 'emprestimo_quitado',
      clienteNome: 'Denilso Costa',
      clienteTelefone: '11977776666',
      valorPagoCents: 1000000,
      saldoRestanteCents: 0,
      dataPagamentoISO: '2026-12-16',
      formaPagamento: 'Dinheiro',
    };
    const texto = buildReceiptText(quitEmp, DEFAULT_TEMPLATE_RECIBO);
    expect(texto).toContain('Denilso Costa');
    expect(texto).toContain('10.000,00');
    expect(texto).toContain('Dinheiro');
    expect(texto).toContain('16/12/2026');
  });

  it('salva e lê preferência de abertura automática quando localStorage existe', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      expect(loadAutoOpenWhatsAppReceipt()).toBe(false);
      saveAutoOpenWhatsAppReceipt(true);
      expect(store.get(AUTO_WHATSAPP_RECEIPT_KEY)).toBe('true');
      expect(loadAutoOpenWhatsAppReceipt()).toBe(true);
      saveAutoOpenWhatsAppReceipt(false);
      expect(loadAutoOpenWhatsAppReceipt()).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('gera código seguro base64url, chave de referência e inclui URL do comprovante no texto', () => {
    const code1 = generateReceiptCode();
    const code2 = generateReceiptCode();
    expect(code1).toMatch(/^[A-Za-z0-9_-]{20,32}$/);
    expect(code1).not.toBe(code2);

    expect(buildPaymentRefKey({ emprestimoId: 'e1', competencia: '2026-12' })).toBe('emp:e1:pg:2026-12');
    expect(buildPaymentRefKey({ emprestimoId: 'e2', movimentoId: 'm9' })).toBe('emp:e2:mov:m9');

    const withUrl: ReceiptData = {
      id: 'pg-2',
      tipo: 'divida_quitada',
      clienteNome: 'Marcos',
      clienteTelefone: '11988881234',
      valorPagoCents: 2000000,
      saldoRestanteCents: 0,
      dataPagamentoISO: '2026-12-16',
      formaPagamento: 'Pix',
      receiptCode: code1,
      receiptUrl: `https://caixafacil-app.discloud.dev/r/${code1}`,
    };
    const msg = buildReceiptText(withUrl, DEFAULT_TEMPLATE_RECIBO);
    expect(msg).toContain(`Comprovante: https://caixafacil-app.discloud.dev/r/${code1}`);
  });
});
