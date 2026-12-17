import { describe, expect, it } from 'vitest';
import { montarAgendaMes } from './finance';
import { createSampleData } from './sampleData';
import { buildAgendaCSV, escapeCsvCell, parseBackupJSON } from './storage';

describe('Backup, CSV e Dados de Exemplo', () => {
  it('gera dados de exemplo consistentes e exporta CSV válido', () => {
    const refDate = new Date(2026, 2, 15);
    const sample = createSampleData(refDate);
    expect(sample.clientes).toHaveLength(5);
    expect(sample.emprestimos).toHaveLength(5);

    const agenda = montarAgendaMes(sample.emprestimos, sample.clientes, '2026-03', '2026-03-15');
    expect(agenda.some((l) => l.statusMes === 'pago')).toBe(true);
    expect(agenda.some((l) => l.statusMes === 'atrasado')).toBe(true);
    expect(agenda.some((l) => l.statusMes === 'vence_hoje')).toBe(true);
    expect(agenda.some((l) => l.statusMes === 'a_vencer')).toBe(true);

    const csv = buildAgendaCSV(agenda, '2026-03');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Dia Vencimento";"Cliente";"Referencia"');
    expect(csv).toContain('"Denilso (Exemplo)"');
  });

  it('neutraliza fórmulas no escapeCsvCell para prevenir CSV injection', () => {
    expect(escapeCsvCell('=1+1')).toBe('"\'=1+1"');
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
    expect(escapeCsvCell('-cmd|calc')).toBe('"\'-cmd|calc"');
    expect(escapeCsvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');
    expect(escapeCsvCell('  =HYPERLINK()')).toBe('"\'  =HYPERLINK()"');
    expect(escapeCsvCell('\t=1')).toBe('"\'\t=1"');
    expect(escapeCsvCell('Luciana')).toBe('"Luciana"');
  });

  it('valida estritamente o esquema do backup JSON e remove pinHash legado', () => {
    const sample = createSampleData(new Date(2026, 2, 15));
    const jsonWithLegacyPin = JSON.stringify({ ...sample, pinHash: 'hash-legado' });
    const restored = parseBackupJSON(jsonWithLegacyPin);
    expect(restored.clientes).toHaveLength(5);
    expect(restored.emprestimos).toHaveLength(5);
    expect('pinHash' in restored).toBe(false);

    expect(() => parseBackupJSON('{"foo": 123}')).toThrow();
    expect(() => parseBackupJSON('nao-json')).toThrow();
    expect(() =>
      parseBackupJSON(JSON.stringify({ clientes: [{ id: '1' }], emprestimos: [] })),
    ).toThrow();
    expect(() =>
      parseBackupJSON(
        JSON.stringify({
          clientes: [],
          emprestimos: [{ id: 'e1', clienteId: 'c1', diaVencimento: 99 }],
        }),
      ),
    ).toThrow();
  });
});
