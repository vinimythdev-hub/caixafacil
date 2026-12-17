const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const numberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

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

export function formatBRL(cents, hidden = false) {
  if (hidden) return 'R$ •••••';
  return brlFormatter.format((cents ?? 0) / 100);
}

export function formatBRLPlain(cents) {
  return numberFormatter.format((cents ?? 0) / 100);
}

export function formatDateBR(isoDate) {
  const parts = String(isoDate ?? '').split('-');
  if (parts.length !== 3) return String(isoDate ?? '');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(iso, fallback = '') {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCompetenciaLabel(competencia) {
  const [anoStr, mesStr] = String(competencia ?? '').split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  if (!ano || !Number.isInteger(mes) || mes < 1 || mes > 12) return String(competencia ?? '');
  return `${MESES_PT[mes - 1]} de ${ano}`;
}

export function diffDaysISO(fromISO, toISO) {
  const [y1, m1, d1] = String(fromISO ?? '').split('-').map(Number);
  const [y2, m2, d2] = String(toISO ?? '').split('-').map(Number);
  if (!y1 || !y2) return 0;
  const utc1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const utc2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((utc2 - utc1) / 86400000);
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

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}
