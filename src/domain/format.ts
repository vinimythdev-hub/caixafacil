const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const numberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRL(cents: number, hidden = false): string {
  if (hidden) return 'R$ •••••';
  return brlFormatter.format(cents / 100);
}

export function formatBRLPlain(cents: number): string {
  return numberFormatter.format(cents / 100);
}

export function formatPercent(percent: number): string {
  const clean = Number.isInteger(percent)
    ? String(percent)
    : percent.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${clean}%`;
}

/**
 * Converte string monetária em PT-BR ou decimal simples para centavos inteiros.
 * Exemplos: "7.000,00" -> 700000; "7000" -> 700000; "1400,5" -> 140050; "350.50" -> 35050.
 */
export function parseBRLToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d.,-]/g, '').trim();
  if (!cleaned) return 0;

  let normalized = cleaned;
  if (cleaned.includes(',')) {
    // Formato brasileiro: pontos são separadores de milhar e vírgula é decimal
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    const dotParts = cleaned.split('.');
    if (dotParts.length > 2) {
      // Múltiplos pontos => separadores de milhar (ex: "1.000.000")
      normalized = cleaned.replace(/\./g, '');
    } else if (dotParts.length === 2 && dotParts[1].length === 3) {
      // Ex: "7.000" -> milhar brasileiro
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function stripDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatPhoneBR(raw: string): string {
  const digits = stripDigits(raw).slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

export function buildWhatsAppUrl(telefone: string, mensagem: string): string | null {
  const digits = stripDigits(telefone);
  if (digits.length < 10) return null;
  const withCountry = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(mensagem)}`;
}

export function formatDateBR(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatCompetenciaLabel(competencia: string): string {
  const [anoStr, mesStr] = competencia.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  if (!ano || !mes || mes < 1 || mes > 12) return competencia;
  const date = new Date(ano, mes - 1, 1);
  const nomeMes = date.toLocaleDateString('pt-BR', { month: 'long' });
  const capitalizado = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);
  return `${capitalizado} de ${ano}`;
}

export function padDia(dia: number): string {
  return String(dia).padStart(2, '0');
}
