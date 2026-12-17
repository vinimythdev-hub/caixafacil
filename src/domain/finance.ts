import type {
  CaixaFacilData,
  CategoriaCaixaAvulso,
  Cliente,
  Emprestimo,
  FormaPagamento,
  LinhaAgendaMes,
  ModalidadeContrato,
  MovimentoCaixaAvulso,
  PagamentoJuro,
  ResumoMes,
  SocioCaderneta,
  StatusCobrancaMes,
} from './types';

export function normalizeReceiptCode(code?: string): string | undefined {
  if (typeof code !== 'string') return undefined;
  const cleaned = code.trim().replace(/\s+/g, '').toUpperCase().slice(0, 80);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function getModalidadeContrato(emprestimo: Pick<Emprestimo, 'modalidade'>): ModalidadeContrato {
  return emprestimo.modalidade === 'divida_fixa' ? 'divida_fixa' : 'juros_mensais';
}

export function isDividaFixa(emprestimo: Pick<Emprestimo, 'modalidade'>): boolean {
  return emprestimo.modalidade === 'divida_fixa';
}

export function getValorOriginalDivida(emprestimo: Emprestimo): number {
  if (typeof emprestimo.valorOriginalDivida === 'number' && Number.isFinite(emprestimo.valorOriginalDivida)) {
    return emprestimo.valorOriginalDivida;
  }
  const inicialEAportes = (emprestimo.movimentosCapital ?? [])
    .filter((m) => m.tipo === 'inicial' || m.tipo === 'aporte')
    .reduce((acc, m) => acc + (m.valorMovimento ?? 0), 0);
  if (inicialEAportes > 0) return inicialEAportes;
  return emprestimo.valorEmprestado;
}

export function getTotalPagoDividaFixa(emprestimo: Emprestimo): number {
  return (emprestimo.movimentosCapital ?? [])
    .filter((m) => m.tipo === 'abatimento' || m.tipo === 'quitacao')
    .reduce((acc, m) => acc + (m.valorMovimento ?? 0), 0);
}

export function getValorQuitadoExibicao(emprestimo: Emprestimo): number {
  if (isDividaFixa(emprestimo)) {
    const pago = getTotalPagoDividaFixa(emprestimo);
    return pago > 0 ? pago : getValorOriginalDivida(emprestimo);
  }
  if (emprestimo.valorEmprestado > 0) return emprestimo.valorEmprestado;
  const movQuit = [...(emprestimo.movimentosCapital ?? [])].reverse().find((m) => m.tipo === 'quitacao');
  return movQuit?.capitalAntes ?? 0;
}

export function getTodayISO(referenceDate = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentCompetencia(referenceDate = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftCompetencia(competencia: string, deltaMeses: number): string {
  const [anoStr, mesStr] = competencia.split('-');
  const date = new Date(Number(anoStr), Number(mesStr) - 1 + deltaMeses, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getDiasNoMes(ano: number, mes1a12: number): number {
  return new Date(ano, mes1a12, 0).getDate();
}

/**
 * Ajusta dias 29, 30 e 31 para o último dia válido do mês (ex.: fev/28 ou fev/29).
 */
export function getDataVencimentoNaCompetencia(diaVencimento: number, competencia: string): string {
  const [anoStr, mesStr] = competencia.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  const maxDia = getDiasNoMes(ano, mes);
  const diaSeguro = Math.min(Math.max(1, Math.trunc(diaVencimento)), maxDia);
  return `${anoStr}-${mesStr}-${String(diaSeguro).padStart(2, '0')}`;
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

export function calcularJuroPorPercentual(capitalCents: number, taxaPercent: number): number {
  if (capitalCents <= 0 || taxaPercent <= 0) return 0;
  return Math.round(capitalCents * (taxaPercent / 100));
}

export function calcularPercentualPorJuro(capitalCents: number, juroCents: number): number {
  if (capitalCents <= 0 || juroCents <= 0) return 0;
  return Number(((juroCents / capitalCents) * 100).toFixed(2));
}

export function emprestimoVisivelNaCompetencia(emprestimo: Emprestimo, competencia: string): boolean {
  const [anoStr, mesStr] = competencia.split('-');
  const maxDia = getDiasNoMes(Number(anoStr), Number(mesStr));
  const fimMes = `${competencia}-${String(maxDia).padStart(2, '0')}`;

  if (emprestimo.dataInicio > fimMes) {
    return false;
  }

  if (emprestimo.status === 'ativo') {
    return true;
  }

  // Se foi quitado, ainda aparece na agenda do mês em que houve pagamento ou quitação
  const temPagamentoNoMes = emprestimo.pagamentosJuros.some((p) => p.competencia === competencia);
  const quitadoNesteMesOuDepois = emprestimo.dataQuitacao ? emprestimo.dataQuitacao >= `${competencia}-01` : false;
  return temPagamentoNoMes || quitadoNesteMesOuDepois;
}

export function avaliarStatusMes(
  emprestimo: Emprestimo,
  competencia: string,
  hojeISO: string,
): { statusMes: StatusCobrancaMes; diasAtraso: number; dataVencimentoEfetiva: string; pagamentoMes?: PagamentoJuro } {
  if (isDividaFixa(emprestimo)) {
    const dataVencimentoEfetiva =
      emprestimo.dataVencimentoCombinada ?? getDataVencimentoNaCompetencia(emprestimo.diaVencimento, competencia);

    if (emprestimo.status === 'quitado') {
      return { statusMes: 'quitado', diasAtraso: 0, dataVencimentoEfetiva };
    }

    if (emprestimo.dataVencimentoCombinada) {
      if (emprestimo.dataVencimentoCombinada < hojeISO) {
        return {
          statusMes: 'atrasado',
          diasAtraso: Math.max(1, diffDaysISO(emprestimo.dataVencimentoCombinada, hojeISO)),
          dataVencimentoEfetiva: emprestimo.dataVencimentoCombinada,
        };
      }
      if (emprestimo.dataVencimentoCombinada === hojeISO) {
        return {
          statusMes: 'vence_hoje',
          diasAtraso: 0,
          dataVencimentoEfetiva: emprestimo.dataVencimentoCombinada,
        };
      }
    }

    return { statusMes: 'a_vencer', diasAtraso: 0, dataVencimentoEfetiva };
  }

  const dataVencimentoEfetiva = getDataVencimentoNaCompetencia(emprestimo.diaVencimento, competencia);
  const pagamentoMes = emprestimo.pagamentosJuros.find((p) => p.competencia === competencia);

  if (pagamentoMes) {
    return { statusMes: 'pago', diasAtraso: 0, dataVencimentoEfetiva, pagamentoMes };
  }

  if (emprestimo.status === 'quitado') {
    return { statusMes: 'quitado', diasAtraso: 0, dataVencimentoEfetiva };
  }

  if (dataVencimentoEfetiva < hojeISO) {
    return {
      statusMes: 'atrasado',
      diasAtraso: Math.max(1, diffDaysISO(dataVencimentoEfetiva, hojeISO)),
      dataVencimentoEfetiva,
    };
  }

  if (dataVencimentoEfetiva === hojeISO) {
    return { statusMes: 'vence_hoje', diasAtraso: 0, dataVencimentoEfetiva };
  }

  return { statusMes: 'a_vencer', diasAtraso: 0, dataVencimentoEfetiva };
}

export function montarAgendaMes(
  emprestimos: Emprestimo[],
  clientes: Cliente[],
  competencia: string,
  hojeISO = getTodayISO(),
): LinhaAgendaMes[] {
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const linhas: LinhaAgendaMes[] = [];

  for (const emp of emprestimos) {
    if (!emprestimoVisivelNaCompetencia(emp, competencia)) continue;
    const cliente = clientePorId.get(emp.clienteId);
    if (!cliente) continue;

    const avaliacao = avaliarStatusMes(emp, competencia, hojeISO);
    linhas.push({
      emprestimo: emp,
      cliente,
      competencia,
      ...avaliacao,
    });
  }

  linhas.sort((a, b) => {
    if (a.emprestimo.diaVencimento !== b.emprestimo.diaVencimento) {
      return a.emprestimo.diaVencimento - b.emprestimo.diaVencimento;
    }
    return a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR');
  });

  return linhas;
}

export function calcularResumoMes(linhas: LinhaAgendaMes[]): ResumoMes {
  let totalEmprestadoAtivo = 0;
  let totalJurosPrevistos = 0;
  let totalJurosRecebidos = 0;
  let totalJurosAtrasados = 0;
  let quantidadeAtivos = 0;
  let quantidadePagos = 0;
  let quantidadeAtrasados = 0;
  let quantidadeVenceHoje = 0;

  for (const linha of linhas) {
    const { emprestimo, statusMes, pagamentoMes } = linha;
    const fixa = isDividaFixa(emprestimo);
    const juroLinha = fixa ? 0 : emprestimo.juroMensalValor;

    if (emprestimo.status === 'ativo') {
      totalEmprestadoAtivo += emprestimo.valorEmprestado;
      totalJurosPrevistos += juroLinha;
      quantidadeAtivos += 1;
    } else if (pagamentoMes && !fixa) {
      totalJurosPrevistos += pagamentoMes.valorPago;
    }

    if (statusMes === 'pago' && pagamentoMes && !fixa) {
      totalJurosRecebidos += pagamentoMes.valorPago;
      quantidadePagos += 1;
    } else if (statusMes === 'atrasado') {
      totalJurosAtrasados += juroLinha;
      quantidadeAtrasados += 1;
    } else if (statusMes === 'vence_hoje') {
      quantidadeVenceHoje += 1;
    }
  }

  const totalJurosFaltaReceber = Math.max(0, totalJurosPrevistos - totalJurosRecebidos);

  return {
    totalEmprestadoAtivo,
    totalJurosPrevistos,
    totalJurosRecebidos,
    totalJurosFaltaReceber,
    totalJurosAtrasados,
    quantidadeAtivos,
    quantidadePagos,
    quantidadeAtrasados,
    quantidadeVenceHoje,
  };
}

export function registrarPagamentoJuro(
  emprestimo: Emprestimo,
  competencia: string,
  opts: {
    id: string;
    valorPago?: number;
    dataPagamento?: string;
    formaPagamento?: FormaPagamento;
    codigoComprovante?: string;
    observacao?: string;
  },
): Emprestimo {
  const valorPago = opts.valorPago ?? emprestimo.juroMensalValor;
  const codigoComprovante = normalizeReceiptCode(opts.codigoComprovante);
  const novoPagamento: PagamentoJuro = {
    id: opts.id,
    competencia,
    valorPago,
    dataPagamento: opts.dataPagamento ?? getTodayISO(),
    formaPagamento: opts.formaPagamento ?? 'Pix',
    ...(codigoComprovante ? { codigoComprovante } : {}),
    observacao: opts.observacao,
  };

  const restantes = emprestimo.pagamentosJuros.filter((p) => p.competencia !== competencia);
  return {
    ...emprestimo,
    pagamentosJuros: [...restantes, novoPagamento].sort((a, b) => a.competencia.localeCompare(b.competencia)),
  };
}

export function estornarPagamentoJuro(emprestimo: Emprestimo, competencia: string): Emprestimo {
  return {
    ...emprestimo,
    pagamentosJuros: emprestimo.pagamentosJuros.filter((p) => p.competencia !== competencia),
  };
}

export function aplicarAporteCapital(
  emprestimo: Emprestimo,
  valorAporteCents: number,
  opts: {
    id: string;
    data: string;
    novoJuroMensalCents?: number;
    observacao?: string;
  },
): Emprestimo {
  if (valorAporteCents <= 0) return emprestimo;

  const fixa = isDividaFixa(emprestimo);
  const novoCapital = emprestimo.valorEmprestado + valorAporteCents;
  const novoJuro = fixa
    ? 0
    : opts.novoJuroMensalCents !== undefined
      ? opts.novoJuroMensalCents
      : calcularJuroPorPercentual(novoCapital, emprestimo.taxaMensalPercent);
  const novaTaxa = fixa ? 0 : calcularPercentualPorJuro(novoCapital, novoJuro);

  return {
    ...emprestimo,
    status: 'ativo',
    dataQuitacao: undefined,
    valorEmprestado: novoCapital,
    ...(fixa ? { valorOriginalDivida: getValorOriginalDivida(emprestimo) + valorAporteCents } : {}),
    juroMensalValor: novoJuro,
    taxaMensalPercent: novaTaxa,
    movimentosCapital: [
      ...emprestimo.movimentosCapital,
      {
        id: opts.id,
        tipo: 'aporte',
        data: opts.data,
        valorMovimento: valorAporteCents,
        capitalAntes: emprestimo.valorEmprestado,
        capitalDepois: novoCapital,
        juroMensalAntes: emprestimo.juroMensalValor,
        juroMensalDepois: novoJuro,
        observacao: opts.observacao,
      },
    ],
  };
}

export function aplicarAbatimentoCapital(
  emprestimo: Emprestimo,
  valorAbatidoCents: number,
  opts: {
    id: string;
    data: string;
    novoJuroMensalCents?: number;
    formaPagamento?: FormaPagamento;
    codigoComprovante?: string;
    observacao?: string;
  },
): Emprestimo {
  if (valorAbatidoCents <= 0) return emprestimo;

  if (valorAbatidoCents >= emprestimo.valorEmprestado) {
    return quitarEmprestimo(emprestimo, {
      id: opts.id,
      data: opts.data,
      formaPagamento: opts.formaPagamento,
      codigoComprovante: opts.codigoComprovante,
      observacao: opts.observacao ?? 'Quitação por abatimento integral do capital',
    });
  }

  const fixa = isDividaFixa(emprestimo);
  const novoCapital = emprestimo.valorEmprestado - valorAbatidoCents;
  const novoJuro = fixa
    ? 0
    : opts.novoJuroMensalCents !== undefined
      ? opts.novoJuroMensalCents
      : calcularJuroPorPercentual(novoCapital, emprestimo.taxaMensalPercent);
  const novaTaxa = fixa ? 0 : calcularPercentualPorJuro(novoCapital, novoJuro);
  const codigoComprovante = normalizeReceiptCode(opts.codigoComprovante);

  return {
    ...emprestimo,
    valorEmprestado: novoCapital,
    juroMensalValor: novoJuro,
    taxaMensalPercent: novaTaxa,
    movimentosCapital: [
      ...emprestimo.movimentosCapital,
      {
        id: opts.id,
        tipo: 'abatimento',
        data: opts.data,
        valorMovimento: valorAbatidoCents,
        capitalAntes: emprestimo.valorEmprestado,
        capitalDepois: novoCapital,
        juroMensalAntes: emprestimo.juroMensalValor,
        juroMensalDepois: novoJuro,
        ...(opts.formaPagamento ? { formaPagamento: opts.formaPagamento } : {}),
        ...(codigoComprovante ? { codigoComprovante } : {}),
        observacao: opts.observacao,
      },
    ],
  };
}

export function quitarEmprestimo(
  emprestimo: Emprestimo,
  opts: {
    id: string;
    data: string;
    formaPagamento?: FormaPagamento;
    codigoComprovante?: string;
    observacao?: string;
  },
): Emprestimo {
  const fixa = isDividaFixa(emprestimo);
  const codigoComprovante = normalizeReceiptCode(opts.codigoComprovante);
  return {
    ...emprestimo,
    status: 'quitado',
    dataQuitacao: opts.data,
    ...(fixa ? { valorEmprestado: 0, juroMensalValor: 0, taxaMensalPercent: 0 } : {}),
    movimentosCapital: [
      ...emprestimo.movimentosCapital,
      {
        id: opts.id,
        tipo: 'quitacao',
        data: opts.data,
        valorMovimento: emprestimo.valorEmprestado,
        capitalAntes: emprestimo.valorEmprestado,
        capitalDepois: 0,
        juroMensalAntes: emprestimo.juroMensalValor,
        juroMensalDepois: 0,
        ...(opts.formaPagamento ? { formaPagamento: opts.formaPagamento } : {}),
        ...(codigoComprovante ? { codigoComprovante } : {}),
        observacao: opts.observacao,
      },
    ],
  };
}

export function registrarPagamentoDividaFixa(
  emprestimo: Emprestimo,
  opts: {
    id: string;
    valorPagoCents: number;
    dataPagamento?: string;
    formaPagamento?: FormaPagamento;
    codigoComprovante?: string;
    observacao?: string;
  },
): Emprestimo {
  if (!isDividaFixa(emprestimo) || opts.valorPagoCents <= 0 || emprestimo.valorEmprestado <= 0) {
    return emprestimo;
  }

  const dataPgto = opts.dataPagamento ?? getTodayISO();
  const forma = opts.formaPagamento ?? 'Pix';
  const saldoAtual = emprestimo.valorEmprestado;
  const pagoEfetivo = Math.min(saldoAtual, Math.round(opts.valorPagoCents));
  const quitaTotal = pagoEfetivo >= saldoAtual;
  const obs =
    opts.observacao?.trim() ||
    (quitaTotal ? `Quitação total (${forma})` : `Pagamento parcial (${forma})`);

  if (quitaTotal) {
    return quitarEmprestimo(emprestimo, {
      id: opts.id,
      data: dataPgto,
      formaPagamento: forma,
      codigoComprovante: opts.codigoComprovante,
      observacao: obs,
    });
  }

  return aplicarAbatimentoCapital(emprestimo, pagoEfetivo, {
    id: opts.id,
    data: dataPgto,
    novoJuroMensalCents: 0,
    formaPagamento: forma,
    codigoComprovante: opts.codigoComprovante,
    observacao: obs,
  });
}

export function estornarMovimentoDividaFixa(emprestimo: Emprestimo, movimentoId: string): Emprestimo {
  if (!isDividaFixa(emprestimo) || emprestimo.movimentosCapital.length === 0) {
    return emprestimo;
  }
  const ultimo = emprestimo.movimentosCapital[emprestimo.movimentosCapital.length - 1];
  if (!ultimo || ultimo.id !== movimentoId) return emprestimo;
  if (ultimo.tipo !== 'abatimento' && ultimo.tipo !== 'quitacao') return emprestimo;

  return {
    ...emprestimo,
    status: 'ativo',
    dataQuitacao: undefined,
    valorEmprestado: ultimo.capitalAntes,
    juroMensalValor: 0,
    taxaMensalPercent: 0,
    movimentosCapital: emprestimo.movimentosCapital.slice(0, -1),
  };
}

export function interpolarMensagemDividaFixa(params: {
  nome: string;
  restanteFormatado: string;
  valorPagoFormatado?: string;
  dataCombinadaFormatada?: string;
  quitada?: boolean;
}): string {
  if (params.quitada) {
    const val = params.valorPagoFormatado ?? params.restanteFormatado;
    return `Olá, ${params.nome}! Confirmando o recebimento de ${val}. Sua dívida foi quitada integralmente. Muito obrigado!`;
  }
  if (params.valorPagoFormatado) {
    return `Olá, ${params.nome}! Confirmando o recebimento de ${params.valorPagoFormatado}. Valor restante para quitar: ${params.restanteFormatado}. Muito obrigado!`;
  }
  const prazoStr = params.dataCombinadaFormatada ? ` (combinado para ${params.dataCombinadaFormatada})` : '';
  return `Olá, ${params.nome}! Tudo bem? Passando para lembrar da pendência em aberto no valor de ${params.restanteFormatado} para quitação${prazoStr}. Qualquer dúvida estou à disposição.`;
}

export function interpolarMensagemWhatsApp(
  template: string,
  params: {
    nome: string;
    dia: number;
    juroFormatado: string;
    competenciaLabel: string;
  },
): string {
  return template
    .replace(/\[Nome\]/gi, params.nome)
    .replace(/\[Dia\]/gi, String(params.dia).padStart(2, '0'))
    .replace(/\[Juro\]/gi, params.juroFormatado)
    .replace(/\[Mês\/Ano\]/gi, params.competenciaLabel);
}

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

function shiftDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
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

export interface PontualidadeCliente {
  nivel: 'pontual' | 'oscilante' | 'atrasado_agora' | 'novo';
  totalPagos: number;
  emDiaCount: number;
  comAtrasoCount: number;
  mediaDiasAtraso: number;
  maxDiasAtraso: number;
  contratosQuitadosCount: number;
  contratosAtivosCount: number;
  possuiAtrasoAtual: boolean;
  maiorAtrasoAtualDias: number;
  label: string;
  detalhe: string;
}

export function avaliarPontualidadeCliente(
  clienteId: string,
  emprestimos: Emprestimo[],
  hojeISO = getTodayISO(),
): PontualidadeCliente {
  const doCliente = emprestimos.filter((e) => e.clienteId === clienteId);
  const compAtual = hojeISO.slice(0, 7);

  let totalPagos = 0;
  let emDiaCount = 0;
  let comAtrasoCount = 0;
  let somaDiasAtraso = 0;
  let maxDiasAtraso = 0;
  let contratosQuitadosCount = 0;
  let contratosAtivosCount = 0;
  let possuiAtrasoAtual = false;
  let maiorAtrasoAtualDias = 0;

  for (const emp of doCliente) {
    if (emp.status === 'ativo') {
      contratosAtivosCount += 1;
      const st = avaliarStatusMes(emp, compAtual, hojeISO);
      if (st.statusMes === 'atrasado') {
        possuiAtrasoAtual = true;
        maiorAtrasoAtualDias = Math.max(maiorAtrasoAtualDias, st.diasAtraso);
      }
    } else if (!emp.contratoDestinoId) {
      contratosQuitadosCount += 1;
    }

    for (const pg of emp.pagamentosJuros ?? []) {
      totalPagos += 1;
      const vencISO = getDataVencimentoNaCompetencia(emp.diaVencimento, pg.competencia);
      if (pg.dataPagamento <= vencISO) {
        emDiaCount += 1;
      } else {
        comAtrasoCount += 1;
        const dias = Math.max(1, diffDaysISO(vencISO, pg.dataPagamento));
        somaDiasAtraso += dias;
        maxDiasAtraso = Math.max(maxDiasAtraso, dias);
      }
    }
  }

  const mediaDiasAtraso = comAtrasoCount > 0 ? Math.round(somaDiasAtraso / comAtrasoCount) : 0;

  if (possuiAtrasoAtual) {
    return {
      nivel: 'atrasado_agora',
      totalPagos,
      emDiaCount,
      comAtrasoCount,
      mediaDiasAtraso,
      maxDiasAtraso,
      contratosQuitadosCount,
      contratosAtivosCount,
      possuiAtrasoAtual,
      maiorAtrasoAtualDias,
      label: `Em atraso (${maiorAtrasoAtualDias}d)`,
      detalhe:
        totalPagos > 0
          ? `${emDiaCount}/${totalPagos} pagos em dia • atraso atual de ${maiorAtrasoAtualDias} dia(s)`
          : `Atraso atual de ${maiorAtrasoAtualDias} dia(s)`,
    };
  }

  if (totalPagos === 0 && contratosQuitadosCount === 0) {
    return {
      nivel: 'novo',
      totalPagos,
      emDiaCount,
      comAtrasoCount,
      mediaDiasAtraso,
      maxDiasAtraso,
      contratosQuitadosCount,
      contratosAtivosCount,
      possuiAtrasoAtual,
      maiorAtrasoAtualDias,
      label: 'Sem histórico',
      detalhe: 'Ainda sem pagamentos concluídos para avaliar pontualidade.',
    };
  }

  if (comAtrasoCount === 0) {
    return {
      nivel: 'pontual',
      totalPagos,
      emDiaCount,
      comAtrasoCount,
      mediaDiasAtraso,
      maxDiasAtraso,
      contratosQuitadosCount,
      contratosAtivosCount,
      possuiAtrasoAtual,
      maiorAtrasoAtualDias,
      label: totalPagos > 0 ? `Pontual (${emDiaCount}/${totalPagos})` : 'Quitou em dia',
      detalhe: [
        totalPagos > 0 ? `${emDiaCount} de ${totalPagos} pagamentos em dia` : '',
        contratosQuitadosCount > 0 ? `${contratosQuitadosCount} quitado(s)` : '',
      ]
        .filter(Boolean)
        .join(' • '),
    };
  }

  return {
    nivel: 'oscilante',
    totalPagos,
    emDiaCount,
    comAtrasoCount,
    mediaDiasAtraso,
    maxDiasAtraso,
    contratosQuitadosCount,
    contratosAtivosCount,
    possuiAtrasoAtual,
    maiorAtrasoAtualDias,
    label: `${emDiaCount}/${totalPagos} em dia`,
    detalhe: `${comAtrasoCount} pagamento(s) com atraso (média ${mediaDiasAtraso}d)${
      contratosQuitadosCount > 0 ? ` • ${contratosQuitadosCount} quitado(s)` : ''
    }`,
  };
}

export interface EncargosAtrasoResumo {
  valorBaseCents: number;
  diasAtraso: number;
  multaCents: number;
  juroDiarioCents: number;
  totalEncargosCents: number;
  totalSugeridoCents: number;
}

export function calcularEncargosAtraso(
  emprestimo: Emprestimo,
  competencia: string,
  hojeISO = getTodayISO(),
): EncargosAtrasoResumo {
  const fixa = isDividaFixa(emprestimo);
  const valorBaseCents = fixa ? emprestimo.valorEmprestado : emprestimo.juroMensalValor;
  if (emprestimo.status !== 'ativo') {
    return {
      valorBaseCents,
      diasAtraso: 0,
      multaCents: 0,
      juroDiarioCents: 0,
      totalEncargosCents: 0,
      totalSugeridoCents: valorBaseCents,
    };
  }

  const st = avaliarStatusMes(emprestimo, competencia, hojeISO);
  if (st.statusMes !== 'atrasado' || st.diasAtraso <= 0) {
    return {
      valorBaseCents,
      diasAtraso: 0,
      multaCents: 0,
      juroDiarioCents: 0,
      totalEncargosCents: 0,
      totalSugeridoCents: valorBaseCents,
    };
  }

  const multaCents = Math.max(0, Math.round(emprestimo.multaAtrasoCents ?? 0));
  const taxaDia = Math.max(0, emprestimo.juroDiarioAtrasoPercent ?? 0);
  const juroDiarioCents =
    taxaDia > 0 ? Math.round(valorBaseCents * (taxaDia / 100) * st.diasAtraso) : 0;
  const totalEncargosCents = multaCents + juroDiarioCents;

  return {
    valorBaseCents,
    diasAtraso: st.diasAtraso,
    multaCents,
    juroDiarioCents,
    totalEncargosCents,
    totalSugeridoCents: valorBaseCents + totalEncargosCents,
  };
}

export function renegociarContrato(
  contratoAtual: Emprestimo,
  params: {
    novoContratoId: string;
    movFechamentoId: string;
    movAberturaId: string;
    novaModalidade: ModalidadeContrato;
    novoValorPrincipalCents: number;
    diaVencimento: number;
    novoJuroMensalCents?: number;
    dataRenegociacao: string;
    dataVencimentoCombinada?: string;
    observacao?: string;
  },
): { contratoAnteriorAtualizado: Emprestimo; novoContrato: Emprestimo } {
  const fixaAnterior = isDividaFixa(contratoAtual);
  const fixaNova = params.novaModalidade === 'divida_fixa';
  const novoCapital = Math.max(1, Math.round(params.novoValorPrincipalCents));
  const novoJuro = fixaNova ? 0 : Math.max(0, Math.round(params.novoJuroMensalCents ?? 0));
  const novaTaxa = fixaNova ? 0 : calcularPercentualPorJuro(novoCapital, novoJuro);

  const contratoAnteriorAtualizado: Emprestimo = {
    ...contratoAtual,
    status: 'quitado',
    dataQuitacao: params.dataRenegociacao,
    contratoDestinoId: params.novoContratoId,
    ...(fixaAnterior ? { valorEmprestado: 0, juroMensalValor: 0, taxaMensalPercent: 0 } : {}),
    movimentosCapital: [
      ...contratoAtual.movimentosCapital,
      {
        id: params.movFechamentoId,
        tipo: 'quitacao',
        data: params.dataRenegociacao,
        valorMovimento: contratoAtual.valorEmprestado,
        capitalAntes: contratoAtual.valorEmprestado,
        capitalDepois: 0,
        juroMensalAntes: contratoAtual.juroMensalValor,
        juroMensalDepois: 0,
        observacao: params.observacao?.trim() || 'Encerrado por renegociação de contrato',
      },
    ],
  };

  const novoContrato: Emprestimo = {
    id: params.novoContratoId,
    clienteId: contratoAtual.clienteId,
    modalidade: params.novaModalidade,
    diaVencimento: Math.min(31, Math.max(1, Math.trunc(params.diaVencimento))),
    valorEmprestado: novoCapital,
    ...(fixaNova ? { valorOriginalDivida: novoCapital } : {}),
    juroMensalValor: novoJuro,
    taxaMensalPercent: novaTaxa,
    dataInicio: params.dataRenegociacao,
    ...(fixaNova && params.dataVencimentoCombinada
      ? { dataVencimentoCombinada: params.dataVencimentoCombinada }
      : {}),
    contratoOrigemId: contratoAtual.id,
    status: 'ativo',
    observacoes: params.observacao?.trim() || undefined,
    pagamentosJuros: [],
    movimentosCapital: [
      {
        id: params.movAberturaId,
        tipo: 'inicial',
        data: params.dataRenegociacao,
        valorMovimento: novoCapital,
        capitalAntes: 0,
        capitalDepois: novoCapital,
        juroMensalAntes: 0,
        juroMensalDepois: novoJuro,
        observacao: params.observacao?.trim() || 'Originado de renegociação',
      },
    ],
  };

  return { contratoAnteriorAtualizado, novoContrato };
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

export interface DistribuicaoSocioItem {
  socio: SocioCaderneta;
  percentualEfetivo: number;
  valorCabivelCents: number;
  jaRetiradoCents: number;
  saldoRetirarCents: number;
}

export interface DistribuicaoSociosResumo {
  lucroBrutoCents: number;
  despesasOperacionaisCents: number;
  lucroLiquidoDistribuivelCents: number;
  totalCapitalAportadoCents: number;
  itens: DistribuicaoSocioItem[];
}

export function calcularDistribuicaoSocios(
  socios: SocioCaderneta[] | undefined,
  resumoFluxo: Pick<ResumoFluxoCaixa, 'jurosRecebidosCents'>,
  movimentosCaixaPeriodo: MovimentoCaixaAvulso[],
): DistribuicaoSociosResumo {
  const ativos = (socios ?? []).filter((s) => s.ativo);
  const lucroBrutoCents = Math.max(0, resumoFluxo.jurosRecebidosCents);
  const despesasOperacionaisCents = movimentosCaixaPeriodo
    .filter((m) => m.tipo === 'saida' && m.categoria === 'despesa')
    .reduce((acc, m) => acc + m.valorCents, 0);
  const lucroLiquidoDistribuivelCents = Math.max(0, lucroBrutoCents - despesasOperacionaisCents);
  const totalCapitalAportadoCents = ativos.reduce((acc, s) => acc + Math.max(0, s.capitalAportadoCents), 0);

  if (ativos.length === 0) {
    return {
      lucroBrutoCents,
      despesasOperacionaisCents,
      lucroLiquidoDistribuivelCents,
      totalCapitalAportadoCents: 0,
      itens: [],
    };
  }

  // Calcular fração [0..1] de cada sócio ativo
  const overrides = ativos.map((s) => s.percentualLucroOverride);
  const hasAnyOverride = overrides.some((v) => typeof v === 'number');
  const rawPercents: number[] = new Array(ativos.length).fill(0);

  if (hasAnyOverride) {
    const fixedSum = overrides.reduce<number>((acc, v) => acc + (typeof v === 'number' ? Math.max(0, v) : 0), 0);
    if (fixedSum >= 100 || overrides.every((v) => typeof v === 'number')) {
      const denom = fixedSum > 0 ? fixedSum : 1;
      ativos.forEach((_s, idx) => {
        const val = overrides[idx];
        rawPercents[idx] = typeof val === 'number' ? (Math.max(0, val) / denom) * 100 : 0;
      });
    } else {
      const remainingPct = Math.max(0, 100 - fixedSum);
      const nonOverrideCapital = ativos.reduce(
        (acc, s, idx) => acc + (typeof overrides[idx] === 'number' ? 0 : Math.max(0, s.capitalAportadoCents)),
        0,
      );
      const nonOverrideCount = ativos.filter((_s, idx) => typeof overrides[idx] !== 'number').length;
      ativos.forEach((s, idx) => {
        const val = overrides[idx];
        if (typeof val === 'number') {
          rawPercents[idx] = Math.max(0, val);
        } else if (nonOverrideCapital > 0) {
          rawPercents[idx] = (Math.max(0, s.capitalAportadoCents) / nonOverrideCapital) * remainingPct;
        } else {
          rawPercents[idx] = nonOverrideCount > 0 ? remainingPct / nonOverrideCount : 0;
        }
      });
    }
  } else if (totalCapitalAportadoCents > 0) {
    ativos.forEach((s, idx) => {
      rawPercents[idx] = (Math.max(0, s.capitalAportadoCents) / totalCapitalAportadoCents) * 100;
    });
  } else {
    ativos.forEach((_s, idx) => {
      rawPercents[idx] = 100 / ativos.length;
    });
  }

  // Alocação exata de centavos via Largest Remainder (Hamilton method)
  const exactCents = rawPercents.map((p) => (lucroLiquidoDistribuivelCents * p) / 100);
  const floorCents = exactCents.map((v) => Math.floor(v));
  let remainder = lucroLiquidoDistribuivelCents - floorCents.reduce((a, b) => a + b, 0);
  if (remainder > 0) {
    const order = exactCents
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    for (let i = 0; i < order.length && remainder > 0; i += 1) {
      floorCents[order[i].idx] += 1;
      remainder -= 1;
    }
  }

  const retiradasPorSocio = new Map<string, number>();
  for (const m of movimentosCaixaPeriodo) {
    if (m.tipo === 'saida' && m.categoria === 'retirada_lucro' && m.socioId) {
      retiradasPorSocio.set(m.socioId, (retiradasPorSocio.get(m.socioId) ?? 0) + m.valorCents);
    }
  }

  const itens: DistribuicaoSocioItem[] = ativos.map((socio, idx) => {
    const valorCabivelCents = floorCents[idx];
    const jaRetiradoCents = retiradasPorSocio.get(socio.id) ?? 0;
    return {
      socio,
      percentualEfetivo: Number(rawPercents[idx].toFixed(2)),
      valorCabivelCents,
      jaRetiradoCents,
      saldoRetirarCents: valorCabivelCents - jaRetiradoCents,
    };
  });

  return {
    lucroBrutoCents,
    despesasOperacionaisCents,
    lucroLiquidoDistribuivelCents,
    totalCapitalAportadoCents,
    itens,
  };
}

export interface ComprovanteDuplicadoMatch {
  codigoNormalizado: string;
  tipoRegistro: 'juro' | 'capital';
  emprestimoId: string;
  clienteNome: string;
  data: string;
  valorCents: number;
}

export function verificarComprovanteDuplicado(
  data: Pick<CaixaFacilData, 'clientes' | 'emprestimos'>,
  codigoComprovante: string | undefined,
  ignorarRegistroId?: string,
): ComprovanteDuplicadoMatch | null {
  const codigo = normalizeReceiptCode(codigoComprovante);
  if (!codigo || codigo.length < 4) return null;

  const clientePorId = new Map(data.clientes.map((c) => [c.id, c.nome]));

  for (const emp of data.emprestimos) {
    const clienteNome = clientePorId.get(emp.clienteId) ?? 'Cliente';
    for (const pg of emp.pagamentosJuros ?? []) {
      if (ignorarRegistroId && pg.id === ignorarRegistroId) continue;
      if (normalizeReceiptCode(pg.codigoComprovante) === codigo) {
        return {
          codigoNormalizado: codigo,
          tipoRegistro: 'juro',
          emprestimoId: emp.id,
          clienteNome,
          data: pg.dataPagamento,
          valorCents: pg.valorPago,
        };
      }
    }
    for (const mov of emp.movimentosCapital ?? []) {
      if (ignorarRegistroId && mov.id === ignorarRegistroId) continue;
      if (normalizeReceiptCode(mov.codigoComprovante) === codigo) {
        return {
          codigoNormalizado: codigo,
          tipoRegistro: 'capital',
          emprestimoId: emp.id,
          clienteNome,
          data: mov.data,
          valorCents: mov.valorMovimento,
        };
      }
    }
  }

  return null;
}
