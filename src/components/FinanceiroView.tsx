import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  calcularDistribuicaoSocios,
  calcularPrevisaoMes,
  getTodayISO,
  montarFluxoCaixa,
} from '../domain/finance';
import { formatBRL, formatBRLPlain, formatCompetenciaLabel, formatDateBR, parseBRLToCents } from '../domain/format';
import { buildFluxoCaixaCSV, createId, downloadTextFile } from '../domain/storage';
import type {
  CaixaFacilData,
  CategoriaCaixaAvulso,
  MovimentoCaixaAvulso,
  SocioCaderneta,
  TipoMovimentoCaixa,
} from '../domain/types';

interface FinanceiroViewProps {
  data: CaixaFacilData;
  competencia: string;
  ocultarValores: boolean;
  canEditCapital: boolean;
  canEditConfig: boolean;
  onAdicionarMovimentoCaixa: (payload: Omit<MovimentoCaixaAvulso, 'id' | 'criadoEm'>) => void;
  onRemoverMovimentoCaixa: (id: string) => void;
  onAtualizarMetaMensal: (metaCents: number) => void;
  onAtualizarSociosConfig: (sociosAtivos: boolean, socios: SocioCaderneta[]) => void;
  onAbrirEmprestimo: (emprestimoId: string) => void;
}

type PeriodoFiltro = 'mes' | '30d' | 'tudo';
type TipoFiltro = 'todos' | 'entradas' | 'saidas' | 'manual';

export function FinanceiroView({
  data,
  competencia,
  ocultarValores,
  canEditCapital,
  canEditConfig,
  onAdicionarMovimentoCaixa,
  onRemoverMovimentoCaixa,
  onAtualizarMetaMensal,
  onAtualizarSociosConfig,
  onAbrirEmprestimo,
}: FinanceiroViewProps) {
  const [periodo, setPeriodo] = useState<PeriodoFiltro>('mes');
  const [tipoFiltro, setTipoFiltro] = useState<TipoFiltro>('todos');
  const [busca, setBusca] = useState('');

  const [formAberto, setFormAberto] = useState(false);
  const [tipoManual, setTipoManual] = useState<TipoMovimentoCaixa>('entrada');
  const [categoriaManual, setCategoriaManual] = useState<CategoriaCaixaAvulso>('reforco_caixa');
  const [socioManualId, setSocioManualId] = useState<string>('');
  const [valorInput, setValorInput] = useState('');
  const [dataManual, setDataManual] = useState(getTodayISO());
  const [descManual, setDescManual] = useState('');
  const [erroForm, setErroForm] = useState('');

  const [metaFormOpen, setMetaFormOpen] = useState(false);
  const [metaInput, setMetaInput] = useState('');
  const [erroMeta, setErroMeta] = useState('');

  const [socioFormOpen, setSocioFormOpen] = useState(false);
  const [socioNome, setSocioNome] = useState('');
  const [socioCapitalInput, setSocioCapitalInput] = useState('');
  const [socioPctInput, setSocioPctInput] = useState('');
  const [erroSocio, setErroSocio] = useState('');

  const compLabel = formatCompetenciaLabel(competencia);
  const hojeISO = getTodayISO();

  const fluxo = useMemo(
    () =>
      montarFluxoCaixa(data, {
        periodo,
        competencia,
        hojeISO,
        tipoFiltro,
        busca,
      }),
    [data, periodo, competencia, hojeISO, tipoFiltro, busca],
  );

  const previsaoMes = useMemo(
    () => calcularPrevisaoMes(data, competencia, hojeISO),
    [data, competencia, hojeISO],
  );

  const movimentosPeriodo = useMemo(() => {
    const manualIds = new Set(fluxo.itens.filter((i) => i.movimentoManualId).map((i) => i.movimentoManualId!));
    if (busca.trim() || tipoFiltro !== 'todos') {
      // Para divisão de sócios usamos todos os movimentos manuais dentro do mesmo período selecionado
      const allInPeriod = montarFluxoCaixa(data, { periodo, competencia, hojeISO, tipoFiltro: 'manual' });
      const idsPeriod = new Set(allInPeriod.itens.map((i) => i.movimentoManualId).filter(Boolean));
      return (data.movimentosCaixa ?? []).filter((m) => idsPeriod.has(m.id));
    }
    return (data.movimentosCaixa ?? []).filter((m) => manualIds.has(m.id));
  }, [data, fluxo.itens, periodo, competencia, hojeISO, busca, tipoFiltro]);

  const distribuicaoSocios = useMemo(
    () => calcularDistribuicaoSocios(data.socios, fluxo, movimentosPeriodo),
    [data.socios, fluxo, movimentosPeriodo],
  );

  const sociosList = data.socios ?? [];
  const sociosAtivosList = sociosList.filter((s) => s.ativo);

  const handleOpenForm = (preset?: {
    tipo: TipoMovimentoCaixa;
    categoria: CategoriaCaixaAvulso;
    socioId?: string;
    valorCents?: number;
    descricao?: string;
  }) => {
    setErroForm('');
    setTipoManual(preset?.tipo ?? 'entrada');
    setCategoriaManual(preset?.categoria ?? 'reforco_caixa');
    setSocioManualId(preset?.socioId ?? '');
    setValorInput(preset?.valorCents && preset.valorCents > 0 ? formatBRLPlain(preset.valorCents) : '');
    setDataManual(hojeISO);
    setDescManual(preset?.descricao ?? '');
    setFormAberto(true);
  };

  const handleChangeTipoManual = (nextTipo: TipoMovimentoCaixa) => {
    setTipoManual(nextTipo);
    setCategoriaManual(nextTipo === 'entrada' ? 'reforco_caixa' : 'retirada_lucro');
    setSocioManualId('');
  };

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    setErroForm('');
    const cents = parseBRLToCents(valorInput);
    if (cents <= 0) {
      setErroForm('Informe o valor em reais maior que zero.');
      return;
    }
    if (!descManual.trim()) {
      setErroForm('Informe uma descrição curta para este lançamento.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataManual)) {
      setErroForm('Informe uma data válida.');
      return;
    }

    onAdicionarMovimentoCaixa({
      tipo: tipoManual,
      categoria: categoriaManual,
      data: dataManual,
      valorCents: cents,
      descricao: descManual.trim(),
      ...(socioManualId ? { socioId: socioManualId } : {}),
    });
    setFormAberto(false);
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    setErroMeta('');
    const trimmed = metaInput.trim();
    if (!trimmed) {
      onAtualizarMetaMensal(0);
      setMetaFormOpen(false);
      return;
    }
    const cents = parseBRLToCents(trimmed);
    if (cents <= 0) {
      setErroMeta('Informe uma meta em reais maior que zero ou limpe para remover.');
      return;
    }
    onAtualizarMetaMensal(cents);
    setMetaFormOpen(false);
  };

  const handleAddSocio = (e: React.FormEvent) => {
    e.preventDefault();
    setErroSocio('');
    const nome = socioNome.trim();
    if (!nome) {
      setErroSocio('Informe o nome do sócio ou investidor.');
      return;
    }
    const capitalCents = socioCapitalInput.trim() ? parseBRLToCents(socioCapitalInput) : 0;
    const pctNum = socioPctInput.trim()
      ? Number(socioPctInput.trim().replace(',', '.'))
      : undefined;
    if (pctNum !== undefined && (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100)) {
      setErroSocio('Percentual deve estar entre 0% e 100%.');
      return;
    }
    const novo: SocioCaderneta = {
      id: createId('soc'),
      nome,
      capitalAportadoCents: Math.max(0, capitalCents),
      ...(pctNum !== undefined ? { percentualLucroOverride: Number(pctNum.toFixed(2)) } : {}),
      ativo: true,
      criadoEm: new Date().toISOString(),
    };
    onAtualizarSociosConfig(true, [...sociosList, novo]);
    setSocioNome('');
    setSocioCapitalInput('');
    setSocioPctInput('');
    setSocioFormOpen(false);
  };

  const handleExportCSV = () => {
    const csv = buildFluxoCaixaCSV(fluxo.itens);
    const suffix = periodo === 'mes' ? competencia : periodo;
    downloadTextFile(`caixafacil-extrato-${suffix}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e controles de período */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--p-ink-strong)' }}>
            Controle Financeiro e Fluxo de Caixa
          </h1>
          <p className="text-sm" style={{ color: 'var(--p-muted)' }}>
            Entradas, saídas de empréstimos, lucros realizados e lançamentos avulsos de caixa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={fluxo.itens.length === 0}
            className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-[#ebf0ee] disabled:opacity-50"
            style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
          >
            <Download className="h-4 w-4" />
            <span>Exportar Extrato (.csv)</span>
          </button>

          {canEditCapital && (
            <button
              type="button"
              onClick={() => handleOpenForm()}
              className="ui-transition inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold active:scale-[0.98]"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              <Plus className="h-4 w-4" />
              <span>Lançar no Caixa</span>
            </button>
          )}
        </div>
      </div>

      {/* Seletor de Período */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Período do extrato financeiro">
        {(
          [
            { id: 'mes', label: compLabel },
            { id: '30d', label: 'Últimos 30 dias' },
            { id: 'tudo', label: 'Todo o Histórico' },
          ] as { id: PeriodoFiltro; label: string }[]
        ).map((p) => {
          const active = periodo === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodo(p.id)}
              className="ui-transition min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
              style={{
                borderColor: active ? 'var(--p-action)' : 'var(--p-border-strong)',
                backgroundColor: active ? 'var(--p-action)' : '#ffffff',
                color: active ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* 4 KPIs do Fluxo de Caixa */}
      <section aria-label="Resumo financeiro do período" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-3.5 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Total que entrou (+)
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
            {formatBRL(fluxo.totalEntradasCents, ocultarValores)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Capital retornado: {formatBRL(fluxo.capitalRetornadoCents, ocultarValores)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3.5 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Saiu emprestado (-)
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-ink-strong)' }}>
            {formatBRL(fluxo.capitalEmprestadoPeriodoCents, ocultarValores)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Outras saídas: {formatBRL(fluxo.despesasERetiradasCents, ocultarValores)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3.5 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Juros / Lucro recebido
          </span>
          <p className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl" style={{ color: 'var(--p-success-ink)' }}>
            {formatBRL(fluxo.jurosRecebidosCents, ocultarValores)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Reforços no caixa: {formatBRL(fluxo.reforcosCaixaCents, ocultarValores)}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3.5 md:p-4" style={{ borderColor: 'var(--p-border)' }}>
          <span className="text-xs font-medium md:text-[13px]" style={{ color: 'var(--p-muted)' }}>
            Saldo do período
          </span>
          <p
            className="tabular-nums mt-1 text-lg font-bold md:mt-1.5 md:text-2xl"
            style={{ color: fluxo.saldoPeriodoCents >= 0 ? 'var(--p-success-ink)' : 'var(--p-danger-ink)' }}
          >
            {fluxo.saldoPeriodoCents < 0 ? '-' : ''}
            {formatBRL(Math.abs(fluxo.saldoPeriodoCents), ocultarValores)}
          </p>
          <p className="text-[11px] md:mt-1 md:text-xs" style={{ color: 'var(--p-muted)' }}>
            Entradas menos saídas
          </p>
        </div>
      </section>

      {/* Previsão do Mês vs. Realizado e Meta Mensal */}
      <section
        aria-label="Previsão do mês e meta de recebimento"
        className="rounded-xl border bg-white p-4 sm:p-5"
        style={{ borderColor: 'var(--p-border)' }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              <Target className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
              Previsão vs. Realizado — {compLabel}
            </h2>
            <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
              Comparativo entre juros previstos nos contratos ativos e o que já entrou no caixa neste mês.
            </p>
          </div>
          {canEditConfig && (
            <button
              type="button"
              onClick={() => {
                setErroMeta('');
                setMetaInput(previsaoMes.metaMensalCents > 0 ? formatBRLPlain(previsaoMes.metaMensalCents) : '');
                setMetaFormOpen((v) => !v);
              }}
              className="min-h-10 self-start rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] sm:self-auto"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              {previsaoMes.metaMensalCents > 0 ? 'Editar meta do mês' : 'Definir meta mensal'}
            </button>
          )}
        </div>

        {metaFormOpen && canEditConfig && (
          <form
            onSubmit={handleSaveMeta}
            className="mt-3 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-end"
            style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
          >
            <div className="flex-1">
              <label htmlFor="fin-meta-input" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Meta mensal de lucro / juros (R$ — deixe vazio para remover)
              </label>
              <input
                id="fin-meta-input"
                type="text"
                inputMode="decimal"
                value={metaInput}
                onChange={(e) => setMetaInput(e.target.value)}
                placeholder="Ex: 5.000,00"
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>
            <div className="flex gap-2">
              {previsaoMes.metaMensalCents > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onAtualizarMetaMensal(0);
                    setMetaFormOpen(false);
                  }}
                  className="min-h-11 rounded-lg border bg-white px-3 py-2 text-xs font-semibold"
                  style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                >
                  Remover
                </button>
              )}
              <button
                type="submit"
                className="min-h-11 rounded-lg px-4 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                Salvar Meta
              </button>
            </div>
            {erroMeta && (
              <p className="text-xs font-medium sm:basis-full" style={{ color: 'var(--p-danger-ink)' }}>
                {erroMeta}
              </p>
            )}
          </form>
        )}

        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
            <span className="text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
              Previsto no mês
            </span>
            <p className="tabular-nums mt-0.5 text-base font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              {formatBRL(previsaoMes.jurosPrevistosCents, ocultarValores)}
            </p>
          </div>
          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
            <span className="text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
              Já recebido no mês
            </span>
            <p className="tabular-nums mt-0.5 text-base font-bold" style={{ color: 'var(--p-success-ink)' }}>
              {formatBRL(previsaoMes.jurosRecebidosCents, ocultarValores)} ({previsaoMes.percentualRealizadoPrevisto}%)
            </p>
          </div>
          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}>
            <span className="text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
              Falta receber ({previsaoMes.jurosAtrasadosCents > 0 ? 'inclui atrasos' : 'a vencer'})
            </span>
            <p
              className="tabular-nums mt-0.5 text-base font-bold"
              style={{ color: previsaoMes.jurosAtrasadosCents > 0 ? 'var(--p-danger-ink)' : 'var(--p-ink-strong)' }}
            >
              {formatBRL(previsaoMes.faltaReceberCents, ocultarValores)}
            </p>
            {previsaoMes.jurosAtrasadosCents > 0 && (
              <span className="tabular-nums text-[11px]" style={{ color: 'var(--p-danger-ink)' }}>
                Em atraso: {formatBRL(previsaoMes.jurosAtrasadosCents, ocultarValores)}
              </span>
            )}
          </div>
        </div>

        {/* Barra de progresso limpa (Previsto e Meta opcional) */}
        <div className="mt-3 space-y-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
              <span>Execução sobre previsto nos contratos</span>
              <span className="tabular-nums font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                {previsaoMes.percentualRealizadoPrevisto}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--p-surface)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.max(0, previsaoMes.percentualRealizadoPrevisto))}%`,
                  backgroundColor: 'var(--p-action)',
                }}
              />
            </div>
          </div>

          {previsaoMes.metaMensalCents > 0 && previsaoMes.percentualMeta !== null && (
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
                <span>
                  Meta definida: <strong className="tabular-nums" style={{ color: 'var(--p-ink-strong)' }}>{formatBRL(previsaoMes.metaMensalCents, ocultarValores)}</strong>
                  {previsaoMes.faltaParaMetaCents !== null && previsaoMes.faltaParaMetaCents > 0
                    ? ` • Faltam ${formatBRL(previsaoMes.faltaParaMetaCents, ocultarValores)}`
                    : ' • Meta batida!'}
                </span>
                <span className="tabular-nums font-semibold" style={{ color: 'var(--p-success-ink)' }}>
                  {previsaoMes.percentualMeta}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--p-surface)' }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(0, previsaoMes.percentualMeta))}%`,
                    backgroundColor: 'var(--p-success-ink)',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Controle de Sócios / Investidores (Opcional por caderneta) */}
      {!data.sociosAtivos ? (
        canEditConfig && (
          <div
            className="flex flex-col gap-2 rounded-xl border bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: 'var(--p-border)' }}
          >
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 shrink-0" style={{ color: 'var(--p-action)' }} />
              <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                Trabalha com sócio ou investidor nesta caderneta? Ative para dividir os lucros automaticamente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onAtualizarSociosConfig(true, sociosList);
                setSocioFormOpen(sociosList.length === 0);
              }}
              className="min-h-10 shrink-0 self-start rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee] sm:self-auto"
              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
            >
              Ativar Sócios
            </button>
          </div>
        )
      ) : (
        <section
          aria-label="Controle de sócios e divisão de lucros"
          className="rounded-xl border bg-white p-4 sm:p-5"
          style={{ borderColor: 'var(--p-border)' }}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                <Users className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
                Sócios e Divisão de Lucros ({periodo === 'mes' ? compLabel : periodo === '30d' ? 'Últimos 30 dias' : 'Todo o Histórico'})
              </h2>
              <p className="tabular-nums text-xs" style={{ color: 'var(--p-muted)' }}>
                Lucro bruto: {formatBRL(distribuicaoSocios.lucroBrutoCents, ocultarValores)} • Despesas:{' '}
                {formatBRL(distribuicaoSocios.despesasOperacionaisCents, ocultarValores)} • Líquido a dividir:{' '}
                <strong style={{ color: 'var(--p-success-ink)' }}>
                  {formatBRL(distribuicaoSocios.lucroLiquidoDistribuivelCents, ocultarValores)}
                </strong>
              </p>
            </div>
            {canEditConfig && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setErroSocio('');
                    setSocioFormOpen((v) => !v);
                  }}
                  className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                  style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                >
                  + Novo Sócio
                </button>
                <button
                  type="button"
                  onClick={() => onAtualizarSociosConfig(false, sociosList)}
                  className="min-h-10 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold"
                  style={{ borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                >
                  Ocultar Sócios
                </button>
              </div>
            )}
          </div>

          {socioFormOpen && canEditConfig && (
            <form
              onSubmit={handleAddSocio}
              className="mt-3 grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-4 sm:items-end"
              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
            >
              <div>
                <label htmlFor="socio-nome" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Nome do sócio
                </label>
                <input
                  id="socio-nome"
                  type="text"
                  value={socioNome}
                  onChange={(e) => setSocioNome(e.target.value)}
                  placeholder="Ex: Raimundo"
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="socio-capital" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Capital aportado (R$)
                </label>
                <input
                  id="socio-capital"
                  type="text"
                  inputMode="decimal"
                  value={socioCapitalInput}
                  onChange={(e) => setSocioCapitalInput(e.target.value)}
                  placeholder="Ex: 20.000,00"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <div>
                <label htmlFor="socio-pct" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  % lucro fixo (opcional)
                </label>
                <input
                  id="socio-pct"
                  type="text"
                  inputMode="decimal"
                  value={socioPctInput}
                  onChange={(e) => setSocioPctInput(e.target.value)}
                  placeholder="Auto pelo capital"
                  className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                />
              </div>
              <button
                type="submit"
                className="min-h-11 rounded-lg px-4 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
              >
                Adicionar Sócio
              </button>
              {erroSocio && (
                <p className="text-xs font-medium sm:col-span-4" style={{ color: 'var(--p-danger-ink)' }}>
                  {erroSocio}
                </p>
              )}
            </form>
          )}

          {distribuicaoSocios.itens.length === 0 ? (
            <p className="mt-3 text-xs" style={{ color: 'var(--p-muted)' }}>
              Cadastre ao menos um sócio acima para calcular automaticamente a participação e o valor de retirada.
            </p>
          ) : (
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {distribuicaoSocios.itens.map((item) => (
                <div
                  key={item.socio.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border p-3.5"
                  style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
                          {item.socio.nome}
                        </span>
                        <span
                          className="tabular-nums rounded-full border bg-white px-2 py-0.5 text-[11px] font-semibold"
                          style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink)' }}
                        >
                          {item.percentualEfetivo.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%
                        </span>
                      </div>
                      <p className="tabular-nums text-[11px]" style={{ color: 'var(--p-muted)' }}>
                        Aporte: {formatBRL(item.socio.capitalAportadoCents, ocultarValores)}
                      </p>
                    </div>
                    {canEditConfig && (
                      <button
                        type="button"
                        aria-label={`Remover sócio ${item.socio.nome}`}
                        onClick={() =>
                          onAtualizarSociosConfig(
                            true,
                            sociosList.filter((s) => s.id !== item.socio.id),
                          )
                        }
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white hover:bg-[#fee2e2]"
                        style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="tabular-nums grid grid-cols-3 gap-2 border-t pt-2 text-xs" style={{ borderColor: 'var(--p-border)' }}>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--p-muted)' }}>Cabe no período</span>
                      <strong style={{ color: 'var(--p-ink-strong)' }}>
                        {formatBRL(item.valorCabivelCents, ocultarValores)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--p-muted)' }}>Já retirado</span>
                      <strong style={{ color: 'var(--p-muted)' }}>
                        {formatBRL(item.jaRetiradoCents, ocultarValores)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px]" style={{ color: 'var(--p-muted)' }}>Saldo a retirar</span>
                      <strong style={{ color: item.saldoRetirarCents >= 0 ? 'var(--p-success-ink)' : 'var(--p-danger-ink)' }}>
                        {item.saldoRetirarCents < 0 ? '-' : ''}
                        {formatBRL(Math.abs(item.saldoRetirarCents), ocultarValores)}
                      </strong>
                    </div>
                  </div>

                  {canEditCapital && item.saldoRetirarCents > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenForm({
                          tipo: 'saida',
                          categoria: 'retirada_lucro',
                          socioId: item.socio.id,
                          valorCents: item.saldoRetirarCents,
                          descricao: `Retirada de lucro — ${item.socio.nome}`,
                        })
                      }
                      className="min-h-9 w-full rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#ebf0ee]"
                      style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                    >
                      + Registrar retirada ({formatBRL(item.saldoRetirarCents, ocultarValores)})
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Formulário inline de Lançamento Avulso no Caixa */}
      {formAberto && canEditCapital && (
        <form
          onSubmit={handleSubmitManual}
          className="space-y-4 rounded-xl border bg-white p-4 sm:p-5"
          style={{ borderColor: 'var(--p-border-strong)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--p-ink-strong)' }}>
              <Wallet className="h-4 w-4" style={{ color: 'var(--p-action)' }} />
              Novo Lançamento Manual no Caixa
            </h2>
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              aria-label="Fechar lançamento manual"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border"
              style={{ borderColor: 'var(--p-border)', color: 'var(--p-ink-strong)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleChangeTipoManual('entrada')}
              className="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold"
              style={{
                borderColor: tipoManual === 'entrada' ? 'var(--p-action)' : 'var(--p-border-strong)',
                backgroundColor: tipoManual === 'entrada' ? 'var(--p-action)' : '#ffffff',
                color: tipoManual === 'entrada' ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
              }}
            >
              Entrada (+) — Reforço de Caixa
            </button>
            <button
              type="button"
              onClick={() => handleChangeTipoManual('saida')}
              className="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold"
              style={{
                borderColor: tipoManual === 'saida' ? 'var(--p-action)' : 'var(--p-border-strong)',
                backgroundColor: tipoManual === 'saida' ? 'var(--p-action)' : '#ffffff',
                color: tipoManual === 'saida' ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
              }}
            >
              Saída (-) — Retirada / Despesa
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="caixa-cat" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Categoria
              </label>
              <select
                id="caixa-cat"
                value={categoriaManual}
                onChange={(e) => setCategoriaManual(e.target.value as CategoriaCaixaAvulso)}
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                {tipoManual === 'entrada' ? (
                  <>
                    <option value="reforco_caixa">Reforço de Caixa</option>
                    <option value="outro">Outra Entrada</option>
                  </>
                ) : (
                  <>
                    <option value="retirada_lucro">Retirada de Lucro</option>
                    <option value="despesa">Despesa</option>
                    <option value="outro">Outra Saída</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="caixa-valor" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Valor (R$)
              </label>
              <input
                id="caixa-valor"
                type="text"
                inputMode="decimal"
                value={valorInput}
                onChange={(e) => setValorInput(e.target.value)}
                placeholder="Ex: 500,00"
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div>
              <label htmlFor="caixa-data" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Data
              </label>
              <input
                id="caixa-data"
                type="date"
                value={dataManual}
                onChange={(e) => setDataManual(e.target.value)}
                className="tabular-nums min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            <div>
              <label htmlFor="caixa-desc" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                Descrição
              </label>
              <input
                id="caixa-desc"
                type="text"
                value={descManual}
                onChange={(e) => setDescManual(e.target.value)}
                placeholder="Ex: Lucro retirado da semana"
                className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm"
                style={{ borderColor: 'var(--p-border-strong)' }}
              />
            </div>

            {data.sociosAtivos && sociosAtivosList.length > 0 && (
              <div className="sm:col-span-4">
                <label htmlFor="caixa-socio" className="mb-1 block text-xs font-medium" style={{ color: 'var(--p-ink-strong)' }}>
                  Sócio vinculado (opcional — abate ou compõe saldo do sócio)
                </label>
                <select
                  id="caixa-socio"
                  value={socioManualId}
                  onChange={(e) => setSocioManualId(e.target.value)}
                  className="min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm sm:max-w-xs"
                  style={{ borderColor: 'var(--p-border-strong)' }}
                >
                  <option value="">Sem vínculo específico</option>
                  {sociosAtivosList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {erroForm && (
            <p className="text-xs font-medium" style={{ color: 'var(--p-danger-ink)' }}>
              {erroForm}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              className="min-h-10 rounded-lg border bg-white px-3.5 py-2 text-xs font-semibold"
              style={{ borderColor: 'var(--p-border-strong)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-10 rounded-lg px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              Confirmar Lançamento
            </button>
          </div>
        </form>
      )}

      {/* Barra de filtro e busca da tabela */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar movimentações">
          {(
            [
              { id: 'todos', label: 'Tudo' },
              { id: 'entradas', label: 'Entradas (+)' },
              { id: 'saidas', label: 'Saídas (-)' },
              { id: 'manual', label: 'Caixa Avulso' },
            ] as { id: TipoFiltro; label: string }[]
          ).map((f) => {
            const active = tipoFiltro === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setTipoFiltro(f.id)}
                className="ui-transition min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: active ? 'var(--p-action)' : 'var(--p-border-strong)',
                  backgroundColor: active ? 'var(--p-action)' : '#ffffff',
                  color: active ? 'var(--p-action-ink)' : 'var(--p-ink-strong)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--p-muted)' }}
          />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar cliente ou descrição..."
            aria-label="Buscar no fluxo de caixa"
            className="min-h-11 w-full rounded-lg border bg-white py-2 pr-3 pl-9 text-base sm:text-sm"
            style={{ borderColor: 'var(--p-border-strong)' }}
          />
        </div>
      </div>

      {/* Lista / Tabela de movimentações */}
      {fluxo.itens.length === 0 ? (
        <div className="rounded-xl border bg-white p-8 text-center" style={{ borderColor: 'var(--p-border)' }}>
          <p className="text-base font-medium" style={{ color: 'var(--p-ink-strong)' }}>
            Nenhuma movimentação encontrada para este filtro.
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--p-muted)' }}>
            Quando você cadastrar empréstimos, receber juros ou lançar no caixa, o extrato aparece aqui automaticamente.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop */}
          <div className="hidden overflow-hidden rounded-xl border bg-white md:block" style={{ borderColor: 'var(--p-border-strong)' }}>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b" style={{ backgroundColor: 'var(--p-surface)', borderColor: 'var(--p-border)' }}>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Data</th>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Movimentação</th>
                    <th className="px-4 py-3 font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Tipo / Forma</th>
                    <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Valor</th>
                    <th className="px-4 py-3 text-right font-semibold" style={{ color: 'var(--p-ink-strong)' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {fluxo.itens.map((item) => {
                    const badgeCfg =
                      item.tipo === 'entrada'
                        ? { label: 'Entrada', bg: 'var(--p-success-bg)', border: 'var(--p-success-border)', color: 'var(--p-success-ink)', Icon: ArrowDownLeft }
                        : item.tipo === 'saida'
                          ? { label: 'Saída', bg: 'var(--p-danger-bg)', border: 'var(--p-danger-border)', color: 'var(--p-danger-ink)', Icon: ArrowUpRight }
                          : { label: 'Acordo', bg: 'var(--p-surface)', border: 'var(--p-border)', color: 'var(--p-muted)', Icon: RefreshCw };
                    const Icon = badgeCfg.Icon;

                    return (
                      <tr key={item.id} className="border-b last:border-b-0 hover:bg-[#f7f9f8]" style={{ borderColor: 'var(--p-border)' }}>
                        <td className="tabular-nums px-4 py-3 text-xs font-medium" style={{ color: 'var(--p-muted)' }}>
                          {formatDateBR(item.data)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                            {item.titulo}
                          </div>
                          {item.subtitulo && (
                            <div className="text-xs" style={{ color: 'var(--p-muted)' }}>
                              {item.subtitulo}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                            style={{ backgroundColor: badgeCfg.bg, borderColor: badgeCfg.border, color: badgeCfg.color }}
                          >
                            <Icon className="h-3 w-3" />
                            {badgeCfg.label}
                          </span>
                          {item.formaPagamento && (
                            <span className="ml-2 text-xs" style={{ color: 'var(--p-muted)' }}>
                              {item.formaPagamento}
                            </span>
                          )}
                          {item.codigoComprovante && (
                            <span
                              title={`ID do comprovante: ${item.codigoComprovante}`}
                              className="tabular-nums ml-1.5 inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium"
                              style={{ backgroundColor: 'var(--p-bg)', borderColor: 'var(--p-border)', color: 'var(--p-muted)' }}
                            >
                              ID: {item.codigoComprovante.slice(-8)}
                            </span>
                          )}
                        </td>
                        <td
                          className="tabular-nums px-4 py-3 text-right font-bold"
                          style={{
                            color:
                              item.tipo === 'entrada'
                                ? 'var(--p-success-ink)'
                                : item.tipo === 'saida'
                                  ? 'var(--p-danger-ink)'
                                  : 'var(--p-muted)',
                          }}
                        >
                          {item.tipo === 'entrada' ? '+ ' : item.tipo === 'saida' ? '- ' : ''}
                          {formatBRL(item.valorCents, ocultarValores)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {item.emprestimoId ? (
                            <button
                              type="button"
                              onClick={() => onAbrirEmprestimo(item.emprestimoId!)}
                              className="min-h-9 rounded-lg border bg-white px-3 py-1 text-xs font-semibold hover:bg-[#ebf0ee]"
                              style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                            >
                              Ver Contrato
                            </button>
                          ) : item.movimentoManualId && canEditCapital ? (
                            <button
                              type="button"
                              aria-label={`Excluir lançamento ${item.titulo}`}
                              onClick={() => onRemoverMovimentoCaixa(item.movimentoManualId!)}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#fee2e2]"
                              style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--p-muted)' }}>
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-2.5 md:hidden">
            {fluxo.itens.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border bg-white p-3.5"
                style={{ borderColor: 'var(--p-border-strong)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="tabular-nums text-[11px] font-medium" style={{ color: 'var(--p-muted)' }}>
                      {formatDateBR(item.data)}
                      {item.formaPagamento ? ` • ${item.formaPagamento}` : ''}
                      {item.codigoComprovante ? ` • ID: ${item.codigoComprovante.slice(-8)}` : ''}
                    </span>
                    <h3 className="text-sm font-semibold" style={{ color: 'var(--p-ink-strong)' }}>
                      {item.titulo}
                    </h3>
                    {item.subtitulo && (
                      <p className="text-xs" style={{ color: 'var(--p-muted)' }}>
                        {item.subtitulo}
                      </p>
                    )}
                  </div>
                  <strong
                    className="tabular-nums shrink-0 text-sm font-bold"
                    style={{
                      color:
                        item.tipo === 'entrada'
                          ? 'var(--p-success-ink)'
                          : item.tipo === 'saida'
                            ? 'var(--p-danger-ink)'
                            : 'var(--p-muted)',
                    }}
                  >
                    {item.tipo === 'entrada' ? '+' : item.tipo === 'saida' ? '-' : ''}
                    {formatBRL(item.valorCents, ocultarValores)}
                  </strong>
                </div>

                {(item.emprestimoId || (item.movimentoManualId && canEditCapital)) && (
                  <div className="mt-2.5 flex justify-end border-t pt-2" style={{ borderColor: 'var(--p-border)' }}>
                    {item.emprestimoId ? (
                      <button
                        type="button"
                        onClick={() => onAbrirEmprestimo(item.emprestimoId!)}
                        className="min-h-10 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                        style={{ borderColor: 'var(--p-border-strong)', color: 'var(--p-ink-strong)' }}
                      >
                        Ver Contrato
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRemoverMovimentoCaixa(item.movimentoManualId!)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border bg-white px-3 py-1 text-xs font-semibold"
                        style={{ borderColor: 'var(--p-danger-border)', color: 'var(--p-danger-ink)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
