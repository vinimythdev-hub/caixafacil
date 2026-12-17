import { validateCaixaFacilData, validateFullBackupV2 } from '../../shared/validateData.mjs';
import { formatBRLPlain, formatCompetenciaLabel, formatDateBR, formatPercent, formatPhoneBR, padDia } from './format';
import type { ItemFluxoCaixa } from './finance';
import type { CaixaFacilData, FullBackupV2, LinhaAgendaMes } from './types';

export const STORAGE_KEY = 'caixafacil:data:v1';
export const SAMPLE_FLAG_KEY = 'caixafacil:is-sample:v1';

export const DEFAULT_TEMPLATE_LEMBRETE =
  'Olá, [Nome]! Tudo bem? Passando para lembrar do vencimento do mês (dia [Dia]) no valor de [Juro]. Qualquer dúvida estou à disposição.';

export const DEFAULT_TEMPLATE_RECIBO =
  'Olá, [Nome]! Confirmando o recebimento de [Juro] referente a [Mês/Ano]. Muito obrigado!';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyData(): CaixaFacilData {
  return {
    version: 1,
    reservaCaixaLivre: 0,
    whatsappTemplateLembrete: DEFAULT_TEMPLATE_LEMBRETE,
    whatsappTemplateRecibo: DEFAULT_TEMPLATE_RECIBO,
    clientes: [],
    emprestimos: [],
  };
}

export function loadStoredData(): CaixaFacilData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyData();
    const parsed = JSON.parse(raw) as Partial<CaixaFacilData>;
    return normalizeData(parsed);
  } catch {
    return createEmptyData();
  }
}

export function saveStoredData(data: CaixaFacilData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function clearLocalBrowserData(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(SAMPLE_FLAG_KEY);
  } catch {
    // ignora em ambiente sem localStorage
  }
}

export function normalizeData(raw: unknown): CaixaFacilData {
  const checked = validateCaixaFacilData(raw);
  if (checked.ok) {
    return checked.data;
  }
  return createEmptyData();
}

export function parseBackupJSON(jsonText: string): CaixaFacilData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('O arquivo selecionado não é um JSON válido.');
  }
  const checked = validateCaixaFacilData(parsed);
  if (!checked.ok) {
    throw new Error(checked.error);
  }
  return checked.data;
}

export type ParsedAnyBackup =
  | { kind: 'single'; data: CaixaFacilData }
  | { kind: 'full'; backup: FullBackupV2 };

export function parseAnyBackupJSON(jsonText: string): ParsedAnyBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('O arquivo selecionado não é um JSON válido.');
  }
  if (parsed && typeof parsed === 'object' && (parsed as { version?: unknown }).version === 2) {
    const fullCheck = validateFullBackupV2(parsed);
    if (!fullCheck.ok) {
      throw new Error(fullCheck.error);
    }
    return { kind: 'full', backup: fullCheck.backup as FullBackupV2 };
  }
  const singleCheck = validateCaixaFacilData(parsed);
  if (!singleCheck.ok) {
    throw new Error(singleCheck.error);
  }
  return { kind: 'single', data: singleCheck.data as CaixaFacilData };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const STATUS_LABELS: Record<string, string> = {
  pago: 'Pago',
  vence_hoje: 'Vence Hoje',
  atrasado: 'Atrasado',
  a_vencer: 'A Vencer',
  quitado: 'Quitado',
};

/**
 * Neutraliza fórmulas de planilha (=, +, -, @, TAB, CR) e aplica aspas CSV.
 */
export function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  const trimmedLeading = str.replace(/^[\s]+/, '');
  const needsFormulaNeutralization =
    /^[=+\-@\t\r]/.test(str) || /^[=+\-@]/.test(trimmedLeading);
  const safe = needsFormulaNeutralization ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildAgendaCSV(linhas: LinhaAgendaMes[], competencia: string): string {
  const cabecalho = [
    'Competencia',
    'Dia Vencimento',
    'Cliente',
    'Referencia',
    'Telefone',
    'Valor Emprestado (R$)',
    'Juro Mensal (R$)',
    'Taxa (%)',
    'Situacao',
    'Data Pagamento',
    'Forma Pagamento',
  ];

  const compLabel = formatCompetenciaLabel(competencia);

  const rows = linhas.map((l) => {
    const fixa = l.emprestimo.modalidade === 'divida_fixa';
    const diaOuPrazo = fixa
      ? l.emprestimo.dataVencimentoCombinada
        ? formatDateBR(l.emprestimo.dataVencimentoCombinada)
        : 'Livre'
      : padDia(l.emprestimo.diaVencimento);
    return [
      escapeCsvCell(compLabel),
      escapeCsvCell(diaOuPrazo),
      escapeCsvCell(l.cliente.nome),
      escapeCsvCell(l.cliente.referencia ?? ''),
      escapeCsvCell(formatPhoneBR(l.cliente.telefone)),
      escapeCsvCell(formatBRLPlain(l.emprestimo.valorEmprestado)),
      escapeCsvCell(fixa ? 'Sem juros (Quitação)' : formatBRLPlain(l.emprestimo.juroMensalValor)),
      escapeCsvCell(fixa ? '0%' : formatPercent(l.emprestimo.taxaMensalPercent)),
      escapeCsvCell(STATUS_LABELS[l.statusMes] ?? l.statusMes),
      escapeCsvCell(l.pagamentoMes ? formatDateBR(l.pagamentoMes.dataPagamento) : ''),
      escapeCsvCell(l.pagamentoMes ? l.pagamentoMes.formaPagamento : ''),
    ];
  });

  // BOM UTF-8 + separador ';' para abrir direto no Excel em PT-BR
  return '\uFEFF' + [cabecalho.map(escapeCsvCell).join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}

export function buildFluxoCaixaCSV(itens: ItemFluxoCaixa[]): string {
  const cabecalho = ['Data', 'Tipo', 'Origem', 'Descricao', 'Detalhe', 'Forma', 'Valor (R$)'];
  const tipoLabel: Record<ItemFluxoCaixa['tipo'], string> = {
    entrada: 'Entrada (+)',
    saida: 'Saida (-)',
    neutro: 'Renegociacao',
  };
  const rows = itens.map((item) => [
    escapeCsvCell(formatDateBR(item.data)),
    escapeCsvCell(tipoLabel[item.tipo]),
    escapeCsvCell(item.origem === 'manual' ? 'Caixa Avulso' : 'Contrato'),
    escapeCsvCell(item.titulo),
    escapeCsvCell(item.subtitulo ?? ''),
    escapeCsvCell(item.formaPagamento ?? ''),
    escapeCsvCell(
      item.tipo === 'saida'
        ? `-${formatBRLPlain(item.valorCents)}`
        : formatBRLPlain(item.valorCents),
    ),
  ]);
  return '\uFEFF' + [cabecalho.map(escapeCsvCell).join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}
