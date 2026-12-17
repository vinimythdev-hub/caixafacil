import { useState } from 'react';
import { FileText, Printer, TableProperties } from 'lucide-react';
import { getValorOriginalDivida, isDividaFixa } from '../domain/finance';
import { formatBRL, formatCompetenciaLabel, formatDateBR, formatPhoneBR, padDia } from '../domain/format';
import type { LinhaAgendaMes } from '../domain/types';
import { BrandLogo } from './BrandLogo';

type ModoImpressao = 'branco' | 'preenchida';
type OrientacaoPapel = 'portrait' | 'landscape';

interface PrintCenterViewProps {
  linhasMes: LinhaAgendaMes[];
  competencia: string;
  ledgerName?: string;
  canViewTotals?: boolean;
}

export function PrintCenterView({ linhasMes, competencia, ledgerName, canViewTotals = true }: PrintCenterViewProps) {
  const [modo, setModo] = useState<ModoImpressao>(linhasMes.length > 0 ? 'preenchida' : 'branco');
  const [orientacao, setOrientacao] = useState<OrientacaoPapel>('portrait');
  const [linhasBranco, setLinhasBranco] = useState(22);
  const [alturaEspacosa, setAlturaEspacosa] = useState(true);
  const [mostrarCapital, setMostrarCapital] = useState(true);
  const [apenasPendentes, setApenasPendentes] = useState(false);
  const [linhasExtras, setLinhasExtras] = useState(5);

  const compLabel = formatCompetenciaLabel(competencia);
  const hojeStr = formatDateBR(new Date().toISOString().slice(0, 10));

  const linhasFiltradas = apenasPendentes
    ? linhasMes.filter((l) => l.statusMes !== 'pago' && l.statusMes !== 'quitado')
    : linhasMes;

  const totalCapital = linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.valorEmprestado, 0);
  const totalJuros = linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.juroMensalValor, 0);
  const exibirColunaCapital = canViewTotals && mostrarCapital;

  const rowHeightMm = alturaEspacosa ? '10.5mm' : '8.5mm';

  return (
    <div className="space-y-5">
      {/* Regra dinâmica de orientação @page A4 */}
      <style>{`@media print { @page { size: A4 ${orientacao}; margin: 10mm; } }`}</style>

      {/* Barra de controles (oculta na impressão) */}
      <section
        aria-label="Configurações da impressão em papel"
        className="no-print rounded-xl border bg-white p-4 sm:p-5"
        style={{ borderColor: 'var(--p-border-strong)' }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
              Impressão de Tabela em Papel (A4)
            </h2>
            <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
              Escolha entre imprimir uma folha em branco para preencher à caneta ou a lista do mês para cobrança.
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="ui-transition inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
            style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
          >
            <Printer className="h-4 w-4" />
            Imprimir Agora (A4)
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t pt-4 md:grid-cols-2 lg:grid-cols-4" style={{ borderColor: 'var(--p-border)' }}>
          {/* Tipo de folha */}
          <div>
            <span className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
              Tipo de folha
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setModo('branco')}
                className="ui-transition inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: modo === 'branco' ? 'var(--p-action)' : 'var(--p-border-strong)',
                  backgroundColor: modo === 'branco' ? 'var(--p-surface)' : '#ffffff',
                  color: 'var(--p-ink-strong)',
                }}
              >
                <FileText className="h-3.5 w-3.5" />
                Em Branco
              </button>
              <button
                type="button"
                onClick={() => setModo('preenchida')}
                className="ui-transition inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: modo === 'preenchida' ? 'var(--p-action)' : 'var(--p-border-strong)',
                  backgroundColor: modo === 'preenchida' ? 'var(--p-surface)' : '#ffffff',
                  color: 'var(--p-ink-strong)',
                }}
              >
                <TableProperties className="h-3.5 w-3.5" />
                Com Clientes
              </button>
            </div>
          </div>

          {/* Orientação */}
          <div>
            <label htmlFor="print-orientacao" className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
              Orientação do papel
            </label>
            <select
              id="print-orientacao"
              value={orientacao}
              onChange={(e) => setOrientacao(e.target.value as OrientacaoPapel)}
              className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              <option value="portrait">A4 Retrato (Em pé)</option>
              <option value="landscape">A4 Paisagem (Deitado)</option>
            </select>
          </div>

          {modo === 'branco' ? (
            <>
              <div>
                <label htmlFor="print-qtd-linhas" className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
                  Linhas por folha
                </label>
                <select
                  id="print-qtd-linhas"
                  value={linhasBranco}
                  onChange={(e) => setLinhasBranco(Number(e.target.value))}
                  className="tabular-nums min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value={18}>18 linhas</option>
                  <option value={22}>22 linhas (Padrão)</option>
                  <option value={26}>26 linhas</option>
                  <option value={30}>30 linhas</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  <input
                    type="checkbox"
                    checked={alturaEspacosa}
                    onChange={(e) => setAlturaEspacosa(e.target.checked)}
                    className="h-4 w-4 accent-[#06525c]"
                  />
                  Linhas altas para escrever fácil
                </label>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="print-linhas-extras" className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
                  Linhas extras em branco
                </label>
                <select
                  id="print-linhas-extras"
                  value={linhasExtras}
                  onChange={(e) => setLinhasExtras(Number(e.target.value))}
                  className="tabular-nums min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value={0}>Nenhuma</option>
                  <option value={5}>5 linhas extras</option>
                  <option value={10}>10 linhas extras</option>
                </select>
              </div>
              <div className="flex flex-col justify-center gap-2">
                {canViewTotals && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    <input
                      type="checkbox"
                      checked={mostrarCapital}
                      onChange={(e) => setMostrarCapital(e.target.checked)}
                      className="h-4 w-4 accent-[#06525c]"
                    />
                    Mostrar coluna &ldquo;Emprestado&rdquo;
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  <input
                    type="checkbox"
                    checked={apenasPendentes}
                    onChange={(e) => setApenasPendentes(e.target.checked)}
                    className="h-4 w-4 accent-[#06525c]"
                  />
                  Somente quem falta pagar
                </label>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Folha A4 (pré-visualização na tela + impressão fiel no papel) */}
      <div className="overflow-x-auto pb-4">
        <div
          className="print-sheet-wrapper mx-auto rounded-lg border bg-white p-6 shadow-sm sm:p-8"
          style={{
            borderColor: 'var(--p-border-strong)',
            width: orientacao === 'landscape' ? '277mm' : '190mm',
            minWidth: orientacao === 'landscape' ? '920px' : '680px',
            color: '#111111',
          }}
        >
          {/* Cabeçalho da folha impressa */}
          <header className="mb-4 flex items-end justify-between border-b-2 border-[#111111] pb-2.5">
            <div className="flex items-center gap-2.5">
              <BrandLogo variant="mono" size="sm" />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-[#111111]">
                  CaixaFácil — {modo === 'branco' ? 'Folha de Controle Manual' : `Agenda de Cobrança (${compLabel})`}
                </h1>
                <p className="text-xs text-[#333333]">
                  {ledgerName ? `${ledgerName} • ` : ''}
                  {modo === 'branco'
                    ? 'Preencher com dia de vencimento, nome/referência, telefone e valores combinados.'
                    : `Emitido em ${hojeStr} • ${linhasFiltradas.length} ${linhasFiltradas.length === 1 ? 'cliente listado' : 'clientes listados'}`}
                </p>
              </div>
            </div>
            {modo === 'branco' ? (
              <div className="tabular-nums shrink-0 whitespace-nowrap text-right text-xs font-medium text-[#111111]">
                {ledgerName && <div className="font-bold">{ledgerName}</div>}
                <div>Mês / Ano: ______ / ________</div>
                <div className="mt-1">Folha nº: ______</div>
              </div>
            ) : (
              <div className="shrink-0 whitespace-nowrap text-right text-xs font-medium text-[#111111]">
                {ledgerName && <div className="font-bold">{ledgerName}</div>}
                <div>Competência: {compLabel}</div>
                <div className="mt-1">Folha de campo</div>
              </div>
            )}
          </header>

          {modo === 'branco' ? (
            <>
              <table className="print-table w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f0f0f0] text-left font-bold text-[#111111]">
                    <th className="w-8 border border-[#333333] px-1.5 py-2 text-center">#</th>
                    <th className="w-12 border border-[#333333] px-1.5 py-2 text-center">Dia</th>
                    <th className="border border-[#333333] px-2 py-2">Nome / Referência</th>
                    <th className="w-36 border border-[#333333] px-2 py-2">Telefone / WhatsApp</th>
                    <th className="w-28 border border-[#333333] px-2 py-2 text-right">Emprestado (R$)</th>
                    <th className="w-24 border border-[#333333] px-2 py-2 text-right">Juro/Mês (R$)</th>
                    <th className="w-28 border border-[#333333] px-2 py-2 text-center">Pago [ ] / Data</th>
                    <th className="w-32 border border-[#333333] px-2 py-2">Obs.</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: linhasBranco }, (_, idx) => (
                    <tr key={idx}>
                      <td
                        className="tabular-nums border border-[#333333] px-1.5 text-center text-[11px] text-[#555555]"
                        style={{ height: rowHeightMm }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="border border-[#333333] px-1.5" />
                      <td className="border border-[#333333] px-2" />
                      <td className="border border-[#333333] px-2" />
                      <td className="border border-[#333333] px-2" />
                      <td className="border border-[#333333] px-2" />
                      <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">[ &nbsp; ] ___/___</td>
                      <td className="border border-[#333333] px-2" />
                    </tr>
                  ))}
                </tbody>
              </table>

              <footer className="mt-4 grid grid-cols-3 gap-4 border-t border-[#111111] pt-3 text-xs font-semibold text-[#111111]">
                <div>Total Emprestado: R$ _________________</div>
                <div>Total Juros: R$ _________________</div>
                <div>Total Recebido: R$ _________________</div>
              </footer>
            </>
          ) : (
            <>
              <table className="print-table w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f0f0f0] text-left font-bold text-[#111111]">
                    <th className="w-12 border border-[#333333] px-1.5 py-2 text-center">Dia</th>
                    <th className="border border-[#333333] px-2 py-2">Nome / Referência</th>
                    <th className="w-36 border border-[#333333] px-2 py-2">Telefone / WhatsApp</th>
                    {exibirColunaCapital && <th className="w-28 border border-[#333333] px-2 py-2 text-right">Emprestado</th>}
                    <th className="w-24 border border-[#333333] px-2 py-2 text-right">Juro/Mês</th>
                    <th className="w-24 border border-[#333333] px-2 py-2 text-center">Pago</th>
                    <th className="w-24 border border-[#333333] px-2 py-2 text-center">Data Pgto</th>
                    <th className="w-32 border border-[#333333] px-2 py-2">Anotação</th>
                  </tr>
                </thead>
                <tbody>
                  {linhasFiltradas.map((linha) => {
                    const jaPago = linha.statusMes === 'pago' || linha.statusMes === 'quitado';
                    const fixa = isDividaFixa(linha.emprestimo);
                    const valorExibicao = fixa && linha.emprestimo.status === 'quitado'
                      ? getValorOriginalDivida(linha.emprestimo)
                      : linha.emprestimo.valorEmprestado;
                    return (
                      <tr key={linha.emprestimo.id}>
                        <td className="tabular-nums border border-[#333333] px-1.5 py-2 text-center font-bold">
                          {fixa
                            ? linha.emprestimo.dataVencimentoCombinada
                              ? padDia(Number(linha.emprestimo.dataVencimentoCombinada.slice(8, 10)))
                              : 'Livre'
                            : padDia(linha.emprestimo.diaVencimento)}
                        </td>
                        <td className="border border-[#333333] px-2 py-2">
                          <span className="font-semibold">{linha.cliente.nome}</span>
                          {linha.cliente.referencia ? (
                            <span className="ml-1 text-[11px] text-[#444444]">({linha.cliente.referencia})</span>
                          ) : null}
                        </td>
                        <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-2">
                          {linha.cliente.telefone ? formatPhoneBR(linha.cliente.telefone) : '—'}
                        </td>
                        {exibirColunaCapital && (
                          <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-2 text-right">
                            {formatBRL(valorExibicao)}
                          </td>
                        )}
                        <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-2 text-right font-semibold">
                          {fixa ? 'Sem juros (Quitar)' : formatBRL(linha.emprestimo.juroMensalValor)}
                        </td>
                        <td className="whitespace-nowrap border border-[#333333] px-2 py-2 text-center font-medium">
                          {jaPago ? '[ X ] Pago' : '[   ]'}
                        </td>
                        <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-2 text-center">
                          {linha.pagamentoMes ? formatDateBR(linha.pagamentoMes.dataPagamento) : '____/____'}
                        </td>
                        <td className="border border-[#333333] px-2 py-2" />
                      </tr>
                    );
                  })}

                  {Array.from({ length: linhasExtras }, (_, idx) => (
                    <tr key={`extra-${idx}`}>
                      <td className="border border-[#333333] px-1.5" style={{ height: '9mm' }} />
                      <td className="border border-[#333333] px-2" />
                      <td className="border border-[#333333] px-2" />
                      {exibirColunaCapital && <td className="border border-[#333333] px-2" />}
                      <td className="border border-[#333333] px-2" />
                      <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">[ &nbsp; ]</td>
                      <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">____/____</td>
                      <td className="border border-[#333333] px-2" />
                    </tr>
                  ))}
                </tbody>
              </table>

              <footer className="tabular-nums mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#111111] pt-3 text-xs font-bold text-[#111111]">
                <div className="flex flex-wrap gap-6">
                  {exibirColunaCapital && <span>Total Emprestado: {formatBRL(totalCapital)}</span>}
                  {canViewTotals && <span>Total Juros na Lista: {formatBRL(totalJuros)}</span>}
                </div>
                <span>Recebido na folha: R$ _________________</span>
              </footer>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
