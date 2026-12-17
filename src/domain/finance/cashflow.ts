import type { CaixaFacilData, CategoriaCaixaAvulso } from '../types';
import { getCurrentCompetencia, getTodayISO, shiftDaysISO } from './dates';
import { calcularResumoMes, isDividaFixa, montarAgendaMes } from './loans';

export interface ItemFluxoCaixa {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: 'entrada' | 'saida' | 'neutro';
  origem: 'contrato' | 'manual';
  categoria:
    | 'juro'
    | 'retorno_capital'
    | 'quitacao'
    | 'emprestimo'
    | 'renegociacao'
    | CategoriaCaixaAvulso;
  titulo: string;
  subtitulo?: string;
  clienteNome?: string;
  emprestimoId?: string;
  movimentoManualId?: string;
  socioId?: string;
  formaPagamento?: string;
  codigoComprovante?: string;
  valorCents: number;
}

export interface ResumoFluxoCaixa {
  itens: ItemFluxoCaixa[];
  totalEntradasCents: number;
  totalSaidasCents: number;
  saldoPeriodoCents: number;
  jurosRecebidosCents: number;
  capitalRetornadoCents: number;
  capitalEmprestadoPeriodoCents: number;
  despesasERetiradasCents: number;
  reforcosCaixaCents: number;
}

export function montarFluxoCaixa(
  data: Pick<CaixaFacilData, 'clientes' | 'emprestimos' | 'movimentosCaixa'>,
  opts: {
    periodo?: 'mes' | '30d' | 'tudo';
    competencia?: string;
    hojeISO?: string;
    tipoFiltro?: 'todos' | 'entradas' | 'saidas' | 'manual';
    busca?: string;
  } = {},
): ResumoFluxoCaixa {
  const hoje = opts.hojeISO ?? getTodayISO();
  const comp = opts.competencia ?? getCurrentCompetencia();
  const periodo = opts.periodo ?? 'mes';
  const limite30d = shiftDaysISO(hoje, -30);
  const clientePorId = new Map(data.clientes.map((c) => [c.id, c]));

  const dentroDoPeriodo = (isoDate: string): boolean => {
    if (periodo === 'tudo') return true;
    if (periodo === '30d') return isoDate >= limite30d && isoDate <= hoje;
    return isoDate.slice(0, 7) === comp;
  };

  const todos: ItemFluxoCaixa[] = [];

  for (const emp of data.emprestimos) {
    const cliNome = clientePorId.get(emp.clienteId)?.nome ?? 'Cliente';
    const fixa = isDividaFixa(emp);

    for (const pg of emp.pagamentosJuros ?? []) {
      if (!dentroDoPeriodo(pg.dataPagamento)) continue;
      todos.push({
        id: `pg:${emp.id}:${pg.id}`,
        data: pg.dataPagamento,
        tipo: 'entrada',
        origem: 'contrato',
        categoria: 'juro',
        titulo: `Juro recebido — ${cliNome}`,
        subtitulo: `Competência ${pg.competencia}`,
        clienteNome: cliNome,
        emprestimoId: emp.id,
        formaPagamento: pg.formaPagamento,
        ...(pg.codigoComprovante ? { codigoComprovante: pg.codigoComprovante } : {}),
        valorCents: pg.valorPago,
      });
    }

    for (const mov of emp.movimentosCapital ?? []) {
      if (!dentroDoPeriodo(mov.data)) continue;
      if (mov.tipo === 'inicial') {
        const isReneg = Boolean(emp.contratoOrigemId);
        todos.push({
          id: `mov:${emp.id}:${mov.id}`,
          data: mov.data,
          tipo: isReneg ? 'neutro' : 'saida',
          origem: 'contrato',
          categoria: isReneg ? 'renegociacao' : 'emprestimo',
          titulo: isReneg
            ? `Acordo renegociado — ${cliNome}`
            : fixa
              ? `Nova dívida sem juros — ${cliNome}`
              : `Novo empréstimo — ${cliNome}`,
          subtitulo: isReneg ? 'Saldo transferido de contrato anterior' : mov.observacao,
          clienteNome: cliNome,
          emprestimoId: emp.id,
          valorCents: mov.valorMovimento,
        });
      } else if (mov.tipo === 'aporte') {
        todos.push({
          id: `mov:${emp.id}:${mov.id}`,
          data: mov.data,
          tipo: 'saida',
          origem: 'contrato',
          categoria: 'emprestimo',
          titulo: `Emprestar mais — ${cliNome}`,
          subtitulo: mov.observacao,
          clienteNome: cliNome,
          emprestimoId: emp.id,
          valorCents: mov.valorMovimento,
        });
      } else if (mov.tipo === 'abatimento') {
        todos.push({
          id: `mov:${emp.id}:${mov.id}`,
          data: mov.data,
          tipo: 'entrada',
          origem: 'contrato',
          categoria: 'retorno_capital',
          titulo: fixa ? `Pagamento parcial (sem juros) — ${cliNome}` : `Abatimento de capital — ${cliNome}`,
          subtitulo: mov.observacao,
          clienteNome: cliNome,
          emprestimoId: emp.id,
          ...(mov.formaPagamento ? { formaPagamento: mov.formaPagamento } : {}),
          ...(mov.codigoComprovante ? { codigoComprovante: mov.codigoComprovante } : {}),
          valorCents: mov.valorMovimento,
        });
      } else if (mov.tipo === 'quitacao') {
        const isReneg = Boolean(emp.contratoDestinoId);
        todos.push({
          id: `mov:${emp.id}:${mov.id}`,
          data: mov.data,
          tipo: isReneg ? 'neutro' : 'entrada',
          origem: 'contrato',
          categoria: isReneg ? 'renegociacao' : 'quitacao',
          titulo: isReneg
            ? `Contrato encerrado por renegociação — ${cliNome}`
            : fixa
              ? `Quitação dívida sem juros — ${cliNome}`
              : `Quitação de empréstimo — ${cliNome}`,
          subtitulo: isReneg ? 'Valor migrado para novo acordo' : mov.observacao,
          clienteNome: cliNome,
          emprestimoId: emp.id,
          ...(!isReneg && mov.formaPagamento ? { formaPagamento: mov.formaPagamento } : {}),
          ...(!isReneg && mov.codigoComprovante ? { codigoComprovante: mov.codigoComprovante } : {}),
          valorCents: mov.valorMovimento,
        });
      }
    }
  }

  for (const m of data.movimentosCaixa ?? []) {
    if (!dentroDoPeriodo(m.data)) continue;
    const catLabels: Record<CategoriaCaixaAvulso, string> = {
      reforco_caixa: 'Reforço de Caixa',
      retirada_lucro: 'Retirada de Lucro',
      despesa: 'Despesa',
      outro: 'Lançamento Manual',
    };
    todos.push({
      id: `caixa:${m.id}`,
      data: m.data,
      tipo: m.tipo,
      origem: 'manual',
      categoria: m.categoria,
      titulo: m.descricao,
      subtitulo: catLabels[m.categoria],
      movimentoManualId: m.id,
      ...(m.socioId ? { socioId: m.socioId } : {}),
      valorCents: m.valorCents,
    });
  }

  let totalEntradasCents = 0;
  let totalSaidasCents = 0;
  let jurosRecebidosCents = 0;
  let capitalRetornadoCents = 0;
  let capitalEmprestadoPeriodoCents = 0;
  let despesasERetiradasCents = 0;
  let reforcosCaixaCents = 0;

  for (const item of todos) {
    if (item.tipo === 'entrada') {
      totalEntradasCents += item.valorCents;
      if (item.categoria === 'juro') jurosRecebidosCents += item.valorCents;
      else if (item.categoria === 'retorno_capital' || item.categoria === 'quitacao') {
        capitalRetornadoCents += item.valorCents;
      } else if (item.origem === 'manual') {
        reforcosCaixaCents += item.valorCents;
      }
    } else if (item.tipo === 'saida') {
      totalSaidasCents += item.valorCents;
      if (item.categoria === 'emprestimo') capitalEmprestadoPeriodoCents += item.valorCents;
      else if (item.origem === 'manual') despesasERetiradasCents += item.valorCents;
    }
  }

  todos.sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id));

  const tipoFiltro = opts.tipoFiltro ?? 'todos';
  const q = (opts.busca ?? '').trim().toLowerCase();
  const itens = todos.filter((item) => {
    if (tipoFiltro === 'entradas' && item.tipo !== 'entrada') return false;
    if (tipoFiltro === 'saidas' && item.tipo !== 'saida') return false;
    if (tipoFiltro === 'manual' && item.origem !== 'manual') return false;
    if (!q) return true;
    return (
      item.titulo.toLowerCase().includes(q) ||
      (item.subtitulo ?? '').toLowerCase().includes(q) ||
      (item.clienteNome ?? '').toLowerCase().includes(q) ||
      (item.codigoComprovante ?? '').toLowerCase().includes(q)
    );
  });

  return {
    itens,
    totalEntradasCents,
    totalSaidasCents,
    saldoPeriodoCents: totalEntradasCents - totalSaidasCents,
    jurosRecebidosCents,
    capitalRetornadoCents,
    capitalEmprestadoPeriodoCents,
    despesasERetiradasCents,
    reforcosCaixaCents,
  };
}

export interface PrevisaoMes {
  jurosPrevistosCents: number;
  jurosRecebidosCents: number;
  jurosEmAbertoCents: number;
  jurosAtrasadosCents: number;
  faltaReceberCents: number;
  metaMensalCents: number;
  percentualRealizadoPrevisto: number;
  percentualMeta: number | null;
  faltaParaMetaCents: number | null;
}

export function calcularPrevisaoMes(
  data: Pick<CaixaFacilData, 'clientes' | 'emprestimos' | 'metaMensalLucroCents'>,
  competencia: string,
  hojeISO = getTodayISO(),
): PrevisaoMes {
  const linhas = montarAgendaMes(data.emprestimos, data.clientes, competencia, hojeISO);
  const resumo = calcularResumoMes(linhas);
  const jurosPrevistosCents = resumo.totalJurosPrevistos;
  const jurosRecebidosCents = resumo.totalJurosRecebidos;
  const jurosAtrasadosCents = resumo.totalJurosAtrasados;
  const faltaReceberCents = resumo.totalJurosFaltaReceber;
  const jurosEmAbertoCents = Math.max(0, faltaReceberCents - jurosAtrasadosCents);
  const metaMensalCents = Math.max(0, Math.round(data.metaMensalLucroCents ?? 0));

  const percentualRealizadoPrevisto =
    jurosPrevistosCents > 0
      ? Math.round((jurosRecebidosCents / jurosPrevistosCents) * 100)
      : jurosRecebidosCents > 0
        ? 100
        : 0;

  const percentualMeta =
    metaMensalCents > 0 ? Math.round((jurosRecebidosCents / metaMensalCents) * 100) : null;
  const faltaParaMetaCents =
    metaMensalCents > 0 ? Math.max(0, metaMensalCents - jurosRecebidosCents) : null;

  return {
    jurosPrevistosCents,
    jurosRecebidosCents,
    jurosEmAbertoCents,
    jurosAtrasadosCents,
    faltaReceberCents,
    metaMensalCents,
    percentualRealizadoPrevisto,
    percentualMeta,
    faltaParaMetaCents,
  };
}
