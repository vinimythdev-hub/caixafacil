import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  getTotalPagoDividaFixa,
  getValorOriginalDivida,
  interpolarMensagemDividaFixa,
  interpolarMensagemWhatsApp,
  isDividaFixa,
} from '../domain/finance';
import {
  buildWhatsAppUrl,
  formatBRL,
  formatDateBR,
  formatPercent,
  formatPhoneBR,
  padDia,
} from '../domain/format';
import type { UserPermissions } from '../domain/api';
import type { LinhaAgendaMes, ResumoMes } from '../domain/types';
import { StatusBadge } from './StatusBadge';

export type FiltroStatusAgenda = 'todos' | 'atrasado' | 'vence_hoje' | 'a_vencer' | 'pago';

interface AgendaViewProps {
  linhasMes: LinhaAgendaMes[];
  resumoMes: ResumoMes;
  competencia: string;
  compLabel: string;
  qtdAtivos: number;
  totalEmprestimosCount: number;
  reservaCaixaLivre: number;
  whatsappTemplateLembrete: string;
  whatsappTemplateRecibo: string;
  busca: string;
  onChangeBusca: (value: string) => void;
  ocultarValoresEfetivo: boolean;
  effectivePermissions: UserPermissions;
  isAdmin: boolean;
  onOpenNovoEmprestimo: () => void;
  onOpenDetalhes: (emprestimoId: string) => void;
  onReceberJuro: (emprestimoId: string, competencia: string) => void;
  onCarregarExemplo: () => void;
}

function buildLinhaWhatsAppUrl(
  linha: LinhaAgendaMes,
  templateLembrete: string,
  templateRecibo: string,
  compLabel: string,
): string | null {
  const { emprestimo, cliente, pagamentoMes } = linha;
  const fixa = isDividaFixa(emprestimo);
  const valorOriginal = fixa ? getValorOriginalDivida(emprestimo) : emprestimo.valorEmprestado;
  const msg = fixa
    ? interpolarMensagemDividaFixa({
        nome: cliente.nome,
        restanteFormatado: formatBRL(emprestimo.valorEmprestado, false),
        valorPagoFormatado:
          emprestimo.status === 'quitado' ? formatBRL(valorOriginal, false) : undefined,
        dataCombinadaFormatada: emprestimo.dataVencimentoCombinada
          ? formatDateBR(emprestimo.dataVencimentoCombinada)
          : undefined,
        quitada: emprestimo.status === 'quitado',
      })
    : interpolarMensagemWhatsApp(pagamentoMes ? templateRecibo : templateLembrete, {
        nome: cliente.nome,
        dia: emprestimo.diaVencimento,
        juroFormatado: formatBRL(emprestimo.juroMensalValor, false),
        competenciaLabel: compLabel,
      });
  return buildWhatsAppUrl(cliente.telefone, msg);
}

export function AgendaView({
  linhasMes,
  resumoMes,
  competencia,
  compLabel,
  qtdAtivos,
  totalEmprestimosCount,
  reservaCaixaLivre,
  whatsappTemplateLembrete,
  whatsappTemplateRecibo,
  busca,
  onChangeBusca,
  ocultarValoresEfetivo,
  effectivePermissions,
  isAdmin,
  onOpenNovoEmprestimo,
  onOpenDetalhes,
  onReceberJuro,
  onCarregarExemplo,
}: AgendaViewProps) {
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusAgenda>('todos');

  const linhasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const termoDigitos = busca.replace(/\D/g, '');

    return linhasMes.filter((l) => {
      if (filtroStatus !== 'todos' && l.statusMes !== filtroStatus) {
        return false;
      }
      if (!termo) return true;
      const bateNome = l.cliente.nome.toLowerCase().includes(termo);
      const bateRef = (l.cliente.referencia ?? '').toLowerCase().includes(termo);
      const bateTel = termoDigitos.length >= 2 && l.cliente.telefone.includes(termoDigitos);
      return bateNome || bateRef || bateTel;
    });
  }, [linhasMes, busca, filtroStatus]);

  const totalFiltradoCapital = useMemo(
    () => linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.valorEmprestado, 0),
    [linhasFiltradas],
  );
  const totalFiltradoJuro = useMemo(
    () => linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.juroMensalValor, 0),
    [linhasFiltradas],
  );

  return (
    <div className="space-y-5">
      {/* Faixa de totais (grade 2x2 compacta no celular, 4 colunas no desktop) */}
      <section aria-label="Resumo financeiro do mês" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Total emprestado
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {formatBRL(resumoMes.totalEmprestadoAtivo, ocultarValoresEfetivo)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            {qtdAtivos} {qtdAtivos === 1 ? 'ativo' : 'ativos'}
            {reservaCaixaLivre > 0
              ? ` • Caixa: ${formatBRL(reservaCaixaLivre, ocultarValoresEfetivo)}`
              : ''}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Juros previstos
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {formatBRL(resumoMes.totalJurosPrevistos, ocultarValoresEfetivo)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            {compLabel}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Já recebido
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
            {formatBRL(resumoMes.totalJurosRecebidos, ocultarValoresEfetivo)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            {resumoMes.quantidadePagos} de {linhasMes.length} pagos
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Falta receber
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {formatBRL(resumoMes.totalJurosFaltaReceber, ocultarValoresEfetivo)}
          </p>
          <p
            className="tabular-nums mt-0.5 text-[11px] font-medium md:mt-1 md:text-xs"
            style={{ color: resumoMes.quantidadeAtrasados > 0 ? 'var(--p-danger-ink)' : 'var(--p-muted)' }}
          >
            {resumoMes.quantidadeAtrasados > 0
              ? `${resumoMes.quantidadeAtrasados} atrasado(s)`
              : resumoMes.quantidadeVenceHoje > 0
                ? `${resumoMes.quantidadeVenceHoje} vence hoje`
                : 'Nenhum atrasado'}
          </p>
        </div>
      </section>

      {/* Estado inicial quando não há nenhum empréstimo */}
      {totalEmprestimosCount === 0 ? (
        <section
          className="rounded-2xl border bg-white px-6 py-12 text-center"
          style={{ borderColor: 'var(--p-border-strong)' }}
        >
          <h1 className="text-xl font-bold" style={{ color: 'var(--p-ink-strong)' }}>
            Sua caderneta digital está pronta para usar
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm" style={{ color: 'var(--p-muted)' }}>
            Anote quem pegou emprestado, o número de telefone, o dia do vencimento e o juro por mês. O CaixaFácil soma tudo sozinho e avisa quem vence hoje.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {effectivePermissions.createLoan && (
              <button
                type="button"
                onClick={onOpenNovoEmprestimo}
                className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold sm:w-auto"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                <Plus className="h-4 w-4" />
                Cadastrar Primeiro Empréstimo
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={onCarregarExemplo}
                className="ui-transition inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white px-5 py-2.5 text-sm font-semibold hover:bg-[#ebf0ee] sm:w-auto"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Carregar Exemplo da Agenda (Para Testar)
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Barra de busca e filtros */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="no-scrollbar order-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:order-1 lg:flex-wrap lg:overflow-visible lg:pb-0"
              role="group"
              aria-label="Filtrar por situação"
            >
              {[
                { id: 'todos' as const, label: 'Todos', count: linhasMes.length },
                { id: 'atrasado' as const, label: 'Atrasados', count: linhasMes.filter((l) => l.statusMes === 'atrasado').length },
                { id: 'vence_hoje' as const, label: 'Vence hoje', count: linhasMes.filter((l) => l.statusMes === 'vence_hoje').length },
                { id: 'a_vencer' as const, label: 'A vencer', count: linhasMes.filter((l) => l.statusMes === 'a_vencer').length },
                { id: 'pago' as const, label: 'Pagos', count: linhasMes.filter((l) => l.statusMes === 'pago').length },
              ].map((f) => {
                const ativo = filtroStatus === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroStatus(f.id)}
                    className="ui-transition tabular-nums inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
                    style={{
                      borderColor: ativo ? 'var(--p-action)' : 'var(--p-border-strong)',
                      backgroundColor: ativo ? 'var(--p-action)' : '#ffffff',
                      color: ativo ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                    }}
                  >
                    <span>{f.label}</span>
                    <span className="opacity-80">({f.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="relative order-1 w-full lg:order-2 lg:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--p-muted)' }}
              />
              <input
                type="search"
                value={busca}
                onChange={(e) => onChangeBusca(e.target.value)}
                placeholder="Buscar nome, apelido ou telefone..."
                aria-label="Buscar na agenda do mês"
                className="min-h-11 w-full rounded-lg border bg-white py-2 pr-9 pl-9 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => onChangeBusca('')}
                  aria-label="Limpar busca"
                  className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md hover:bg-[#ebf0ee]"
                  style={{ color: 'var(--p-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Lista vazia após filtro */}
          {linhasFiltradas.length === 0 ? (
            <div
              className="rounded-xl border bg-white p-8 text-center"
              style={{ borderColor: 'var(--p-border)' }}
            >
              <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Nenhum cliente encontrado com esse filtro.
              </p>
              <button
                type="button"
                onClick={() => {
                  onChangeBusca('');
                  setFiltroStatus('todos');
                }}
                className="mt-3 min-h-10 rounded-lg border px-4 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
              >
                Mostrar todos do mês
              </button>
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div
                className="hidden overflow-hidden rounded-xl border bg-white md:block"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}>
                        <th className="w-16 px-4 py-3 text-center font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Dia
                        </th>
                        <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Cliente
                        </th>
                        <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Telefone / WhatsApp
                        </th>
                        <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Emprestado
                        </th>
                        <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Juro / Mês
                        </th>
                        <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Situação
                        </th>
                        <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhasFiltradas.map((linha) => {
                        const { emprestimo, cliente, statusMes, diasAtraso, pagamentoMes } = linha;
                        const fixa = isDividaFixa(emprestimo);
                        const valorOriginal = fixa ? getValorOriginalDivida(emprestimo) : emprestimo.valorEmprestado;
                        const totalPago = fixa ? getTotalPagoDividaFixa(emprestimo) : 0;
                        const waUrl = buildLinhaWhatsAppUrl(
                          linha,
                          whatsappTemplateLembrete,
                          whatsappTemplateRecibo,
                          compLabel,
                        );

                        return (
                          <tr
                            key={emprestimo.id}
                            className="ui-transition border-b last:border-b-0 hover:bg-[#f7f9f8]"
                            style={{ borderColor: 'var(--p-border)' }}
                          >
                            <td className="tabular-nums px-4 py-3 text-center">
                              <span
                                className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-sm font-bold"
                                style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-ink-strong)' }}
                              >
                                {fixa
                                  ? emprestimo.dataVencimentoCombinada
                                    ? padDia(Number(emprestimo.dataVencimentoCombinada.slice(8, 10)))
                                    : 'Livre'
                                  : padDia(emprestimo.diaVencimento)}
                              </span>
                            </td>

                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => onOpenDetalhes(emprestimo.id)}
                                className="text-left hover:underline"
                              >
                                <span className="block font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                  {cliente.nome}
                                </span>
                                {cliente.referencia && (
                                  <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                    {cliente.referencia}
                                  </span>
                                )}
                              </button>
                            </td>

                            <td className="tabular-nums px-4 py-3">
                              {cliente.telefone ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-sm" style={{ color: 'var(--p-ink)' }}>
                                    {formatPhoneBR(cliente.telefone)}
                                  </span>
                                  {waUrl && (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Abrir no WhatsApp"
                                      aria-label={`Conversar no WhatsApp com ${cliente.nome}`}
                                      className="ui-transition inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:bg-[#ebf0ee]"
                                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                                    >
                                      <MessageCircle className="h-4 w-4" />
                                    </a>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenDetalhes(emprestimo.id)}
                                  className="text-xs font-medium underline"
                                  style={{ color: 'var(--p-muted)' }}
                                >
                                  + Adicionar telefone
                                </button>
                              )}
                            </td>

                            <td className="tabular-nums px-4 py-3 text-right font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                              <div>
                                {fixa && emprestimo.status === 'quitado'
                                  ? formatBRL(valorOriginal, ocultarValoresEfetivo)
                                  : formatBRL(emprestimo.valorEmprestado, ocultarValoresEfetivo)}
                              </div>
                              {fixa && totalPago > 0 && emprestimo.status === 'ativo' && (
                                <div className="text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                  de {formatBRL(valorOriginal, ocultarValoresEfetivo)}
                                </div>
                              )}
                            </td>

                            <td className="tabular-nums px-4 py-3 text-right">
                              {fixa ? (
                                <div>
                                  <span
                                    className="inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                                    style={{
                                      backgroundColor: 'var(--p-surface)',
                                      borderColor: 'var(--p-border-strong)',
                                      color: 'var(--p-ink-strong)',
                                    }}
                                  >
                                    Sem juros
                                  </span>
                                  <div className="mt-0.5 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                    {emprestimo.dataVencimentoCombinada
                                      ? formatDateBR(emprestimo.dataVencimentoCombinada)
                                      : 'Quitação direta'}
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                                    {formatBRL(emprestimo.juroMensalValor, ocultarValoresEfetivo)}
                                  </div>
                                  <div className="text-xs" style={{ color: 'var(--p-muted)' }}>
                                    {formatPercent(emprestimo.taxaMensalPercent)}/mês
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <StatusBadge status={statusMes} diasAtraso={diasAtraso} />
                              {pagamentoMes && (
                                <div className="tabular-nums mt-0.5 text-[11px]" style={{ color: 'var(--p-muted)' }}>
                                  {formatDateBR(pagamentoMes.dataPagamento)} • {pagamentoMes.formaPagamento}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {fixa ? (
                                  (effectivePermissions.receiveInterest || effectivePermissions.editCapital) &&
                                  emprestimo.status === 'ativo' && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenDetalhes(emprestimo.id)}
                                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Quitar / Abater
                                    </button>
                                  )
                                ) : (
                                  effectivePermissions.receiveInterest &&
                                  statusMes !== 'pago' &&
                                  emprestimo.status === 'ativo' && (
                                    <button
                                      type="button"
                                      onClick={() => onReceberJuro(emprestimo.id, competencia)}
                                      className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                                      style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Receber Juro
                                    </button>
                                  )
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenDetalhes(emprestimo.id)}
                                  className="ui-transition min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                                >
                                  Detalhes
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border-strong)' }}>
                        <td colSpan={3} className="px-4 py-3 text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                          Totais da lista ({linhasFiltradas.length}{' '}
                          {linhasFiltradas.length === 1 ? 'registro' : 'registros'})
                        </td>
                        <td className="tabular-nums px-4 py-3 text-right text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                          {formatBRL(totalFiltradoCapital, ocultarValoresEfetivo)}
                        </td>
                        <td className="tabular-nums px-4 py-3 text-right text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                          {formatBRL(totalFiltradoJuro, ocultarValoresEfetivo)}
                        </td>
                        <td colSpan={2} className="px-4 py-3" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Cards Mobile (390px - 767px) */}
              <div className="space-y-3 md:hidden">
                {linhasFiltradas.map((linha) => {
                  const { emprestimo, cliente, statusMes, diasAtraso } = linha;
                  const fixa = isDividaFixa(emprestimo);
                  const valorOriginal = fixa ? getValorOriginalDivida(emprestimo) : emprestimo.valorEmprestado;
                  const waUrl = buildLinhaWhatsAppUrl(
                    linha,
                    whatsappTemplateLembrete,
                    whatsappTemplateRecibo,
                    compLabel,
                  );

                  return (
                    <article
                      key={emprestimo.id}
                      className="rounded-xl border bg-white p-4"
                      style={{ borderColor: 'var(--p-border-strong)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="tabular-nums inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold"
                            style={{ backgroundColor: 'var(--p-surface)', color: 'var(--p-ink-strong)' }}
                          >
                            {fixa
                              ? emprestimo.dataVencimentoCombinada
                                ? padDia(Number(emprestimo.dataVencimentoCombinada.slice(8, 10)))
                                : 'Livre'
                              : padDia(emprestimo.diaVencimento)}
                          </span>
                          <div>
                            <h3 className="text-base font-bold leading-tight" style={{ color: 'var(--p-ink-strong)' }}>
                              {cliente.nome}
                            </h3>
                            {cliente.referencia && (
                              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                                {cliente.referencia}
                              </p>
                            )}
                          </div>
                        </div>
                        <StatusBadge status={statusMes} diasAtraso={diasAtraso} />
                      </div>

                      <div className="mt-3 flex items-center gap-1.5 text-sm" style={{ color: 'var(--p-ink)' }}>
                        <Phone className="h-3.5 w-3.5" style={{ color: 'var(--p-muted)' }} />
                        <span className="tabular-nums">
                          {cliente.telefone ? formatPhoneBR(cliente.telefone) : 'Sem telefone'}
                        </span>
                      </div>

                      <div
                        className="tabular-nums mt-3 grid grid-cols-2 gap-2 rounded-lg border p-3"
                        style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                      >
                        <div>
                          <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                            {fixa ? 'Falta quitar' : 'Emprestado'}
                          </span>
                          <strong className="text-base" style={{ color: 'var(--p-ink-strong)' }}>
                            {fixa && emprestimo.status === 'quitado'
                              ? formatBRL(valorOriginal, ocultarValoresEfetivo)
                              : formatBRL(emprestimo.valorEmprestado, ocultarValoresEfetivo)}
                          </strong>
                        </div>
                        <div>
                          {fixa ? (
                            <>
                              <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                Modalidade
                              </span>
                              <strong className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
                                Sem juros
                              </strong>
                            </>
                          ) : (
                            <>
                              <span className="block text-xs" style={{ color: 'var(--p-muted)' }}>
                                Juro/Mês ({formatPercent(emprestimo.taxaMensalPercent)})
                              </span>
                              <strong className="text-base" style={{ color: 'var(--p-ink-strong)' }}>
                                {formatBRL(emprestimo.juroMensalValor, ocultarValoresEfetivo)}
                              </strong>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
                            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink)' }}
                          >
                            <MessageCircle className="h-4 w-4" />
                            WhatsApp
                          </a>
                        )}
                        {fixa ? (
                          (effectivePermissions.receiveInterest || effectivePermissions.editCapital) &&
                          emprestimo.status === 'ativo' && (
                            <button
                              type="button"
                              onClick={() => onOpenDetalhes(emprestimo.id)}
                              className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
                              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Quitar
                            </button>
                          )
                        ) : (
                          effectivePermissions.receiveInterest &&
                          statusMes !== 'pago' &&
                          emprestimo.status === 'ativo' && (
                            <button
                              type="button"
                              onClick={() => onReceberJuro(emprestimo.id, competencia)}
                              className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold"
                              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Receber
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDetalhes(emprestimo.id)}
                          className="ui-transition inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold"
                          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                        >
                          Detalhes
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
