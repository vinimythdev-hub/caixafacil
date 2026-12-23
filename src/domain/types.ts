export type FormaPagamento = 'Dinheiro' | 'Pix' | 'Transferência' | 'Outro';

export type TipoChavePix = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

export interface PixConfig {
  enabled: boolean;
  tipoChave: TipoChavePix;
  chave: string;
  nomeRecebedor: string;
  cidade: string;
  whatsappConfirmacao?: string;
  exigirUltimos4Digitos?: boolean;
}

export type ModalidadeContrato = 'juros_mensais' | 'divida_fixa';

export type StatusContrato = 'ativo' | 'quitado';

export type StatusCobrancaMes = 'pago' | 'vence_hoje' | 'atrasado' | 'a_vencer' | 'quitado';

export interface Cliente {
  id: string;
  nome: string;
  cpf?: string;
  endereco?: string;
  referencia?: string;
  telefone: string;
  observacoes?: string;
  criadoEm: string;
}

export interface CredorConfig {
  nomeCompleto: string;
  cpfCnpj?: string;
  cidadeUf?: string;
  endereco?: string;
}

export type LoanDocumentType = 'termo_assinado' | 'documento_pessoal' | 'comprovante_entrega';

export interface LoanDocumentRecord {
  id: string;
  ledgerId: string;
  emprestimoId: string;
  clienteId: string;
  docType: LoanDocumentType;
  filename: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  uploadedByUserId: number | null;
  createdAt: string;
}

export interface MovimentoCapital {
  id: string;
  tipo: 'inicial' | 'aporte' | 'abatimento' | 'quitacao';
  data: string; // YYYY-MM-DD
  valorMovimento: number; // centavos
  capitalAntes: number; // centavos
  capitalDepois: number; // centavos
  juroMensalAntes: number; // centavos
  juroMensalDepois: number; // centavos
  formaPagamento?: FormaPagamento;
  codigoComprovante?: string; // ID E2E do PIX ou código único de comprovante
  observacao?: string;
}

export interface PagamentoJuro {
  id: string;
  competencia: string; // YYYY-MM
  valorPago: number; // centavos
  dataPagamento: string; // YYYY-MM-DD
  formaPagamento: FormaPagamento;
  codigoComprovante?: string; // ID E2E do PIX ou código único de comprovante
  observacao?: string;
}

export interface Emprestimo {
  id: string;
  clienteId: string;
  modalidade?: ModalidadeContrato; // default implícito: 'juros_mensais'
  diaVencimento: number; // 1..31
  valorEmprestado: number; // centavos (capital ativo atual / restante a pagar)
  valorOriginalDivida?: number; // centavos (valor inicial combinado na dívida sem juros)
  juroMensalValor: number; // centavos
  taxaMensalPercent: number; // ex: 20 = 20%
  dataInicio: string; // YYYY-MM-DD
  dataVencimentoCombinada?: string; // YYYY-MM-DD opcional (dívida sem juros)
  dataQuitacao?: string; // YYYY-MM-DD
  multaAtrasoCents?: number; // multa fixa opcional por atraso (centavos)
  juroDiarioAtrasoPercent?: number; // % por dia de atraso (ex: 0.5 = 0,5%/dia)
  contratoOrigemId?: string; // ID do contrato anterior se originado de renegociação
  contratoDestinoId?: string; // ID do novo contrato se encerrado por renegociação
  termoCodigo?: string;
  termoEmitidoEm?: string;
  termoHashSha256?: string;
  status: StatusContrato;
  observacoes?: string;
  pagamentosJuros: PagamentoJuro[];
  movimentosCapital: MovimentoCapital[];
}

export type TipoMovimentoCaixa = 'entrada' | 'saida';
export type CategoriaCaixaAvulso = 'reforco_caixa' | 'retirada_lucro' | 'despesa' | 'outro';

export interface MovimentoCaixaAvulso {
  id: string;
  tipo: TipoMovimentoCaixa;
  categoria: CategoriaCaixaAvulso;
  data: string; // YYYY-MM-DD
  valorCents: number; // centavos > 0
  descricao: string;
  socioId?: string;
  criadoEm: string;
}

export interface SocioCaderneta {
  id: string;
  nome: string;
  capitalAportadoCents: number; // centavos >= 0
  percentualLucroOverride?: number; // opcional 0..100
  ativo: boolean;
  criadoEm: string;
}

export interface CaixaFacilData {
  version: 1;
  reservaCaixaLivre: number; // centavos (opcional)
  metaMensalLucroCents?: number; // meta opcional de lucro/juros no mês (centavos)
  sociosAtivos?: boolean;
  socios?: SocioCaderneta[];
  ultimoBackupEm?: string; // ISO string
  whatsappTemplateLembrete: string;
  whatsappTemplateRecibo: string;
  pixConfig?: PixConfig;
  credorConfig?: CredorConfig;
  movimentosCaixa?: MovimentoCaixaAvulso[];
  clientes: Cliente[];
  emprestimos: Emprestimo[];
}

export interface FullBackupLedgerEntry {
  id: string;
  name: string;
  ownerUsername: string | null;
  archived: boolean;
  data: CaixaFacilData;
}

export interface FullBackupV2 {
  version: 2;
  exportedAt: string;
  ledgers: FullBackupLedgerEntry[];
}

export interface LinhaAgendaMes {
  emprestimo: Emprestimo;
  cliente: Cliente;
  competencia: string;
  dataVencimentoEfetiva: string; // YYYY-MM-DD
  statusMes: StatusCobrancaMes;
  diasAtraso: number;
  pagamentoMes?: PagamentoJuro;
}

export interface ResumoMes {
  totalEmprestadoAtivo: number; // centavos
  totalJurosPrevistos: number; // centavos
  totalJurosRecebidos: number; // centavos
  totalJurosFaltaReceber: number; // centavos
  totalJurosAtrasados: number; // centavos
  quantidadeAtivos: number;
  quantidadePagos: number;
  quantidadeAtrasados: number;
  quantidadeVenceHoje: number;
}
