import type { AuditLogItem } from './api';
import { formatBRL } from './format';

export type AdminSectionId = 'cadernetas' | 'equipe' | 'pix_whatsapp' | 'backups' | 'auditoria';

export type AuditCategoryFilter = 'todos' | 'operacional' | 'usuarios' | 'cadernetas' | 'backups';

export const AUDIT_ACTION_META: Record<
  string,
  { label: string; category: Exclude<AuditCategoryFilter, 'todos'>; tone: 'neutral' | 'success' | 'warn' | 'danger' }
> = {
  USER_CREATED: { label: 'Usuário criado', category: 'usuarios', tone: 'success' },
  USER_UPDATED: { label: 'Acessos atualizados', category: 'usuarios', tone: 'neutral' },
  USER_SUSPENDED: { label: 'Conta suspensa', category: 'usuarios', tone: 'warn' },
  USER_ACTIVATED: { label: 'Conta reativada', category: 'usuarios', tone: 'success' },
  PASSWORD_RESET: { label: 'Senha redefinida', category: 'usuarios', tone: 'warn' },
  PIN_CLEARED: { label: 'PIN removido', category: 'usuarios', tone: 'neutral' },
  SESSIONS_REVOKED: { label: 'Sessões encerradas', category: 'usuarios', tone: 'warn' },
  USER_DELETED: { label: 'Usuário apagado', category: 'usuarios', tone: 'danger' },
  LEDGER_CREATED: { label: 'Caderneta criada', category: 'cadernetas', tone: 'success' },
  LEDGER_UPDATED: { label: 'Caderneta editada', category: 'cadernetas', tone: 'neutral' },
  LEDGER_DELETED: { label: 'Caderneta excluída', category: 'cadernetas', tone: 'danger' },
  CONTRACT_TRANSFERRED: { label: 'Contrato transferido', category: 'cadernetas', tone: 'neutral' },
  FULL_BACKUP_RESTORED: { label: 'Backup v2 restaurado', category: 'backups', tone: 'warn' },
  PAYMENT_RECEIVED: { label: 'Pagamento recebido', category: 'operacional', tone: 'success' },
  PAYMENT_REVERSED: { label: 'Pagamento estornado', category: 'operacional', tone: 'warn' },
  CONTRACT_CREATED: { label: 'Contrato criado', category: 'operacional', tone: 'success' },
  CONTRACT_RENEGOTIATED: { label: 'Contrato renegociado', category: 'operacional', tone: 'warn' },
  CONTRACT_DELETED: { label: 'Contrato excluído', category: 'operacional', tone: 'danger' },
  CAPITAL_MOVEMENT_ADDED: { label: 'Movimento de capital', category: 'operacional', tone: 'neutral' },
  MANUAL_CASH_ADDED: { label: 'Lançamento no caixa', category: 'operacional', tone: 'success' },
  MANUAL_CASH_REMOVED: { label: 'Lançamento removido', category: 'operacional', tone: 'warn' },
  FINANCIAL_CONFIG_UPDATED: { label: 'Meta / Sócios atualizados', category: 'operacional', tone: 'neutral' },
};

export function getAuditActionCategory(action: string): Exclude<AuditCategoryFilter, 'todos'> {
  const mapped = AUDIT_ACTION_META[action];
  if (mapped) return mapped.category;
  if (action.includes('BACKUP')) return 'backups';
  if (
    action.includes('PAYMENT') ||
    action.includes('CONTRACT_CREATED') ||
    action.includes('CONTRACT_RENEGOTIATED') ||
    action.includes('CONTRACT_DELETED') ||
    action.includes('CAPITAL') ||
    action.includes('CASH') ||
    action.includes('FINANCIAL')
  ) {
    return 'operacional';
  }
  if (action.includes('LEDGER') || action.includes('CONTRACT')) return 'cadernetas';
  return 'usuarios';
}

export function formatAuditLogDetails(log: AuditLogItem): string {
  const d = log.details;
  if (!d) return '—';
  if (typeof d.note === 'string' && d.note.trim()) return d.note.trim();

  const parts: string[] = [];
  if (typeof d.ledgerName === 'string' && d.ledgerName.trim()) {
    parts.push(`Caderneta: ${d.ledgerName.trim()}`);
  } else if (typeof d.name === 'string' && d.name.trim()) {
    parts.push(`Caderneta: ${d.name.trim()}`);
  }
  if (typeof d.clienteNome === 'string' && d.clienteNome.trim()) {
    parts.push(`Cliente: ${d.clienteNome.trim()}`);
  }
  if (typeof d.descricao === 'string' && d.descricao.trim()) {
    parts.push(d.descricao.trim());
  }
  if (typeof d.competencia === 'string' && d.competencia.trim()) {
    parts.push(`Comp.: ${d.competencia.trim()}`);
  }
  if (typeof d.tipoMovimento === 'string' && d.tipoMovimento.trim()) {
    const movLabels: Record<string, string> = {
      inicial: 'Inicial',
      aporte: 'Emprestar mais',
      abatimento: 'Abatimento / Parcial',
      quitacao: 'Quitação',
    };
    parts.push(movLabels[d.tipoMovimento] ?? d.tipoMovimento);
  }
  if (typeof d.valorCents === 'number' && Number.isFinite(d.valorCents) && d.valorCents > 0) {
    parts.push(formatBRL(Math.round(d.valorCents)));
  }
  if (typeof d.formaPagamento === 'string' && d.formaPagamento.trim()) {
    parts.push(d.formaPagamento.trim());
  }
  if (typeof d.codigoComprovante === 'string' && d.codigoComprovante.trim()) {
    parts.push(`PIX/ID: ${d.codigoComprovante.trim()}`);
  }
  if (typeof d.metaMensalLucroCents === 'number' && typeof d.sociosAtivos === 'boolean') {
    if (d.metaMensalLucroCents > 0) {
      parts.push(`Meta: ${formatBRL(Math.round(d.metaMensalLucroCents))}`);
    }
    if (d.sociosAtivos) {
      parts.push(`Sócios ativos: ${Number(d.sociosCount ?? 0)}`);
    }
  }
  if (typeof d.sourceName === 'string' && typeof d.targetName === 'string') {
    parts.push(`De "${d.sourceName}" para "${d.targetName}"`);
  }
  if (typeof d.restoredCount === 'number') {
    parts.push(`${d.restoredCount} caderneta(s) restaurada(s)`);
  }
  if (d.fromRole && d.toRole && d.fromRole !== d.toRole) {
    parts.push(`Nível: ${String(d.fromRole)} -> ${String(d.toRole)}`);
  } else if (d.role || d.toRole) {
    parts.push(`Nível: ${String(d.toRole ?? d.role)}`);
  }
  if (d.fromStatus && d.toStatus && d.fromStatus !== d.toStatus) {
    parts.push(`Status: ${d.toStatus === 'suspended' ? 'Suspenso' : 'Ativo'}`);
  }
  if (typeof d.displayName === 'string' && d.displayName.trim()) {
    parts.push(`Nome: ${d.displayName.trim()}`);
  }
  if (typeof d.archived === 'boolean') {
    parts.push(d.archived ? 'Arquivada' : 'Reativada');
  }
  return parts.join(' • ') || '—';
}

export function filterAuditLogs(
  logs: AuditLogItem[],
  category: AuditCategoryFilter,
  searchTerm: string,
): AuditLogItem[] {
  const q = searchTerm.trim().toLowerCase();
  return logs.filter((log) => {
    if (category !== 'todos' && getAuditActionCategory(log.action) !== category) {
      return false;
    }
    if (!q) return true;
    const metaLabel = (AUDIT_ACTION_META[log.action]?.label ?? log.action).toLowerCase();
    const detailsText = formatAuditLogDetails(log).toLowerCase();
    return (
      log.actorUsername.toLowerCase().includes(q) ||
      log.targetUsername.toLowerCase().includes(q) ||
      metaLabel.includes(q) ||
      detailsText.includes(q)
    );
  });
}
