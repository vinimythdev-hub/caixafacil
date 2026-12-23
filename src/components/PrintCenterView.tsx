import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Maximize2, MoveHorizontal, Printer, TableProperties } from 'lucide-react';
import {
  getValorOriginalDivida,
  isDividaFixa,
  ordenarLinhasAgenda,
  type OrdenacaoAgenda,
} from '../domain/finance';
import { formatBRL, formatCompetenciaLabel, formatDateBR, formatPhoneBR, padDia } from '../domain/format';
import type { LinhaAgendaMes } from '../domain/types';
import { BrandLogo } from './BrandLogo';

type ModoImpressao = 'branco' | 'preenchida';
type OrientacaoPapel = 'portrait' | 'landscape';
type FaixaDiasImpressao = 'todos' | '1-15' | '16-31';

const PRINT_PREFS_KEY = 'caixafacil:print-prefs:v1';

interface PrintPrefs {
  modo: ModoImpressao;
  orientacao: OrientacaoPapel;
  linhasBranco: number;
  alturaEspacosa: boolean;
  mostrarCapital: boolean;
  mostrarTelefone: boolean;
  apenasPendentes: boolean;
  ordenacao: OrdenacaoAgenda;
  faixaDias: FaixaDiasImpressao;
  linhasExtras: number;
  ajustarMobile: boolean;
}

function loadPrintPrefs(hasClientes: boolean): PrintPrefs {
  const defaults: PrintPrefs = {
    modo: hasClientes ? 'preenchida' : 'branco',
    orientacao: 'portrait',
    linhasBranco: 22,
    alturaEspacosa: true,
    mostrarCapital: true,
    mostrarTelefone: true,
    apenasPendentes: false,
    ordenacao: 'dia',
    faixaDias: 'todos',
    linhasExtras: 5,
    ajustarMobile: true,
  };
  try {
    const raw = localStorage.getItem(PRINT_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PrintPrefs>;
    return {
      modo: parsed.modo === 'branco' || parsed.modo === 'preenchida' ? parsed.modo : defaults.modo,
      orientacao: parsed.orientacao === 'portrait' || parsed.orientacao === 'landscape' ? parsed.orientacao : defaults.orientacao,
      linhasBranco: [18, 22, 26, 30].includes(Number(parsed.linhasBranco)) ? Number(parsed.linhasBranco) : defaults.linhasBranco,
      alturaEspacosa: typeof parsed.alturaEspacosa === 'boolean' ? parsed.alturaEspacosa : defaults.alturaEspacosa,
      mostrarCapital: typeof parsed.mostrarCapital === 'boolean' ? parsed.mostrarCapital : defaults.mostrarCapital,
      mostrarTelefone: typeof parsed.mostrarTelefone === 'boolean' ? parsed.mostrarTelefone : defaults.mostrarTelefone,
      apenasPendentes: typeof parsed.apenasPendentes === 'boolean' ? parsed.apenasPendentes : defaults.apenasPendentes,
      ordenacao: parsed.ordenacao === 'urgencia' || parsed.ordenacao === 'dia' ? parsed.ordenacao : defaults.ordenacao,
      faixaDias: parsed.faixaDias === '1-15' || parsed.faixaDias === '16-31' || parsed.faixaDias === 'todos' ? parsed.faixaDias : defaults.faixaDias,
      linhasExtras: [0, 5, 10].includes(Number(parsed.linhasExtras)) ? Number(parsed.linhasExtras) : defaults.linhasExtras,
      ajustarMobile: typeof parsed.ajustarMobile === 'boolean' ? parsed.ajustarMobile : defaults.ajustarMobile,
    };
  } catch {
    return defaults;
  }
}

interface PrintCenterViewProps {
  linhasMes: LinhaAgendaMes[];
  competencia: string;
  ledgerName?: string;
  canViewTotals?: boolean;
}

export function PrintCenterView({ linhasMes, competencia, ledgerName, canViewTotals = true }: PrintCenterViewProps) {
  const initialPrefs = useMemo(() => loadPrintPrefs(linhasMes.length > 0), []);
  const [modo, setModo] = useState<ModoImpressao>(initialPrefs.modo);
  const [orientacao, setOrientacao] = useState<OrientacaoPapel>(initialPrefs.orientacao);
  const [linhasBranco, setLinhasBranco] = useState(initialPrefs.linhasBranco);
  const [alturaEspacosa, setAlturaEspacosa] = useState(initialPrefs.alturaEspacosa);
  const [mostrarCapital, setMostrarCapital] = useState(initialPrefs.mostrarCapital);
  const [mostrarTelefone, setMostrarTelefone] = useState(initialPrefs.mostrarTelefone);
  const [apenasPendentes, setApenasPendentes] = useState(initialPrefs.apenasPendentes);
  const [ordenacao, setOrdenacao] = useState<OrdenacaoAgenda>(initialPrefs.ordenacao);
  const [faixaDias, setFaixaDias] = useState<FaixaDiasImpressao>(initialPrefs.faixaDias);
  const [linhasExtras, setLinhasExtras] = useState(initialPrefs.linhasExtras);
  const [ajustarMobile, setAjustarMobile] = useState(initialPrefs.ajustarMobile);

  const previewContainerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [mobileScale, setMobileScale] = useState(1);
  const [sheetNaturalHeight, setSheetNaturalHeight] = useState<number | null>(null);

  useEffect(() => {
    try {
      const prefs: PrintPrefs = {
        modo,
        orientacao,
        linhasBranco,
        alturaEspacosa,
        mostrarCapital,
        mostrarTelefone,
        apenasPendentes,
        ordenacao,
        faixaDias,
        linhasExtras,
        ajustarMobile,
      };
      localStorage.setItem(PRINT_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignora erro de armazenamento local
    }
  }, [
    modo,
    orientacao,
    linhasBranco,
    alturaEspacosa,
    mostrarCapital,
    mostrarTelefone,
    apenasPendentes,
    ordenacao,
    faixaDias,
    linhasExtras,
    ajustarMobile,
  ]);

  const compLabel = formatCompetenciaLabel(competencia);
  const hojeStr = formatDateBR(new Date().toISOString().slice(0, 10));

  const linhasFiltradas = useMemo(() => {
    const base = linhasMes.filter((l) => {
      if (apenasPendentes && (l.statusMes === 'pago' || l.statusMes === 'quitado')) {
        return false;
      }
      if (faixaDias !== 'todos') {
        const fixa = isDividaFixa(l.emprestimo);
        const diaEfetivo =
          fixa && l.emprestimo.dataVencimentoCombinada
            ? Number(l.emprestimo.dataVencimentoCombinada.slice(8, 10))
            : l.emprestimo.diaVencimento;
        if (faixaDias === '1-15' && diaEfetivo > 15) return false;
        if (faixaDias === '16-31' && diaEfetivo < 16) return false;
      }
      return true;
    });
    return ordenarLinhasAgenda(base, ordenacao);
  }, [linhasMes, apenasPendentes, faixaDias, ordenacao]);

  const totalCapital = useMemo(
    () => linhasFiltradas.reduce((acc, l) => acc + l.emprestimo.valorEmprestado, 0),
    [linhasFiltradas],
  );

  const { totalJurosJaPagos, totalJurosFaltaReceber } = useMemo(() => {
    let pagos = 0;
    let falta = 0;
    for (const l of linhasFiltradas) {
      if (isDividaFixa(l.emprestimo)) continue;
      if (l.pagamentoMes) {
        pagos += l.pagamentoMes.valorPago;
      } else if (l.emprestimo.status === 'ativo') {
        falta += l.emprestimo.juroMensalValor;
      }
    }
    return { totalJurosJaPagos: pagos, totalJurosFaltaReceber: falta };
  }, [linhasFiltradas]);

  const temDividaFixaNaLista = useMemo(
    () => linhasFiltradas.some((l) => isDividaFixa(l.emprestimo)),
    [linhasFiltradas],
  );

  const exibirColunaCapital = canViewTotals && mostrarCapital;
  const colapsarDataPagamento = apenasPendentes;
  const rowMm = alturaEspacosa ? 10.5 : 8.5;
  const rowHeightMm = `${rowMm}mm`;

  const estimatedPages = useMemo(() => {
    const totalRows = modo === 'branco' ? linhasBranco : linhasFiltradas.length + linhasExtras;
    const usablePageMm = orientacao === 'landscape' ? 190 : 277;
    const firstPageBodyMm = usablePageMm - 46;
    const nextPageBodyMm = usablePageMm - 20;
    const rowsPage1 = Math.max(1, Math.floor(firstPageBodyMm / rowMm));
    if (totalRows <= rowsPage1) return 1;
    const rowsPerNextPage = Math.max(1, Math.floor(nextPageBodyMm / rowMm));
    return 1 + Math.ceil((totalRows - rowsPage1) / rowsPerNextPage);
  }, [modo, linhasBranco, linhasFiltradas.length, linhasExtras, orientacao, rowMm]);

  // Mede largura disponível em telas pequenas para ajustar a prévia A4 sem scroll horizontal
  useEffect(() => {
    const updateScale = () => {
      const container = previewContainerRef.current;
      const sheet = sheetRef.current;
      if (!container || !sheet) return;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      if (!isMobile || !ajustarMobile) {
        setMobileScale(1);
        setSheetNaturalHeight(null);
        return;
      }
      const targetWidthPx = orientacao === 'landscape' ? 1047 : 718;
      const availableWidth = container.clientWidth;
      const nextScale = availableWidth > 0 ? Math.min(1, availableWidth / targetWidthPx) : 1;
      setMobileScale(nextScale);
      setSheetNaturalHeight(sheet.offsetHeight || null);
    };

    updateScale();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null;
    if (ro && previewContainerRef.current) ro.observe(previewContainerRef.current);
    if (ro && sheetRef.current) ro.observe(sheetRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [ajustarMobile, orientacao, modo, linhasBranco, linhasFiltradas.length, linhasExtras, alturaEspacosa, exibirColunaCapital, mostrarTelefone]);

  const applyPreset = (preset: 'urgente' | 'completo' | 'branco') => {
    if (preset === 'urgente') {
      setModo('preenchida');
      setApenasPendentes(true);
      setOrdenacao('urgencia');
      setFaixaDias('todos');
      setOrientacao('portrait');
      return;
    }
    if (preset === 'completo') {
      setModo('preenchida');
      setApenasPendentes(false);
      setOrdenacao('dia');
      setFaixaDias('todos');
      return;
    }
    setModo('branco');
    setLinhasBranco(22);
    setAlturaEspacosa(true);
    setOrientacao('portrait');
  };

  const isUrgentePreset = modo === 'preenchida' && apenasPendentes && ordenacao === 'urgencia' && faixaDias === 'todos';
  const isCompletoPreset = modo === 'preenchida' && !apenasPendentes && ordenacao === 'dia' && faixaDias === 'todos';
  const isBrancoPreset = modo === 'branco' && linhasBranco === 22 && alturaEspacosa && orientacao === 'portrait';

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
              Escolha um modelo pronto ou personalize a folha em branco e a lista de cobrança do mês.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              role="status"
              className="tabular-nums inline-flex min-h-10 items-center rounded-lg border px-3 py-1.5 text-xs font-semibold"
              style={
                estimatedPages > 1
                  ? {
                      backgroundColor: 'var(--p-warn-bg)',
                      borderColor: 'var(--p-warn-border)',
                      color: 'var(--p-warn-ink)',
                    }
                  : {
                      backgroundColor: 'var(--p-surface)',
                      borderColor: 'var(--p-border)',
                      color: 'var(--p-ink-strong)',
                    }
              }
            >
              Estimativa: {estimatedPages} {estimatedPages === 1 ? 'folha A4' : 'folhas A4'}
            </span>

            <button
              type="button"
              onClick={() => window.print()}
              className="ui-transition inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold active:scale-[0.98]"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimir Agora (A4)
            </button>
          </div>
        </div>

        {/* Presets rápidos de 1 clique */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5" style={{ borderColor: 'var(--p-border)' }}>
          <span className="mr-1 text-xs font-semibold" style={{ color: 'var(--p-muted)' }}>
            Modelos rápidos:
          </span>
          <button
            type="button"
            onClick={() => applyPreset('urgente')}
            className="ui-transition min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
            style={{
              borderColor: isUrgentePreset ? 'var(--p-action)' : 'var(--p-border-strong)',
              backgroundColor: isUrgentePreset ? 'var(--p-surface)' : '#ffffff',
              color: 'var(--p-ink-strong)',
            }}
          >
            Cobrança Urgente (Hoje)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('completo')}
            className="ui-transition min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
            style={{
              borderColor: isCompletoPreset ? 'var(--p-action)' : 'var(--p-border-strong)',
              backgroundColor: isCompletoPreset ? 'var(--p-surface)' : '#ffffff',
              color: 'var(--p-ink-strong)',
            }}
          >
            Lista Completa do Mês
          </button>
          <button
            type="button"
            onClick={() => applyPreset('branco')}
            className="ui-transition min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
            style={{
              borderColor: isBrancoPreset ? 'var(--p-action)' : 'var(--p-border-strong)',
              backgroundColor: isBrancoPreset ? 'var(--p-surface)' : '#ffffff',
              color: 'var(--p-ink-strong)',
            }}
          >
            Folha em Branco Padrão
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
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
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
                <TableProperties className="h-3.5 w-3.5" aria-hidden="true" />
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
                  Linhas altas (10,5mm) para caneta
                </label>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="print-ordenacao" className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
                  Ordem da lista
                </label>
                <select
                  id="print-ordenacao"
                  value={ordenacao}
                  onChange={(e) => setOrdenacao(e.target.value as OrdenacaoAgenda)}
                  className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value="dia">Por dia (01–31)</option>
                  <option value="urgencia">Urgência (atrasados primeiro)</option>
                </select>
              </div>

              <div>
                <label htmlFor="print-faixa-dias" className="mb-1.5 block text-[13px] font-medium" style={{ color: 'var(--p-muted)' }}>
                  Período do mês
                </label>
                <select
                  id="print-faixa-dias"
                  value={faixaDias}
                  onChange={(e) => setFaixaDias(e.target.value as FaixaDiasImpressao)}
                  className="min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value="todos">Todos os dias</option>
                  <option value="1-15">1ª quinzena (Dia 01–15)</option>
                  <option value="16-31">2ª quinzena (Dia 16–31)</option>
                </select>
              </div>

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

              <div className="flex flex-col justify-center gap-2 lg:col-span-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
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
                      checked={mostrarTelefone}
                      onChange={(e) => setMostrarTelefone(e.target.checked)}
                      className="h-4 w-4 accent-[#06525c]"
                    />
                    Mostrar telefone
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    <input
                      type="checkbox"
                      checked={apenasPendentes}
                      onChange={(e) => setApenasPendentes(e.target.checked)}
                      className="h-4 w-4 accent-[#06525c]"
                    />
                    Somente quem falta pagar
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                    <input
                      type="checkbox"
                      checked={alturaEspacosa}
                      onChange={(e) => setAlturaEspacosa(e.target.checked)}
                      className="h-4 w-4 accent-[#06525c]"
                    />
                    Linhas altas (10,5mm) para caneta
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Controle de escala apenas no celular (< 768px) */}
      <div className="no-print flex items-center justify-between gap-2 md:hidden">
        <span className="text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
          Pré-visualização A4
        </span>
        <button
          type="button"
          onClick={() => setAjustarMobile((v) => !v)}
          className="ui-transition inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold active:scale-[0.98]"
          style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
        >
          {ajustarMobile ? <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{ajustarMobile ? 'Tamanho real (arrastar)' : 'Ajustar folha à tela'}</span>
        </button>
      </div>

      {/* Folha A4 (pré-visualização na tela + impressão fiel no papel) */}
      <div ref={previewContainerRef} className={ajustarMobile ? 'overflow-x-hidden pb-4 md:overflow-x-auto' : 'overflow-x-auto pb-4'}>
        <div
          className="print-scale-outer"
          style={
            mobileScale < 1 && sheetNaturalHeight
              ? { height: `${Math.ceil(sheetNaturalHeight * mobileScale)}px`, overflow: 'hidden' }
              : undefined
          }
        >
          <div
            ref={sheetRef}
            className="print-sheet-wrapper mx-auto rounded-lg border bg-white p-6 shadow-sm sm:p-8"
            style={{
              borderColor: 'var(--p-border-strong)',
              width: orientacao === 'landscape' ? '277mm' : '190mm',
              minWidth: orientacao === 'landscape' ? '920px' : '680px',
              color: '#111111',
              ...(mobileScale < 1
                ? {
                    margin: 0,
                    transform: `scale(${mobileScale})`,
                    transformOrigin: 'top left',
                  }
                : undefined),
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
                      : `Emitido em ${hojeStr} • ${linhasFiltradas.length} ${linhasFiltradas.length === 1 ? 'cliente listado' : 'clientes listados'}${faixaDias !== 'todos' ? ` • Dias ${faixaDias}` : ''}`}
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
                  <div className="mt-1">{apenasPendentes ? 'Roteiro de cobrança' : 'Folha de campo'}</div>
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
                      {mostrarTelefone && <th className="w-36 border border-[#333333] px-2 py-2">Telefone / WhatsApp</th>}
                      {exibirColunaCapital && <th className="w-28 border border-[#333333] px-2 py-2 text-right">Emprestado</th>}
                      <th className="w-28 border border-[#333333] px-2 py-2 text-right">
                        {temDividaFixaNaLista ? 'Juro / Saldo' : 'Juro/Mês'}
                      </th>
                      {colapsarDataPagamento ? (
                        <th className="w-28 border border-[#333333] px-2 py-2 text-center">Pago [ ] / Data</th>
                      ) : (
                        <>
                          <th className="w-24 border border-[#333333] px-2 py-2 text-center">Pago</th>
                          <th className="w-24 border border-[#333333] px-2 py-2 text-center">Data Pgto</th>
                        </>
                      )}
                      <th className="border border-[#333333] px-2 py-2">Anotação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhasFiltradas.map((linha) => {
                      const jaPago = linha.statusMes === 'pago' || linha.statusMes === 'quitado';
                      const fixa = isDividaFixa(linha.emprestimo);
                      const valorExibicao = fixa && linha.emprestimo.status === 'quitado'
                        ? getValorOriginalDivida(linha.emprestimo)
                        : linha.emprestimo.valorEmprestado;

                      const statusCelula = jaPago
                        ? '[ X ] Pago'
                        : linha.statusMes === 'atrasado'
                          ? `[   ] ! ${linha.diasAtraso}d`
                          : linha.statusMes === 'vence_hoje'
                            ? '[   ] Hoje'
                            : '[   ]';

                      return (
                        <tr key={linha.emprestimo.id}>
                          <td
                            className="tabular-nums border border-[#333333] px-1.5 py-1.5 text-center font-bold"
                            style={{ height: rowHeightMm }}
                          >
                            {fixa
                              ? linha.emprestimo.dataVencimentoCombinada
                                ? padDia(Number(linha.emprestimo.dataVencimentoCombinada.slice(8, 10)))
                                : 'Livre'
                              : padDia(linha.emprestimo.diaVencimento)}
                          </td>
                          <td className="border border-[#333333] px-2 py-1.5">
                            <span className="font-semibold">{linha.cliente.nome}</span>
                            {linha.cliente.referencia ? (
                              <span className="ml-1 text-[11px] text-[#444444]">({linha.cliente.referencia})</span>
                            ) : null}
                          </td>
                          {mostrarTelefone && (
                            <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5">
                              {linha.cliente.telefone ? formatPhoneBR(linha.cliente.telefone) : '—'}
                            </td>
                          )}
                          {exibirColunaCapital && (
                            <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5 text-right">
                              {formatBRL(valorExibicao)}
                            </td>
                          )}
                          <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5 text-right font-semibold">
                            {fixa ? (
                              <div className="leading-tight">
                                <div>Sem juros</div>
                                {linha.emprestimo.dataVencimentoCombinada && (
                                  <div className="text-[10px] font-normal text-[#444444]">
                                    Prazo {formatDateBR(linha.emprestimo.dataVencimentoCombinada)}
                                  </div>
                                )}
                                {!exibirColunaCapital && (
                                  <div className="text-[10px] font-bold text-[#111111]">
                                    Saldo: {formatBRL(valorExibicao)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              formatBRL(linha.emprestimo.juroMensalValor)
                            )}
                          </td>
                          {colapsarDataPagamento ? (
                            <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5 text-center font-medium">
                              {linha.statusMes === 'atrasado'
                                ? `[   ] ! ${linha.diasAtraso}d • ___/___`
                                : linha.statusMes === 'vence_hoje'
                                  ? '[   ] Hoje • ___/___'
                                  : '[   ] ___/___'}
                            </td>
                          ) : (
                            <>
                              <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5 text-center font-medium">
                                {statusCelula}
                              </td>
                              <td className="tabular-nums whitespace-nowrap border border-[#333333] px-2 py-1.5 text-center">
                                {linha.pagamentoMes ? formatDateBR(linha.pagamentoMes.dataPagamento) : '____/____'}
                              </td>
                            </>
                          )}
                          <td className="border border-[#333333] px-2 py-1.5" />
                        </tr>
                      );
                    })}

                    {Array.from({ length: linhasExtras }, (_, idx) => (
                      <tr key={`extra-${idx}`}>
                        <td className="border border-[#333333] px-1.5" style={{ height: rowHeightMm }} />
                        <td className="border border-[#333333] px-2" />
                        {mostrarTelefone && <td className="border border-[#333333] px-2" />}
                        {exibirColunaCapital && <td className="border border-[#333333] px-2" />}
                        <td className="border border-[#333333] px-2" />
                        {colapsarDataPagamento ? (
                          <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">[ &nbsp; ] ___/___</td>
                        ) : (
                          <>
                            <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">[ &nbsp; ]</td>
                            <td className="whitespace-nowrap border border-[#333333] px-2 text-center text-[#555555]">____/____</td>
                          </>
                        )}
                        <td className="border border-[#333333] px-2" />
                      </tr>
                    ))}
                  </tbody>
                </table>

                <footer className="tabular-nums mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#111111] pt-3 text-xs font-bold text-[#111111]">
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    {exibirColunaCapital && <span>Emprestado na lista: {formatBRL(totalCapital)}</span>}
                    {canViewTotals && totalJurosJaPagos > 0 && (
                      <span>Juros já pagos: {formatBRL(totalJurosJaPagos)}</span>
                    )}
                    {canViewTotals && (
                      <span>Falta receber na lista: {formatBRL(totalJurosFaltaReceber)}</span>
                    )}
                  </div>
                  <span>Recebido na folha: R$ _________________</span>
                </footer>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
