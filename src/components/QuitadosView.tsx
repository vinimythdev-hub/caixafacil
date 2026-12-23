import { Phone } from 'lucide-react';
import { getValorQuitadoExibicao, isDividaFixa } from '../domain/finance';
import { formatBRL, formatDateBR, formatPhoneBR, padDia } from '../domain/format';
import type { Cliente, Emprestimo } from '../domain/types';

interface QuitadosViewProps {
  emprestimos: Emprestimo[];
  clientes: Cliente[];
  ocultarValores: boolean;
  onAbrirEmprestimo: (emprestimoId: string) => void;
}

export function QuitadosView({ emprestimos, clientes, ocultarValores, onAbrirEmprestimo }: QuitadosViewProps) {
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const quitados = emprestimos
    .filter((e) => e.status === 'quitado')
    .sort((a, b) => (b.dataQuitacao ?? '').localeCompare(a.dataQuitacao ?? ''));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
          Empréstimos Quitados
        </h2>
        <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
          Contratos encerrados mantidos para consulta do histórico de pagamentos.
        </p>
      </div>

      {quitados.length === 0 ? (
        <div
          className="rounded-xl border p-8 text-center"
          style={{ backgroundColor: 'var(--p-card)', borderColor: 'var(--p-border)' }}
        >
          <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
            Nenhum empréstimo quitado até o momento.
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--p-muted)' }}>
            Quando um cliente devolver todo o valor emprestado, clique em &ldquo;Detalhes&rdquo; e depois em &ldquo;Quitar Tudo&rdquo;.
          </p>
        </div>
      ) : (
        <>
          {/* Tabela Desktop */}
          <div className="hidden overflow-hidden rounded-xl border bg-white md:block" style={{ borderColor: 'var(--p-border-strong)' }}>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Cliente</th>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Telefone</th>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Início</th>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Quitado em</th>
                    <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Recebido / Quitado</th>
                    <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {quitados.map((emp) => {
                    const cli = clientePorId.get(emp.clienteId);
                    const fixa = isDividaFixa(emp);
                    const totalJurosPagos = emp.pagamentosJuros.reduce((acc, p) => acc + p.valorPago, 0);
                    const valorQuitadoFixa = fixa ? getValorQuitadoExibicao(emp) : 0;
                    return (
                      <tr key={emp.id} className="ui-transition border-b last:border-b-0 hover:bg-[#f7f9f8]" style={{ borderColor: 'var(--p-border)' }}>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                            <span>{cli?.nome ?? 'Cliente'}</span>
                            {fixa && (
                              <span
                                className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                                style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                              >
                                Sem juros
                              </span>
                            )}
                          </div>
                          <div className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                            {cli?.referencia ? `${cli.referencia} • ` : ''}
                            {fixa
                              ? emp.dataVencimentoCombinada
                                ? `Prazo ${formatDateBR(emp.dataVencimentoCombinada)}`
                                : 'Quitação direta'
                              : `Dia ${padDia(emp.diaVencimento)}`}
                          </div>
                        </td>
                        <td className="tabular-nums px-4 py-3" style={{ color: 'var(--p-ink)' }}>
                          {cli?.telefone ? formatPhoneBR(cli.telefone) : '—'}
                        </td>
                        <td className="tabular-nums px-4 py-3" style={{ color: 'var(--p-muted)' }}>
                          {formatDateBR(emp.dataInicio)}
                        </td>
                        <td className="tabular-nums px-4 py-3 font-medium" style={{ color: 'var(--p-success-ink)' }}>
                          {emp.dataQuitacao ? formatDateBR(emp.dataQuitacao) : '—'}
                        </td>
                        <td className="tabular-nums px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          {fixa ? (
                            <div>
                              <div>{formatBRL(valorQuitadoFixa, ocultarValores)}</div>
                              <div className="text-[11px] font-normal" style={{ color: 'var(--p-muted)' }}>
                                Dívida quitada
                              </div>
                            </div>
                          ) : (
                            formatBRL(totalJurosPagos, ocultarValores)
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onAbrirEmprestimo(emp.id)}
                            className="ui-transition min-h-10 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                          >
                            Ver Histórico
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards Mobile (< 768px) */}
          <div className="space-y-3 md:hidden">
            {quitados.map((emp) => {
              const cli = clientePorId.get(emp.clienteId);
              const fixa = isDividaFixa(emp);
              const totalJurosPagos = emp.pagamentosJuros.reduce((acc, p) => acc + p.valorPago, 0);
              const valorQuitadoFixa = fixa ? getValorQuitadoExibicao(emp) : 0;

              return (
                <article
                  key={emp.id}
                  className="rounded-xl border bg-white p-4"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-base font-bold leading-tight" style={{ color: 'var(--p-ink-strong)' }}>
                          {cli?.nome ?? 'Cliente'}
                        </h3>
                        {fixa && (
                          <span
                            className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                            style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                          >
                            Sem juros
                          </span>
                        )}
                      </div>
                      <p className="tabular-nums mt-0.5 text-xs" style={{ color: 'var(--p-muted)' }}>
                        {cli?.referencia ? `${cli.referencia} • ` : ''}
                        {fixa
                          ? emp.dataVencimentoCombinada
                            ? `Prazo ${formatDateBR(emp.dataVencimentoCombinada)}`
                            : 'Quitação direta'
                          : `Dia ${padDia(emp.diaVencimento)}`}
                      </p>
                    </div>
                    <span
                      className="shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--p-surface)',
                        borderColor: 'var(--p-border)',
                        color: 'var(--p-ink)',
                      }}
                    >
                      Quitado
                    </span>
                  </div>

                  {cli?.telefone && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-sm" style={{ color: 'var(--p-ink)' }}>
                      <Phone className="h-3.5 w-3.5" style={{ color: 'var(--p-muted)' }} aria-hidden="true" />
                      <span className="tabular-nums">{formatPhoneBR(cli.telefone)}</span>
                    </div>
                  )}

                  <div
                    className="tabular-nums mt-3 grid grid-cols-2 gap-2 rounded-lg border p-3"
                    style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                  >
                    <div>
                      <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                        Quitado em
                      </span>
                      <strong className="text-sm" style={{ color: 'var(--p-success-ink)' }}>
                        {emp.dataQuitacao ? formatDateBR(emp.dataQuitacao) : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                        {fixa ? 'Dívida quitada' : 'Juros recebidos'}
                      </span>
                      <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                        {formatBRL(fixa ? valorQuitadoFixa : totalJurosPagos, ocultarValores)}
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAbrirEmprestimo(emp.id)}
                    className="ui-transition mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-[#ebf0ee] active:scale-[0.98]"
                    style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                  >
                    Ver Histórico
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
