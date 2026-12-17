import { describe, expect, it } from 'vitest';
import type { AuditLogItem } from './api';
import {
  filterAuditLogs,
  formatAuditLogDetails,
  getAuditActionCategory,
} from './adminHelpers';

const SAMPLE_LOGS: AuditLogItem[] = [
  {
    id: 1,
    actorUsername: 'admin',
    action: 'USER_CREATED',
    targetUsername: 'joao',
    details: { toRole: 'user', displayName: 'João Cobrador' },
    createdAt: '2026-12-16T10:00:00.000Z',
  },
  {
    id: 2,
    actorUsername: 'admin',
    action: 'CONTRACT_TRANSFERRED',
    targetUsername: 'cad-joao',
    details: { clienteNome: 'Luciana Silva', sourceName: 'Principal', targetName: 'Caderneta João' },
    createdAt: '2026-12-16T11:00:00.000Z',
  },
  {
    id: 3,
    actorUsername: 'admin',
    action: 'FULL_BACKUP_RESTORED',
    targetUsername: 'sistema',
    details: { restoredCount: 3 },
    createdAt: '2026-12-16T12:00:00.000Z',
  },
];

describe('Admin helpers — classificação, formatação e filtro de auditoria', () => {
  it('classifica corretamente as ações de auditoria por categoria', () => {
    expect(getAuditActionCategory('USER_CREATED')).toBe('usuarios');
    expect(getAuditActionCategory('CONTRACT_TRANSFERRED')).toBe('cadernetas');
    expect(getAuditActionCategory('LEDGER_UPDATED')).toBe('cadernetas');
    expect(getAuditActionCategory('FULL_BACKUP_RESTORED')).toBe('backups');
  });

  it('formata detalhes humanos legíveis de usuários, transferências e backups', () => {
    expect(formatAuditLogDetails(SAMPLE_LOGS[0])).toContain('Nível: user');
    expect(formatAuditLogDetails(SAMPLE_LOGS[0])).toContain('Nome: João Cobrador');
    expect(formatAuditLogDetails(SAMPLE_LOGS[1])).toContain('Cliente: Luciana Silva');
    expect(formatAuditLogDetails(SAMPLE_LOGS[1])).toContain('De "Principal" para "Caderneta João"');
    expect(formatAuditLogDetails(SAMPLE_LOGS[2])).toBe('3 caderneta(s) restaurada(s)');
  });

  it('filtra logs por categoria e termo de busca', () => {
    expect(filterAuditLogs(SAMPLE_LOGS, 'todos', '')).toHaveLength(3);
    expect(filterAuditLogs(SAMPLE_LOGS, 'cadernetas', '')).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_LOGS, 'backups', '')).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_LOGS, 'todos', 'luciana')).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_LOGS, 'usuarios', 'luciana')).toHaveLength(0);
  });
});
