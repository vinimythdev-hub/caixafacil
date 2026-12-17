import { describe, expect, it } from 'vitest';
import {
  aplicarAbatimentoCapital,
  aplicarAporteCapital,
  avaliarPontualidadeCliente,
  calcularDistribuicaoSocios,
  calcularEncargosAtraso,
  calcularJuroPorPercentual,
  calcularPercentualPorJuro,
  calcularPrevisaoMes,
  calcularResumoMes,
  estornarMovimentoDividaFixa,
  estornarPagamentoJuro,
  getDataVencimentoNaCompetencia,
  getTotalPagoDividaFixa,
  getValorOriginalDivida,
  getValorQuitadoExibicao,
  montarAgendaMes,
  montarFluxoCaixa,
  ordenarLinhasAgenda,
  quitarEmprestimo,
  registrarPagamentoDividaFixa,
  registrarPagamentoJuro,
  renegociarContrato,
  shiftCompetencia,
  verificarComprovanteDuplicado,
} from './finance';
import { buildWhatsAppUrl, formatBRL, formatPhoneBR, parseBRLToCents } from './format';
import { validateCaixaFacilData } from '../../shared/validateData.mjs';
import { resolveEffectivePermissions, validateStateMutationByPermissions } from '../../shared/permissions.mjs';
import type { CaixaFacilData, Cliente, Emprestimo } from './types';

function makeCliente(id: string, nome: string): Cliente {
  return {
    id,
    nome,
    telefone: '11999998888',
    criadoEm: '2026-01-01T10:00:00.000Z',
  };
}

function makeEmprestimo(partial: Partial<Emprestimo> = {}): Emprestimo {
  return {
    id: 'emp-1',
    clienteId: 'cli-1',
    diaVencimento: 1,
    valorEmprestado: 700000, // R$ 7.000,00
    juroMensalValor: 140000, // R$ 1.400,00
    taxaMensalPercent: 20,
    dataInicio: '2026-01-01',
    status: 'ativo',
    pagamentosJuros: [],
    movimentosCapital: [],
    ...partial,
  };
}

describe('Formatadores e conversão BRL', () => {
  it('converte entradas brasileiras e decimais para centavos exatos', () => {
    expect(parseBRLToCents('7.000,00')).toBe(700000);
    expect(parseBRLToCents('7.000')).toBe(700000);
    expect(parseBRLToCents('1400,50')).toBe(140050);
    expect(parseBRLToCents('350.25')).toBe(35025);
    expect(parseBRLToCents('R$ 500,00')).toBe(50000);
    expect(formatBRL(140000, true)).toBe('R$ •••••');
  });

  it('formata telefone brasileiro e gera link WhatsApp com DDI 55', () => {
    expect(formatPhoneBR('11987654321')).toBe('(11) 98765-4321');
    const url = buildWhatsAppUrl('(11) 98765-4321', 'Olá Luciana');
    expect(url).toBe('https://wa.me/5511987654321?text=Ol%C3%A1%20Luciana');
  });
});

describe('Cálculos de juros e vencimentos mensais', () => {
  it('calcula R$ ↔ % de forma bidirecional sem erro de ponto flutuante', () => {
    expect(calcularJuroPorPercentual(700000, 20)).toBe(140000);
    expect(calcularPercentualPorJuro(700000, 140000)).toBe(20);
    expect(calcularPercentualPorJuro(250000, 40000)).toBe(16);
    expect(calcularPercentualPorJuro(500000, 50000)).toBe(10);
  });

  it('ajusta vencimentos 29, 30 e 31 para o último dia de fevereiro e meses curtos', () => {
    expect(getDataVencimentoNaCompetencia(31, '2026-02')).toBe('2026-02-28');
    expect(getDataVencimentoNaCompetencia(30, '2024-02')).toBe('2024-02-29'); // ano bissexto
    expect(getDataVencimentoNaCompetencia(31, '2026-04')).toBe('2026-04-30');
    expect(shiftCompetencia('2026-12', 1)).toBe('2027-01');
  });
});

describe('Ciclo mensal, recebimento de juro e alterações de capital', () => {
  it('ordena agenda por dia de vencimento e classifica atrasado, vence hoje, a vencer e pago', () => {
    const clientes = [
      makeCliente('c1', 'Luciana'),
      makeCliente('c2', 'Denilso'),
      makeCliente('c3', 'Tatiane'),
      makeCliente('c4', 'Tiago'),
    ];
    const emprestimos = [
      makeEmprestimo({ id: 'e3', clienteId: 'c3', diaVencimento: 15, valorEmprestado: 500000, juroMensalValor: 50000, taxaMensalPercent: 10 }),
      makeEmprestimo({ id: 'e1', clienteId: 'c1', diaVencimento: 1 }),
      makeEmprestimo({ id: 'e2', clienteId: 'c2', diaVencimento: 5, valorEmprestado: 1000000, juroMensalValor: 100000, taxaMensalPercent: 10 }),
      makeEmprestimo({ id: 'e4', clienteId: 'c4', diaVencimento: 20, valorEmprestado: 400000, juroMensalValor: 40000, taxaMensalPercent: 10 }),
    ];

    const pagaLuciana = registrarPagamentoJuro(emprestimos[1], '2026-03', {
      id: 'pg-1',
      dataPagamento: '2026-03-01',
      formaPagamento: 'Pix',
    });
    emprestimos[1] = pagaLuciana;

    const agenda = montarAgendaMes(emprestimos, clientes, '2026-03', '2026-03-15');
    expect(agenda.map((l) => l.cliente.nome)).toEqual(['Luciana', 'Denilso', 'Tatiane', 'Tiago']);
    expect(agenda[0].statusMes).toBe('pago');
    expect(agenda[1].statusMes).toBe('atrasado');
    expect(agenda[1].diasAtraso).toBe(10);
    expect(agenda[2].statusMes).toBe('vence_hoje');
    expect(agenda[3].statusMes).toBe('a_vencer');

    const resumo = calcularResumoMes(agenda);
    expect(resumo.totalEmprestadoAtivo).toBe(2600000);
    expect(resumo.totalJurosPrevistos).toBe(330000);
    expect(resumo.totalJurosRecebidos).toBe(140000);
    expect(resumo.totalJurosFaltaReceber).toBe(190000);
    expect(resumo.quantidadeAtrasados).toBe(1);
    expect(resumo.quantidadeVenceHoje).toBe(1);
    expect(resumo.quantidadePagos).toBe(1);

    // Estorno volta ao estado pendente
    const estornado = estornarPagamentoJuro(pagaLuciana, '2026-03');
    expect(estornado.pagamentosJuros).toHaveLength(0);

    // Ordenação por urgência prioriza Atrasados (maior atraso antes) -> Vence hoje -> A vencer -> Pagos
    const urgencia = ordenarLinhasAgenda(agenda, 'urgencia');
    expect(urgencia.map((l) => `${l.cliente.nome}:${l.statusMes}`)).toEqual([
      'Denilso:atrasado',
      'Tatiane:vence_hoje',
      'Tiago:a_vencer',
      'Luciana:pago',
    ]);
    expect(ordenarLinhasAgenda(urgencia, 'dia').map((l) => l.cliente.nome)).toEqual([
      'Luciana',
      'Denilso',
      'Tatiane',
      'Tiago',
    ]);
  });

  it('mantém o capital ativo no mês seguinte após pagamento do juro', () => {
    const emp = registrarPagamentoJuro(makeEmprestimo(), '2026-03', { id: 'pg-1', dataPagamento: '2026-03-01' });
    const agendaAbril = montarAgendaMes([emp], [makeCliente('cli-1', 'Luciana')], '2026-04', '2026-04-01');
    expect(agendaAbril).toHaveLength(1);
    expect(agendaAbril[0].statusMes).toBe('vence_hoje');
    expect(agendaAbril[0].emprestimo.valorEmprestado).toBe(700000);
  });

  it('aplica aporte, abatimento parcial e quitação corretamente', () => {
    const base = makeEmprestimo({ valorEmprestado: 500000, juroMensalValor: 50000, taxaMensalPercent: 10 });
    const comAporte = aplicarAporteCapital(base, 200000, { id: 'mov-1', data: '2026-03-10' });
    expect(comAporte.valorEmprestado).toBe(700000);
    expect(comAporte.juroMensalValor).toBe(70000);

    const comAbatimento = aplicarAbatimentoCapital(comAporte, 300000, { id: 'mov-2', data: '2026-03-12' });
    expect(comAbatimento.valorEmprestado).toBe(400000);
    expect(comAbatimento.juroMensalValor).toBe(40000);
    expect(comAbatimento.status).toBe('ativo');

    const quitado = quitarEmprestimo(comAbatimento, { id: 'mov-3', data: '2026-03-20' });
    expect(quitado.status).toBe('quitado');
    expect(quitado.movimentosCapital).toHaveLength(3);
  });

  it('gerencia dívida sem juros de R$ 20.000,00 com pagamento parcial, quitação total, estorno e sem inflar juros', () => {
    const cli = makeCliente('cli-fixa', 'Marcos Dívida');
    const divida20k: Emprestimo = {
      id: 'emp-fixa-1',
      clienteId: cli.id,
      modalidade: 'divida_fixa',
      diaVencimento: 16,
      valorEmprestado: 2000000, // R$ 20.000,00
      valorOriginalDivida: 2000000,
      juroMensalValor: 0,
      taxaMensalPercent: 0,
      dataInicio: '2026-12-01',
      status: 'ativo',
      pagamentosJuros: [],
      movimentosCapital: [
        {
          id: 'mov-ini',
          tipo: 'inicial',
          data: '2026-12-01',
          valorMovimento: 2000000,
          capitalAntes: 0,
          capitalDepois: 2000000,
          juroMensalAntes: 0,
          juroMensalDepois: 0,
        },
      ],
    };

    const agendaIni = montarAgendaMes([divida20k], [cli], '2026-12', '2026-12-16');
    expect(agendaIni).toHaveLength(1);
    expect(agendaIni[0].statusMes).toBe('a_vencer');

    const resumoIni = calcularResumoMes(agendaIni);
    expect(resumoIni.totalEmprestadoAtivo).toBe(2000000);
    expect(resumoIni.totalJurosPrevistos).toBe(0);
    expect(resumoIni.totalJurosRecebidos).toBe(0);
    expect(resumoIni.quantidadeAtrasados).toBe(0);

    // Pagamento parcial de R$ 5.000,00 -> falta R$ 15.000,00
    const aposParcial = registrarPagamentoDividaFixa(divida20k, {
      id: 'mov-p1',
      valorPagoCents: 500000,
      dataPagamento: '2026-12-16',
      formaPagamento: 'Pix',
    });
    expect(aposParcial.status).toBe('ativo');
    expect(aposParcial.valorEmprestado).toBe(1500000);
    expect(aposParcial.juroMensalValor).toBe(0);
    expect(getTotalPagoDividaFixa(aposParcial)).toBe(500000);

    // Quitar restante R$ 15.000,00 -> status quitado e saldo zerado
    const quitada = registrarPagamentoDividaFixa(aposParcial, {
      id: 'mov-q1',
      valorPagoCents: 1500000,
      dataPagamento: '2026-12-20',
      formaPagamento: 'Transferência',
    });
    expect(quitada.status).toBe('quitado');
    expect(quitada.valorEmprestado).toBe(0);
    expect(quitada.dataQuitacao).toBe('2026-12-20');
    expect(getValorOriginalDivida(quitada)).toBe(2000000);
    expect(getValorQuitadoExibicao(quitada)).toBe(2000000);

    // Estornar quitação volta exatamente para R$ 15.000,00 ativo
    const estornada = estornarMovimentoDividaFixa(quitada, 'mov-q1');
    expect(estornada.status).toBe('ativo');
    expect(estornada.valorEmprestado).toBe(1500000);
    expect(estornada.dataQuitacao).toBeUndefined();

    // Prazo combinado vencido marca atraso sem somar valor principal nos juros atrasados
    const comPrazoVencido: Emprestimo = { ...divida20k, dataVencimentoCombinada: '2026-12-10' };
    const agendaVencida = montarAgendaMes([comPrazoVencido], [cli], '2026-12', '2026-12-16');
    expect(agendaVencida[0].statusMes).toBe('atrasado');
    expect(agendaVencida[0].diasAtraso).toBe(6);
    const resumoVencido = calcularResumoMes(agendaVencida);
    expect(resumoVencido.totalJurosAtrasados).toBe(0);
    expect(resumoVencido.quantidadeAtrasados).toBe(1);
  });

  it('calcula encargos opcionais de atraso (multa fixa + juro diário)', () => {
    const emp: Emprestimo = {
      id: 'emp-enc-1',
      clienteId: 'cli-1',
      diaVencimento: 10,
      valorEmprestado: 500000,
      juroMensalValor: 100000, // R$ 1.000,00
      taxaMensalPercent: 20,
      multaAtrasoCents: 5000, // R$ 50,00
      juroDiarioAtrasoPercent: 1, // 1% ao dia sobre R$ 1.000,00 = R$ 10,00/dia
      dataInicio: '2026-11-01',
      status: 'ativo',
      pagamentosJuros: [],
      movimentosCapital: [],
    };

    const emDia = calcularEncargosAtraso(emp, '2026-12', '2026-12-10');
    expect(emDia.diasAtraso).toBe(0);
    expect(emDia.totalEncargosCents).toBe(0);
    expect(emDia.totalSugeridoCents).toBe(100000);

    const atrasado5d = calcularEncargosAtraso(emp, '2026-12', '2026-12-15');
    expect(atrasado5d.diasAtraso).toBe(5);
    expect(atrasado5d.multaCents).toBe(5000);
    expect(atrasado5d.juroDiarioCents).toBe(5000);
    expect(atrasado5d.totalEncargosCents).toBe(10000);
    expect(atrasado5d.totalSugeridoCents).toBe(110000);
  });

  it('avalia pontualidade real do cliente nos 4 cenários', () => {
    const semHistorico: Emprestimo = {
      id: 'e-novo',
      clienteId: 'cli-novo',
      diaVencimento: 20,
      valorEmprestado: 200000,
      juroMensalValor: 20000,
      taxaMensalPercent: 10,
      dataInicio: '2026-12-01',
      status: 'ativo',
      pagamentosJuros: [],
      movimentosCapital: [],
    };
    expect(avaliarPontualidadeCliente('cli-novo', [semHistorico], '2026-12-16').nivel).toBe('novo');

    const pontual: Emprestimo = {
      ...semHistorico,
      id: 'e-pontual',
      clienteId: 'cli-pontual',
      pagamentosJuros: [
        { id: 'p1', competencia: '2026-11', valorPago: 20000, dataPagamento: '2026-11-20', formaPagamento: 'Pix' },
        { id: 'p2', competencia: '2026-12', valorPago: 20000, dataPagamento: '2026-12-16', formaPagamento: 'Pix' },
      ],
    };
    const resPontual = avaliarPontualidadeCliente('cli-pontual', [pontual], '2026-12-16');
    expect(resPontual.nivel).toBe('pontual');
    expect(resPontual.emDiaCount).toBe(2);

    const oscilante: Emprestimo = {
      ...semHistorico,
      id: 'e-osc',
      clienteId: 'cli-osc',
      pagamentosJuros: [
        { id: 'p1', competencia: '2026-11', valorPago: 20000, dataPagamento: '2026-11-24', formaPagamento: 'Pix' },
        { id: 'p2', competencia: '2026-12', valorPago: 20000, dataPagamento: '2026-12-16', formaPagamento: 'Pix' },
      ],
    };
    const resOsc = avaliarPontualidadeCliente('cli-osc', [oscilante], '2026-12-16');
    expect(resOsc.nivel).toBe('oscilante');
    expect(resOsc.comAtrasoCount).toBe(1);
    expect(resOsc.mediaDiasAtraso).toBe(4);

    const atrasadoAtual: Emprestimo = {
      ...semHistorico,
      id: 'e-atraso',
      clienteId: 'cli-atraso',
      diaVencimento: 10,
      pagamentosJuros: [],
    };
    const resAtr = avaliarPontualidadeCliente('cli-atraso', [atrasadoAtual], '2026-12-16');
    expect(resAtr.nivel).toBe('atrasado_agora');
    expect(resAtr.maiorAtrasoAtualDias).toBe(6);
  });

  it('renegocia contrato com linhagem histórica sem inflar entradas/saídas no fluxo de caixa', () => {
    const cli = makeCliente('cli-ren', 'Carlos Acordo');
    const original: Emprestimo = {
      id: 'emp-orig',
      clienteId: cli.id,
      modalidade: 'juros_mensais',
      diaVencimento: 10,
      valorEmprestado: 500000,
      juroMensalValor: 100000,
      taxaMensalPercent: 20,
      dataInicio: '2026-12-01',
      status: 'ativo',
      pagamentosJuros: [
        { id: 'pg-1', competencia: '2026-12', valorPago: 100000, dataPagamento: '2026-12-10', formaPagamento: 'Pix' },
      ],
      movimentosCapital: [
        {
          id: 'mov-ini-1',
          tipo: 'inicial',
          data: '2026-12-01',
          valorMovimento: 500000,
          capitalAntes: 0,
          capitalDepois: 500000,
          juroMensalAntes: 0,
          juroMensalDepois: 100000,
        },
      ],
    };

    const { contratoAnteriorAtualizado, novoContrato } = renegociarContrato(original, {
      novoContratoId: 'emp-acordo',
      movFechamentoId: 'mov-fecha',
      movAberturaId: 'mov-abre',
      novaModalidade: 'divida_fixa',
      novoValorPrincipalCents: 600000,
      diaVencimento: 15,
      dataRenegociacao: '2026-12-15',
      dataVencimentoCombinada: '2027-01-15',
      observacao: 'Convertido para dívida fixa',
    });

    expect(contratoAnteriorAtualizado.status).toBe('quitado');
    expect(contratoAnteriorAtualizado.contratoDestinoId).toBe('emp-acordo');
    expect(novoContrato.contratoOrigemId).toBe('emp-orig');
    expect(novoContrato.modalidade).toBe('divida_fixa');
    expect(novoContrato.valorOriginalDivida).toBe(600000);

    const dataObj: CaixaFacilData = {
      version: 1,
      reservaCaixaLivre: 0,
      whatsappTemplateLembrete: 'Lembrete',
      whatsappTemplateRecibo: 'Recibo',
      movimentosCaixa: [
        {
          id: 'cx-1',
          tipo: 'entrada',
          categoria: 'reforco_caixa',
          data: '2026-12-05',
          valorCents: 200000,
          descricao: 'Reforço inicial',
          criadoEm: '2026-12-05T10:00:00.000Z',
        },
        {
          id: 'cx-2',
          tipo: 'saida',
          categoria: 'retirada_lucro',
          data: '2026-12-12',
          valorCents: 50000,
          descricao: 'Retirada semanal',
          criadoEm: '2026-12-12T10:00:00.000Z',
        },
      ],
      clientes: [cli],
      emprestimos: [contratoAnteriorAtualizado, novoContrato],
    };

    const fluxo = montarFluxoCaixa(dataObj, { periodo: 'mes', competencia: '2026-12' });
    // Entradas vivas: juro R$ 1.000 + reforço R$ 2.000 = R$ 3.000 (quitação de renegociação NÃO entra!)
    expect(fluxo.totalEntradasCents).toBe(300000);
    // Saídas vivas: empréstimo original R$ 5.000 + retirada R$ 500 = R$ 5.500 (novo contrato de renegociação NÃO sai!)
    expect(fluxo.totalSaidasCents).toBe(550000);
    expect(fluxo.jurosRecebidosCents).toBe(100000);
    expect(fluxo.saldoPeriodoCents).toBe(-250000);

    // Validação e controle de acesso em movimentosCaixa
    const validated = validateCaixaFacilData(dataObj);
    expect(validated.ok).toBe(true);

    const semCaixa: CaixaFacilData = { ...dataObj, movimentosCaixa: [] };
    expect(validateStateMutationByPermissions(semCaixa, dataObj, 'viewer').ok).toBe(false);
    const comEditCap = resolveEffectivePermissions('viewer', { editCapital: true });
    expect(validateStateMutationByPermissions(semCaixa, dataObj, 'viewer', comEditCap).ok).toBe(true);
  });

  it('calcula previsão mensal vs. realizado e meta mensal com precisão', () => {
    const cli = makeCliente('c1', 'Luciana');
    const pagoEmp = registrarPagamentoJuro(
      makeEmprestimo({ id: 'e1', clienteId: 'c1', diaVencimento: 5, valorEmprestado: 500000, juroMensalValor: 100000 }),
      '2026-12',
      {
        id: 'pg-1',
        dataPagamento: '2026-12-05',
        formaPagamento: 'Pix',
        codigoComprovante: ' E123456 PIX ',
      },
    );
    const atrasadoEmp = makeEmprestimo({ id: 'e2', clienteId: 'c1', diaVencimento: 8, valorEmprestado: 400000, juroMensalValor: 80000 });
    const futuroEmp = makeEmprestimo({ id: 'e3', clienteId: 'c1', diaVencimento: 25, valorEmprestado: 300000, juroMensalValor: 60000 });

    const dataObj: CaixaFacilData = {
      version: 1,
      reservaCaixaLivre: 0,
      metaMensalLucroCents: 200000, // R$ 2.000,00
      whatsappTemplateLembrete: 'Lembrete',
      whatsappTemplateRecibo: 'Recibo',
      clientes: [cli],
      emprestimos: [pagoEmp, atrasadoEmp, futuroEmp],
    };

    const prev = calcularPrevisaoMes(dataObj, '2026-12', '2026-12-16');
    expect(prev.jurosPrevistosCents).toBe(240000);
    expect(prev.jurosRecebidosCents).toBe(100000);
    expect(prev.jurosAtrasadosCents).toBe(80000);
    expect(prev.jurosEmAbertoCents).toBe(60000);
    expect(prev.faltaReceberCents).toBe(140000);
    expect(prev.metaMensalCents).toBe(200000);
    expect(prev.percentualMeta).toBe(50);
    expect(prev.faltaParaMetaCents).toBe(100000);
  });

  it('divide lucro líquido entre sócios sem perder centavos e abate despesas/retiradas', () => {
    const socios = [
      {
        id: 'soc-1',
        nome: 'Raimundo',
        capitalAportadoCents: 1000000, // 1/3
        ativo: true,
        criadoEm: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'soc-2',
        nome: 'Parceiro',
        capitalAportadoCents: 2000000, // 2/3
        ativo: true,
        criadoEm: '2026-01-01T00:00:00.000Z',
      },
    ];
    const movs = [
      {
        id: 'cx-desp',
        tipo: 'saida' as const,
        categoria: 'despesa' as const,
        data: '2026-12-10',
        valorCents: 10000, // R$ 100 despesa
        descricao: 'Internet',
        criadoEm: '2026-12-10T10:00:00.000Z',
      },
      {
        id: 'cx-ret',
        tipo: 'saida' as const,
        categoria: 'retirada_lucro' as const,
        data: '2026-12-12',
        valorCents: 30000, // R$ 300 retirado por Raimundo
        descricao: 'Retirada Raimundo',
        socioId: 'soc-1',
        criadoEm: '2026-12-12T10:00:00.000Z',
      },
    ];

    // Lucro bruto R$ 1.100,00 - despesa R$ 100,00 = líquido R$ 1.000,00 (100000 cents)
    const dist = calcularDistribuicaoSocios(socios, { jurosRecebidosCents: 110000 }, movs);
    expect(dist.lucroLiquidoDistribuivelCents).toBe(100000);
    expect(dist.itens).toHaveLength(2);
    // 100000 / 3 = 33333.33... -> Raimundo 33333, Parceiro 66667 (soma exata = 100000!)
    expect(dist.itens[0].valorCabivelCents + dist.itens[1].valorCabivelCents).toBe(100000);
    expect(dist.itens[0].jaRetiradoCents).toBe(30000);
    expect(dist.itens[0].saldoRetirarCents).toBe(dist.itens[0].valorCabivelCents - 30000);
  });

  it('detecta código de comprovante PIX duplicado mesmo com espaços e caixa mista', () => {
    const cli = makeCliente('c1', 'Carlos');
    const emp = registrarPagamentoJuro(
      makeEmprestimo({ id: 'e1', clienteId: 'c1', diaVencimento: 10, valorEmprestado: 500000, juroMensalValor: 100000 }),
      '2026-12',
      {
        id: 'pg-1',
        dataPagamento: '2026-12-10',
        formaPagamento: 'Pix',
        codigoComprovante: 'E987654321ABC',
      },
    );
    const dup = verificarComprovanteDuplicado({ clientes: [cli], emprestimos: [emp] }, ' e987654 321abc ');
    expect(dup).not.toBeNull();
    expect(dup?.clienteNome).toBe('Carlos');
    expect(dup?.codigoNormalizado).toBe('E987654321ABC');
    expect(verificarComprovanteDuplicado({ clientes: [cli], emprestimos: [emp] }, 'E000000000')).toBeNull();
  });
});
