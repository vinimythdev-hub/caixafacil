export interface LedgerMonthSummary {
  clientesCount: number;
  ativosCount: number;
  totalEmprestado: number;
  jurosPrevistosMes: number;
  jurosRecebidosMes: number;
  faltaReceberMes: number;
  jurosAtrasadosMes: number;
  pagosCount: number;
  atrasadosCount: number;
  venceHojeCount: number;
  reservaCaixaLivre: number;
}

export declare function computeLedgerSummaryForMonth(
  data: unknown,
  competencia: string,
  hojeISO: string,
): LedgerMonthSummary;
