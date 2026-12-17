import { diffDaysISO } from '../../../shared/format.mjs';

export { diffDaysISO };

export function getTodayISO(referenceDate = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentCompetencia(referenceDate = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftCompetencia(competencia: string, deltaMeses: number): string {
  const [anoStr, mesStr] = competencia.split('-');
  const date = new Date(Number(anoStr), Number(mesStr) - 1 + deltaMeses, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getDiasNoMes(ano: number, mes1a12: number): number {
  return new Date(ano, mes1a12, 0).getDate();
}

/**
 * Ajusta dias 29, 30 e 31 para o último dia válido do mês (ex.: fev/28 ou fev/29).
 */
export function getDataVencimentoNaCompetencia(diaVencimento: number, competencia: string): string {
  const [anoStr, mesStr] = competencia.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  const maxDia = getDiasNoMes(ano, mes);
  const diaSeguro = Math.min(Math.max(1, Math.trunc(diaVencimento)), maxDia);
  return `${anoStr}-${mesStr}-${String(diaSeguro).padStart(2, '0')}`;
}

export function shiftDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
