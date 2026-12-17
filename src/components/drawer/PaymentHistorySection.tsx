import { ReceiptText, RotateCcw } from 'lucide-react';
import { formatBRL, formatCompetenciaLabel, formatDateBR } from '../../domain/format';
import type { ReceiptData } from '../../domain/receipt';
import type { Cliente, Emprestimo, MovimentoCapital } from '../../domain/types';

interface PaymentHistorySectionProps {
  emprestimo: Emprestimo;
  cliente: Cliente;
  fixa: boolean;
  ledgerName?: string;
  ocultarValores: boolean;
  podeEstornarUltimoMov: boolean;
  ultimoMovimentoDivida?: MovimentoCapital;
  buildMovReceipt: (mov: MovimentoCapital) => ReceiptData | null;
  onOpenReceipt?: (receipt: ReceiptData) => void;
  onEstornarMovimentoDividaFixa?: (emprestimoId: string, movimentoId: string) => void;
}

export function PaymentHistorySection({
  emprestimo,
  cliente,
  fixa,
  ledgerName,
  ocultarValores,
  podeEstornarUltimoMov,
  ultimoMovimentoDivida,
  buildMovReceipt,
  onOpenReceipt,
  onEstornarMovimentoDividaFixa,
}: PaymentHistorySectionProps) {
  return (
    <section aria-label="Histórico do contrato" className="space-y-3 border-t pt-5" style={{ borderColor: 'var(--p-border)' }}>
      <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
        Histórico de Movimentações e Juros
      </h3>

      {emprestimo.movimentosCapital.length === 0 && emprestimo.pagamentosJuros.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
          Nenhuma movimentação registrada ainda.
        </p>
      ) : (
        <div className="space-y-2 text-xs">
          {[...emprestimo.movimentosCapital]
            .reverse()
            .map((mov) => {
              const labels = fixa
                ? {
                    inicial: 'Dívida inicial (sem juros)',
                    aporte: 'Acréscimo na dívida (+)',
                    abatimento: 'Pagamento parcial (-)',
                    quitacao: 'Quitação total da dívida',
                  }
                : {
                    inicial: 'Empréstimo inicial',
                    aporte: 'Emprestou mais (+)',
                    abatimento: 'Abateu capital (-)',
                    quitacao: 'Quitação total',
                  };
              const isLastReversible =
                podeEstornarUltimoMov && ultimoMovimentoDivida?.id === mov.id;
              const movReceipt = onOpenReceipt ? buildMovReceipt(mov) : null;
              return (
                <div
                  key={mov.id}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                >
                  <div>
                    <span className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      {labels[mov.tipo]}
                    </span>
                    <span className="tabular-nums ml-2" style={{ color: 'var(--p-muted)' }}>
                      {formatDateBR(mov.data)}
                    </span>
                    {mov.observacao && <p style={{ color: 'var(--p-muted)' }}>{mov.observacao}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="tabular-nums text-right">
                      <div className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                        {formatBRL(mov.valorMovimento, ocultarValores)}
                      </div>
                      <div style={{ color: 'var(--p-muted)' }}>Saldo: {formatBRL(mov.capitalDepois, ocultarValores)}</div>
                    </div>
                    {movReceipt && onOpenReceipt && (
                      <button
                        type="button"
                        title="Ver comprovante deste pagamento"
                        onClick={() => onOpenReceipt(movReceipt)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border bg-white px-2 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        <span>Recibo</span>
                      </button>
                    )}
                    {isLastReversible && (
                      <button
                        type="button"
                        title="Desfazer este pagamento"
                        onClick={() => onEstornarMovimentoDividaFixa?.(emprestimo.id, mov.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white hover:bg-[#fee2e2]"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-danger-ink)' }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {[...emprestimo.pagamentosJuros]
            .reverse()
            .map((pg) => (
              <div
                key={pg.id}
                className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                style={{ backgroundColor: '#ffffff', borderColor: 'var(--p-success-border)' }}
              >
                <div>
                  <span className="font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                    Juro pago ({formatCompetenciaLabel(pg.competencia)})
                  </span>
                  <span className="tabular-nums ml-2" style={{ color: 'var(--p-muted)' }}>
                    em {formatDateBR(pg.dataPagamento)} • {pg.formaPagamento}
                    {pg.codigoComprovante ? ` • ID: ${pg.codigoComprovante}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="tabular-nums font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                    {formatBRL(pg.valorPago, ocultarValores)}
                  </div>
                  {onOpenReceipt && (
                    <button
                      type="button"
                      title="Ver comprovante deste pagamento"
                      onClick={() =>
                        onOpenReceipt({
                          id: pg.id,
                          tipo: 'juro_mensal',
                          ledgerName,
                          emprestimoId: emprestimo.id,
                          competencia: pg.competencia,
                          clienteNome: cliente.nome,
                          clienteTelefone: cliente.telefone,
                          valorPagoCents: pg.valorPago,
                          diaVencimento: emprestimo.diaVencimento,
                          competenciaLabel: formatCompetenciaLabel(pg.competencia),
                          dataPagamentoISO: pg.dataPagamento,
                          formaPagamento: pg.formaPagamento,
                        })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-md border bg-white px-2 text-[11px] font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      <ReceiptText className="h-3.5 w-3.5" />
                      <span>Recibo</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
