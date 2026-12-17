import { describe, expect, it } from 'vitest';
import { applyOfflineActionToData, flushOfflineQueue, type OfflineQueuedAction } from './offlineQueue';
import type { CaixaFacilData } from './types';

function makeBaseData(): CaixaFacilData {
  return {
    version: 1,
    reservaCaixaLivre: 0,
    whatsappTemplateLembrete: 'Lembrete',
    whatsappTemplateRecibo: 'Recibo',
    clientes: [
      { id: 'c1', nome: 'Luciana', telefone: '11999991111', criadoEm: '2026-12-01T10:00:00.000Z' },
    ],
    emprestimos: [
      {
        id: 'e1',
        clienteId: 'c1',
        diaVencimento: 10,
        valorEmprestado: 500000,
        juroMensalValor: 100000,
        taxaMensalPercent: 20,
        dataInicio: '2026-12-01',
        status: 'ativo',
        pagamentosJuros: [],
        movimentosCapital: [
          {
            id: 'mov-ini',
            tipo: 'inicial',
            data: '2026-12-01',
            valorMovimento: 500000,
            capitalAntes: 0,
            capitalDepois: 500000,
            juroMensalAntes: 0,
            juroMensalDepois: 100000,
          },
        ],
      },
    ],
  };
}

describe('offlineQueue', () => {
  it('aplica ações idempotentes sem duplicar pagamentos em retry', () => {
    const base = makeBaseData();
    const action: OfflineQueuedAction = {
      clientMutationId: 'mut-1',
      ledgerId: 'cad-1',
      createdAt: '2026-12-16T12:00:00.000Z',
      type: 'receive_interest',
      payload: {
        emprestimoId: 'e1',
        competencia: '2026-12',
        pgId: 'pg-off-1',
        formaPagamento: 'Pix',
        valorPagoCents: 100000,
        dataPagamento: '2026-12-16',
        codigoComprovante: 'E555999000',
      },
    };

    const first = applyOfflineActionToData(base, action);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.alreadyApplied).toBe(false);
      expect(first.data.emprestimos[0].pagamentosJuros).toHaveLength(1);
      expect(first.data.emprestimos[0].pagamentosJuros[0].codigoComprovante).toBe('E555999000');

      const second = applyOfflineActionToData(first.data, action);
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.alreadyApplied).toBe(true);
        expect(second.data.emprestimos[0].pagamentosJuros).toHaveLength(1);
      }
    }
  });

  it('reaplica fila sobre revisão mais recente e retenta conflito 409', async () => {
    let remoteData = makeBaseData();
    let remoteRev = 3;
    let firstSaveAttempt = true;

    const queue: OfflineQueuedAction[] = [
      {
        clientMutationId: 'mut-1',
        ledgerId: 'cad-1',
        createdAt: '2026-12-16T12:00:00.000Z',
        type: 'receive_interest',
        payload: {
          emprestimoId: 'e1',
          competencia: '2026-12',
          pgId: 'pg-off-1',
          formaPagamento: 'Pix',
          valorPagoCents: 100000,
          dataPagamento: '2026-12-16',
        },
      },
      {
        clientMutationId: 'mut-2',
        ledgerId: 'cad-1',
        createdAt: '2026-12-16T12:05:00.000Z',
        type: 'manual_cash',
        payload: {
          movId: 'cx-off-1',
          tipo: 'entrada',
          categoria: 'reforco_caixa',
          data: '2026-12-16',
          valorCents: 50000,
          descricao: 'Reforço na rua',
          criadoEm: '2026-12-16T12:05:00.000Z',
        },
      },
    ];

    const res = await flushOfflineQueue({
      actions: queue,
      fetchLatest: async () => ({ data: remoteData, revision: remoteRev }),
      saveLatest: async (nextData, expectedRevision) => {
        if (firstSaveAttempt) {
          firstSaveAttempt = false;
          remoteRev = 4; // Simula outro dispositivo salvando antes
          const conflictErr = new Error('CONFLICT') as Error & { status: number };
          conflictErr.status = 409;
          throw conflictErr;
        }
        expect(expectedRevision).toBe(remoteRev);
        remoteData = nextData;
        remoteRev += 1;
        return { revision: remoteRev };
      },
    });

    expect(res.pausedReason).toBeNull();
    expect(res.conflicts).toHaveLength(0);
    expect(res.syncedCount).toBe(2);
    expect(res.remaining).toHaveLength(0);
    expect(remoteData.emprestimos[0].pagamentosJuros).toHaveLength(1);
    expect(remoteData.movimentosCaixa).toHaveLength(1);
  });

  it('pausa fila em 401 sem descartar pendências e reporta conflito de competência já paga', async () => {
    const base = makeBaseData();
    const queue: OfflineQueuedAction[] = [
      {
        clientMutationId: 'mut-1',
        ledgerId: 'cad-1',
        createdAt: '2026-12-16T12:00:00.000Z',
        type: 'receive_interest',
        payload: {
          emprestimoId: 'e1',
          competencia: '2026-12',
          pgId: 'pg-off-a',
          formaPagamento: 'Pix',
          dataPagamento: '2026-12-16',
        },
      },
    ];

    // Simula competência já paga por outro operador no servidor
    const remotePaid: CaixaFacilData = {
      ...base,
      emprestimos: [
        {
          ...base.emprestimos[0],
          pagamentosJuros: [
            {
              id: 'pg-other',
              competencia: '2026-12',
              valorPago: 100000,
              dataPagamento: '2026-12-16',
              formaPagamento: 'Dinheiro',
            },
          ],
        },
      ],
    };

    const conflictRes = await flushOfflineQueue({
      actions: queue,
      fetchLatest: async () => ({ data: remotePaid, revision: 2 }),
      saveLatest: async () => ({ revision: 3 }),
    });
    expect(conflictRes.conflicts).toHaveLength(1);
    expect(conflictRes.conflicts[0].reason).toContain('já foi paga');

    // Simula sessão expirada (401): fila intacta
    const authRes = await flushOfflineQueue({
      actions: queue,
      fetchLatest: async () => {
        const err = new Error('401') as Error & { status: number };
        err.status = 401;
        throw err;
      },
      saveLatest: async () => ({ revision: 2 }),
    });
    expect(authRes.pausedReason).toBe('auth');
    expect(authRes.remaining).toHaveLength(1);
  });
});
