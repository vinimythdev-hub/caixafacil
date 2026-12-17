import { getCurrentCompetencia, getTodayISO, shiftCompetencia } from './finance';
import { DEFAULT_TEMPLATE_LEMBRETE, DEFAULT_TEMPLATE_RECIBO } from './storage';
import type { CaixaFacilData } from './types';

export function createSampleData(referenceDate = new Date()): CaixaFacilData {
  const compAtual = getCurrentCompetencia(referenceDate);
  const compAnterior = shiftCompetencia(compAtual, -1);
  const hoje = getTodayISO(referenceDate);
  const diaHoje = referenceDate.getDate();
  const diaAtrasado = Math.max(1, diaHoje > 2 ? diaHoje - 2 : 1);
  const diaFuturo1 = Math.min(28, diaHoje + 3);
  const diaFuturo2 = Math.min(28, diaHoje + 7);

  const dataInicioBase = `${compAnterior}-01`;

  return {
    version: 1,
    reservaCaixaLivre: 2600000, // R$ 26.000,00
    whatsappTemplateLembrete: DEFAULT_TEMPLATE_LEMBRETE,
    whatsappTemplateRecibo: DEFAULT_TEMPLATE_RECIBO,
    clientes: [
      {
        id: 'ex-cli-1',
        nome: 'Luciana (Exemplo)',
        referencia: 'Centro',
        telefone: '00900000101',
        criadoEm: new Date(referenceDate).toISOString(),
      },
      {
        id: 'ex-cli-2',
        nome: 'Denilso (Exemplo)',
        referencia: 'Lanterneiro',
        telefone: '00900000102',
        criadoEm: new Date(referenceDate).toISOString(),
      },
      {
        id: 'ex-cli-3',
        nome: 'Tatiane (Exemplo)',
        referencia: 'Loja',
        telefone: '00900000103',
        criadoEm: new Date(referenceDate).toISOString(),
      },
      {
        id: 'ex-cli-4',
        nome: 'Tiago (Exemplo)',
        referencia: 'Oficina',
        telefone: '00900000104',
        criadoEm: new Date(referenceDate).toISOString(),
      },
      {
        id: 'ex-cli-5',
        nome: 'Maria (Exemplo)',
        referencia: 'Mercado',
        telefone: '00900000105',
        criadoEm: new Date(referenceDate).toISOString(),
      },
    ],
    emprestimos: [
      {
        id: 'ex-emp-1',
        clienteId: 'ex-cli-1',
        diaVencimento: 1,
        valorEmprestado: 700000,
        juroMensalValor: 140000,
        taxaMensalPercent: 20,
        dataInicio: dataInicioBase,
        status: 'ativo',
        pagamentosJuros: [
          {
            id: 'ex-pg-1',
            competencia: compAtual,
            valorPago: 140000,
            dataPagamento: `${compAtual}-01`,
            formaPagamento: 'Pix',
          },
        ],
        movimentosCapital: [
          {
            id: 'ex-mov-1',
            tipo: 'inicial',
            data: dataInicioBase,
            valorMovimento: 700000,
            capitalAntes: 0,
            capitalDepois: 700000,
            juroMensalAntes: 0,
            juroMensalDepois: 140000,
          },
        ],
      },
      {
        id: 'ex-emp-2',
        clienteId: 'ex-cli-2',
        diaVencimento: diaAtrasado,
        valorEmprestado: 1000000,
        juroMensalValor: 100000,
        taxaMensalPercent: 10,
        dataInicio: dataInicioBase,
        status: 'ativo',
        pagamentosJuros: [],
        movimentosCapital: [
          {
            id: 'ex-mov-2',
            tipo: 'inicial',
            data: dataInicioBase,
            valorMovimento: 1000000,
            capitalAntes: 0,
            capitalDepois: 1000000,
            juroMensalAntes: 0,
            juroMensalDepois: 100000,
          },
        ],
      },
      {
        id: 'ex-emp-3',
        clienteId: 'ex-cli-3',
        diaVencimento: diaHoje,
        valorEmprestado: 500000,
        juroMensalValor: 50000,
        taxaMensalPercent: 10,
        dataInicio: dataInicioBase,
        status: 'ativo',
        pagamentosJuros: [],
        movimentosCapital: [
          {
            id: 'ex-mov-3',
            tipo: 'inicial',
            data: dataInicioBase,
            valorMovimento: 500000,
            capitalAntes: 0,
            capitalDepois: 500000,
            juroMensalAntes: 0,
            juroMensalDepois: 50000,
          },
        ],
      },
      {
        id: 'ex-emp-4',
        clienteId: 'ex-cli-4',
        diaVencimento: diaFuturo1,
        valorEmprestado: 400000,
        juroMensalValor: 40000,
        taxaMensalPercent: 10,
        dataInicio: dataInicioBase,
        status: 'ativo',
        pagamentosJuros: [],
        movimentosCapital: [
          {
            id: 'ex-mov-4',
            tipo: 'inicial',
            data: dataInicioBase,
            valorMovimento: 400000,
            capitalAntes: 0,
            capitalDepois: 400000,
            juroMensalAntes: 0,
            juroMensalDepois: 40000,
          },
        ],
      },
      {
        id: 'ex-emp-5',
        clienteId: 'ex-cli-5',
        diaVencimento: diaFuturo2,
        valorEmprestado: 250000,
        juroMensalValor: 40000,
        taxaMensalPercent: 16,
        dataInicio: hoje,
        status: 'ativo',
        pagamentosJuros: [],
        movimentosCapital: [
          {
            id: 'ex-mov-5',
            tipo: 'inicial',
            data: hoje,
            valorMovimento: 250000,
            capitalAntes: 0,
            capitalDepois: 250000,
            juroMensalAntes: 0,
            juroMensalDepois: 40000,
          },
        ],
      },
    ],
  };
}
