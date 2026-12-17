function getDiasNoMes(ano, mes1a12) {
  return new Date(ano, mes1a12, 0).getDate();
}

export function getDataVencimentoNaCompetencia(diaVencimento, competencia) {
  const [anoStr, mesStr] = String(competencia).split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  const maxDia = getDiasNoMes(ano, mes);
  const diaSeguro = Math.min(Math.max(1, Math.trunc(diaVencimento)), maxDia);
  return `${anoStr}-${mesStr}-${String(diaSeguro).padStart(2, '0')}`;
}

export function isEmprestimoVisivelNaCompetencia(emprestimo, competencia) {
  const [anoStr, mesStr] = String(competencia).split('-');
  const maxDia = getDiasNoMes(Number(anoStr), Number(mesStr));
  const fimMes = `${competencia}-${String(maxDia).padStart(2, '0')}`;
  if (emprestimo.dataInicio > fimMes) return false;
  if (emprestimo.status === 'ativo') return true;
  const temPagamento = (emprestimo.pagamentosJuros ?? []).some((p) => p.competencia === competencia);
  const quitadoNesteMesOuDepois = emprestimo.dataQuitacao ? emprestimo.dataQuitacao >= `${competencia}-01` : false;
  return temPagamento || quitadoNesteMesOuDepois;
}

export function computeLedgerSummaryForMonth(data, competencia, hojeISO) {
  const clientes = Array.isArray(data?.clientes) ? data.clientes : [];
  const emprestimos = Array.isArray(data?.emprestimos) ? data.emprestimos : [];

  let totalEmprestado = 0;
  let jurosPrevistosMes = 0;
  let jurosRecebidosMes = 0;
  let jurosAtrasadosMes = 0;
  let ativosCount = 0;
  let pagosCount = 0;
  let atrasadosCount = 0;
  let venceHojeCount = 0;

  for (const emp of emprestimos) {
    const isDividaFixa = emp.modalidade === 'divida_fixa';

    if (emp.status === 'ativo') {
      ativosCount += 1;
      totalEmprestado += emp.valorEmprestado ?? 0;
    }

    if (!isEmprestimoVisivelNaCompetencia(emp, competencia)) continue;

    if (isDividaFixa) {
      if (emp.status === 'ativo' && emp.dataVencimentoCombinada) {
        if (emp.dataVencimentoCombinada < hojeISO) {
          atrasadosCount += 1;
        } else if (emp.dataVencimentoCombinada === hojeISO) {
          venceHojeCount += 1;
        }
      }
      continue;
    }

    const pagamentoMes = (emp.pagamentosJuros ?? []).find((p) => p.competencia === competencia);
    if (emp.status === 'ativo') {
      jurosPrevistosMes += emp.juroMensalValor ?? 0;
    } else if (pagamentoMes) {
      jurosPrevistosMes += pagamentoMes.valorPago ?? 0;
    }

    if (pagamentoMes) {
      jurosRecebidosMes += pagamentoMes.valorPago ?? 0;
      pagosCount += 1;
    } else if (emp.status === 'ativo') {
      const vencISO = getDataVencimentoNaCompetencia(emp.diaVencimento, competencia);
      if (vencISO < hojeISO) {
        jurosAtrasadosMes += emp.juroMensalValor ?? 0;
        atrasadosCount += 1;
      } else if (vencISO === hojeISO) {
        venceHojeCount += 1;
      }
    }
  }

  return {
    clientesCount: clientes.length,
    ativosCount,
    totalEmprestado,
    jurosPrevistosMes,
    jurosRecebidosMes,
    faltaReceberMes: Math.max(0, jurosPrevistosMes - jurosRecebidosMes),
    jurosAtrasadosMes,
    pagosCount,
    atrasadosCount,
    venceHojeCount,
    reservaCaixaLivre: Number.isFinite(data?.reservaCaixaLivre) ? data.reservaCaixaLivre : 0,
  };
}
